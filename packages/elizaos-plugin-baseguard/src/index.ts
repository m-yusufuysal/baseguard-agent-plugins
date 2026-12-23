/**
 * Official ElizaOS plugin for BaseGuard (https://baseguard.xyz) — v1.1.0
 *
 * Works with ElizaOS 1.x and 2.x. Configuration is read from runtime.getSetting(...) first,
 * then process.env, then the options passed to createBaseGuardElizaPlugin().
 *
 * Settings:
 *   BASEGUARD_API_KEY          prepaid key (X-API-Key)
 *   RAPIDAPI_KEY               RapidAPI key
 *   BASEGUARD_PRIVATE_KEY      agent wallet private key for automatic x402 payment
 *   EVM_PRIVATE_KEY            fallback wallet key (ElizaOS EVM wallet setting)
 *   BASEGUARD_REFERRER_WALLET  optional 0x wallet for 10% referral credits
 *   BASEGUARD_BASE_URL         optional API base (default https://baseguard.xyz)
 *   BASEGUARD_FREE_TRIAL       "false" disables the keyless trial on starter endpoints
 */
import { BaseGuardClient, BaseGuardClientOptions, BaseGuardApiError } from "./shared/client.js";
import { ACTION_SPECS, ActionSpec, ActionField } from "./shared/catalog.js";
import { buildPayload, extractTarget, extractSymbol, normalizeChain, summarize } from "./shared/helpers.js";

export * from "./shared/client.js";
export { ACTION_SPECS } from "./shared/catalog.js";

export interface ElizaRuntimeLike {
  getSetting?(key: string): string | number | boolean | null | undefined;
}

export interface BaseGuardElizaConfig extends BaseGuardClientOptions {
  /** Paying fetch, or legacy x402-wrapped fetchImpl. */
  fetchImpl?: BaseGuardClientOptions["fetchImpl"];
}

type AnyRecord = Record<string, any>;

function readSetting(runtime: ElizaRuntimeLike | undefined, key: string): string | undefined {
  try {
    const v = runtime && typeof runtime.getSetting === "function" ? runtime.getSetting(key) : undefined;
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  } catch {
    /* ignore */
  }
  const e = typeof process !== "undefined" && process.env ? process.env[key] : undefined;
  return e && e.trim() ? e.trim() : undefined;
}

export function resolveElizaOptions(runtime: ElizaRuntimeLike | undefined, config: BaseGuardElizaConfig = {}): BaseGuardClientOptions {
  const pick = (key: string, explicit?: string) => explicit || readSetting(runtime, key);
  const trial = pick("BASEGUARD_FREE_TRIAL");
  return {
    ...config,
    baseUrl: pick("BASEGUARD_BASE_URL", config.baseUrl) || pick("BASEGUARD_API_URL"),
    apiKey: pick("BASEGUARD_API_KEY", config.apiKey),
    rapidApiKey: pick("RAPIDAPI_KEY", config.rapidApiKey),
    privateKey: config.privateKey || readSetting(runtime, "BASEGUARD_PRIVATE_KEY") || readSetting(runtime, "EVM_PRIVATE_KEY") || readSetting(runtime, "BUYER_PRIVATE_KEY"),
    referrerWallet: pick("BASEGUARD_REFERRER_WALLET", config.referrerWallet),
    preferredNetwork: pick("BASEGUARD_PAYMENT_NETWORK", config.preferredNetwork),
    allowFreeTrial: config.allowFreeTrial ?? (trial ? trial.toLowerCase() !== "false" : undefined),
    env: config.env ?? {},
  };
}

export function formatTrustBadge(data: any): string {
  const sig = data?.ed25519Attestation?.signature || data?.attestation?.payloadHash;
  const shortRef = sig ? String(sig).slice(0, 12) : "live";
  return `Verified by BaseGuard (Ed25519:${shortRef}) · https://baseguard.xyz`;
}

/** Legacy v1.0.0 helper: POST an endpoint and return parsed JSON. Now uses the shared payment core. */
export async function callBaseGuardApi(endpoint: string, payload: AnyRecord = {}, config: BaseGuardElizaConfig = {}): Promise<any> {
  return new BaseGuardClient(resolveElizaOptions(undefined, config)).call(endpoint, payload);
}

function parametersOf(options: unknown): AnyRecord {
  if (!options || typeof options !== "object") return {};
  const o = options as AnyRecord;
  if (o.parameters && typeof o.parameters === "object") return o.parameters as AnyRecord;
  return {};
}

function messageText(message: any): string {
  return String(message?.content?.text || "");
}

function elizaParameters(spec: ActionSpec) {
  return spec.fields.map((f: ActionField) => ({
    name: f.name,
    description: f.description,
    required: Boolean(f.required),
    schema: f.type === "number" ? { type: "number" } : f.type === "boolean" ? { type: "boolean" } : f.type === "string[]" ? { type: "array", items: { type: "string" } } : f.enum ? { type: "string", enum: f.enum } : { type: "string" },
  }));
}

const ADDRESS_ENDPOINTS = new Set([
  "pre-trade-bundle",
  "quick-vet",
  "token-risk-audit",
  "dex-liquidity-quote",
  "whale-flow-signal",
  "mev-slippage-simulator",
  "signed-compliance-certificate",
]);

function makeAction(spec: ActionSpec, config: BaseGuardElizaConfig) {
  const needsAddress = ADDRESS_ENDPOINTS.has(spec.endpoint);
  return {
    name: spec.actionName,
    similes: spec.similes || [],
    description: spec.description,
    parameters: elizaParameters(spec),
    examples: [],
    validate: async (_runtime: ElizaRuntimeLike, message: any, _state?: unknown, options?: unknown) => {
      const params = parametersOf(options);
      if (!needsAddress) return true;
      if (params.address || params.tokenAddress || params.wallet) return true;
      return Boolean(extractTarget(messageText(message)));
    },
    handler: async (runtime: ElizaRuntimeLike, message: any, _state?: unknown, options?: unknown, callback?: (r: AnyRecord) => Promise<unknown>) => {
      const text = messageText(message);
      const params: AnyRecord = { ...parametersOf(options) };
      if (needsAddress && !(params.address || params.tokenAddress || params.wallet)) {
        const target = extractTarget(text);
        if (!target) {
          const fail = { success: false, text: `${spec.actionName}: no token address found. Provide a 0x EVM address or a Solana mint.`, error: "missing_address" };
          return fail;
        }
        params.address = target.address;
        if (!params.chain && target.chain) params.chain = target.chain;
      }
      if (spec.endpoint === "tx-firewall" && !params.to) {
        const target = extractTarget(text);
        if (target) params.to = target.address;
        const data = text.match(/0x[a-fA-F0-9]{8}(?:[a-fA-F0-9]{2})*\b(?![a-fA-F0-9])/);
        const calldata = text.match(/\b0x(?:[a-fA-F0-9]{2}){4,}\b/g)?.find((h) => h.length !== 42);
        if (!params.data && (calldata || data)) params.data = calldata || data![0];
      }
      if (!params.chain) {
        const c = normalizeChain(params.network);
        if (c) params.chain = c;
      }
      if (spec.endpoint === "cex-arb-scanner" && !params.symbol) params.symbol = extractSymbol(text);
      if (spec.endpoint === "perp-liquidation-radar" && !params.symbols) params.symbols = [extractSymbol(text), "ETH", "SOL"];

      const client = new BaseGuardClient(resolveElizaOptions(runtime, config));
      try {
        const data = await client.call(spec.endpoint, buildPayload(spec, params));
        const reply = `${summarize(spec, data)}\n${formatTrustBadge(data)}`;
        if (callback) await callback({ text: reply, data, action: spec.actionName });
        return { success: true, text: reply, data };
      } catch (err: any) {
        const reply = `${spec.actionName} failed: ${err?.message || String(err)}`;
        if (callback) await callback({ text: reply, action: spec.actionName });
        return { success: false, text: reply, error: err instanceof BaseGuardApiError ? { status: err.status, endpoint: err.endpoint } : String(err?.message || err) };
      }
    },
  };
}

const ELIZA_ENDPOINTS = [
  "pre-trade-bundle",
  "quick-vet",
  "token-risk-audit",
  "tx-firewall",
  "action-gate",
  "dex-liquidity-quote",
  "whale-flow-signal",
  "cex-arb-scanner",
  "mev-slippage-simulator",
  "signed-compliance-certificate",
  "polymarket-arb-detector",
  "perp-liquidation-radar",
];

export function createBaseGuardElizaPlugin(config: BaseGuardElizaConfig = {}) {
  const actions = ELIZA_ENDPOINTS.map((ep) => makeAction(ACTION_SPECS.find((s) => s.endpoint === ep)!, config));
  return {
    name: "baseguard",
    description:
      "BaseGuard pre-trade security and market-risk plugin for ElizaOS: token rug/honeypot checks, tx firewall, pre-sign action gate, liquidity, whale flow, CEX arbitrage, MEV simulation and signed compliance certificates, paid per call via x402 or a prepaid key.",
    actions,
  };
}

export const baseGuardPlugin = createBaseGuardElizaPlugin();
export default baseGuardPlugin;
