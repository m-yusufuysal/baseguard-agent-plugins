/**
 * Official Coinbase AgentKit ActionProvider for BaseGuard (https://baseguard.xyz) — v1.1.0
 *
 * Real AgentKit provider: extends ActionProvider and registers each action with @CreateAction,
 * so AgentKit's getActions(walletProvider) discovers them (v1.0.0 returned plain objects that
 * AgentKit never loaded).
 *
 * Payment: prepaid BASEGUARD_API_KEY, or automatic x402 payment from BASEGUARD_PRIVATE_KEY /
 * EVM_PRIVATE_KEY / a paying fetch, or the keyless trial on the 5 starter endpoints.
 */
import "reflect-metadata";
import { ActionProvider, CreateAction, Network } from "@coinbase/agentkit";
import { z } from "zod";
import { BaseGuardClient, BaseGuardClientOptions, BaseGuardApiError } from "./shared/client.js";
import { ACTION_SPECS, PRIMARY_ENDPOINTS, ActionSpec, ActionField } from "./shared/catalog.js";
import { buildPayload } from "./shared/helpers.js";

export * from "./shared/client.js";
export { ACTION_SPECS, PRIMARY_ENDPOINTS } from "./shared/catalog.js";

export interface BaseGuardActionProviderConfig extends BaseGuardClientOptions {}

const EVM_OR_SOL = z
  .string()
  .min(32)
  .max(64)
  .describe("Token contract address: 0x-prefixed EVM address or Solana SPL mint");

function fieldSchema(f: ActionField): z.ZodTypeAny {
  let s: z.ZodTypeAny;
  if (f.name === "address" || f.name === "tokenAddress" || f.name === "to" || f.name === "from" || f.name === "counterpartyContract") {
    s = f.name === "address" || f.name === "tokenAddress" ? EVM_OR_SOL : z.string().regex(/^0x[a-fA-F0-9]{40}$/, "0x-prefixed 40-hex EVM address");
  } else if (f.type === "number") s = z.number();
  else if (f.type === "boolean") s = z.boolean();
  else if (f.type === "string[]") s = z.array(z.string());
  else if (f.enum) s = z.string().describe(f.description);
  else s = z.string();
  s = s.describe(f.description);
  return f.required ? s : s.optional();
}

export function schemaFor(spec: ActionSpec): z.ZodObject<any> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of spec.fields) shape[f.name] = fieldSchema(f);
  return z.object(shape);
}

function stringify(data: unknown): string {
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

export class BaseGuardActionProvider extends ActionProvider {
  readonly client: BaseGuardClient;

  constructor(config: BaseGuardActionProviderConfig = {}) {
    super("baseguard", []);
    this.client = new BaseGuardClient(config);
  }

  /** BaseGuard checks are chain-agnostic HTTP calls; available on every AgentKit network. */
  supportsNetwork(_network: Network): boolean {
    return true;
  }

  /** Call any BaseGuard endpoint by slug and return the JSON response as a string. */
  async run(endpoint: string, args: Record<string, unknown> = {}): Promise<string> {
    const spec = ACTION_SPECS.find((s) => s.endpoint === endpoint);
    const payload = spec ? buildPayload(spec, args) : { ...(args || {}) };
    try {
      return stringify(await this.client.call(endpoint, payload));
    } catch (err) {
      if (err instanceof BaseGuardApiError) {
        return stringify({ error: err.message, status: err.status, endpoint: err.endpoint });
      }
      throw err;
    }
  }

  @CreateAction({
    name: "baseguard_pre_trade_bundle",
    description: ACTION_SPECS[0].description,
    schema: schemaFor(ACTION_SPECS[0]),
  })
  async preTradeBundle(args: Record<string, unknown>): Promise<string> {
    return this.run("pre-trade-bundle", args);
  }

  @CreateAction({
    name: "baseguard_quick_vet",
    description: ACTION_SPECS[1].description,
    schema: schemaFor(ACTION_SPECS[1]),
  })
  async quickVet(args: Record<string, unknown>): Promise<string> {
    return this.run("quick-vet", args);
  }

  @CreateAction({
    name: "baseguard_token_risk_audit",
    description: ACTION_SPECS[2].description,
    schema: schemaFor(ACTION_SPECS[2]),
  })
  async tokenRiskAudit(args: Record<string, unknown>): Promise<string> {
    return this.run("token-risk-audit", args);
  }

  @CreateAction({
    name: "baseguard_tx_firewall",
    description: ACTION_SPECS[3].description,
    schema: schemaFor(ACTION_SPECS[3]),
  })
  async txFirewall(args: Record<string, unknown>): Promise<string> {
    return this.run("tx-firewall", args);
  }

  @CreateAction({
    name: "baseguard_action_gate",
    description: ACTION_SPECS[4].description,
    schema: schemaFor(ACTION_SPECS[4]),
  })
  async actionGate(args: Record<string, unknown>): Promise<string> {
    return this.run("action-gate", args);
  }

  @CreateAction({
    name: "baseguard_dex_liquidity_quote",
    description: ACTION_SPECS[5].description,
    schema: schemaFor(ACTION_SPECS[5]),
  })
  async dexLiquidityQuote(args: Record<string, unknown>): Promise<string> {
    return this.run("dex-liquidity-quote", args);
  }

  @CreateAction({
    name: "baseguard_whale_flow_signal",
    description: ACTION_SPECS[6].description,
    schema: schemaFor(ACTION_SPECS[6]),
  })
  async whaleFlowSignal(args: Record<string, unknown>): Promise<string> {
    return this.run("whale-flow-signal", args);
  }

  @CreateAction({
    name: "baseguard_cex_arbitrage",
    description: ACTION_SPECS[7].description,
    schema: schemaFor(ACTION_SPECS[7]),
  })
  async cexArbitrage(args: Record<string, unknown>): Promise<string> {
    return this.run("cex-arb-scanner", args);
  }

  @CreateAction({
    name: "baseguard_mev_slippage_simulator",
    description: ACTION_SPECS[8].description,
    schema: schemaFor(ACTION_SPECS[8]),
  })
  async mevSlippageSimulator(args: Record<string, unknown>): Promise<string> {
    return this.run("mev-slippage-simulator", args);
  }

  @CreateAction({
    name: "baseguard_signed_compliance_certificate",
    description: ACTION_SPECS[9].description,
    schema: schemaFor(ACTION_SPECS[9]),
  })
  async signedComplianceCertificate(args: Record<string, unknown>): Promise<string> {
    return this.run("signed-compliance-certificate", args);
  }

  @CreateAction({
    name: "baseguard_polymarket_arb_detector",
    description: ACTION_SPECS[10].description,
    schema: schemaFor(ACTION_SPECS[10]),
  })
  async polymarketArbDetector(args: Record<string, unknown>): Promise<string> {
    return this.run("polymarket-arb-detector", args);
  }

  @CreateAction({
    name: "baseguard_perp_liquidation_radar",
    description: ACTION_SPECS[11].description,
    schema: schemaFor(ACTION_SPECS[11]),
  })
  async perpLiquidationRadar(args: Record<string, unknown>): Promise<string> {
    return this.run("perp-liquidation-radar", args);
  }

  /**
   * v1.0.0 compatibility: when called with no wallet provider, return plain descriptors
   * ({ name, description, schema, invoke }) whose invoke resolves to the parsed JSON object.
   * AgentKit itself always passes the wallet provider and gets the real Action objects.
   */
  getActions(walletProvider?: unknown): any[] {
    if (walletProvider !== undefined && walletProvider !== null) return super.getActions(walletProvider as any);
    return ACTION_SPECS.filter((s) => PRIMARY_ENDPOINTS.includes(s.endpoint) || ["cex-arb-scanner", "polymarket-arb-detector", "perp-liquidation-radar"].includes(s.endpoint))
      .map((s) => ({
        name: s.agentkitName,
        description: s.description,
        schema: schemaFor(s),
        invoke: async (args: Record<string, unknown>) => this.client.call(s.endpoint, buildPayload(s, args || {})),
      }));
  }
}

export function baseGuardActionProvider(config: BaseGuardActionProviderConfig = {}): BaseGuardActionProvider {
  return new BaseGuardActionProvider(config);
}

export interface CustomActionDescriptor {
  name: string;
  description: string;
  schema: z.ZodTypeAny;
  invoke: (args: any) => Promise<string>;
}

/**
 * Descriptors ready for AgentKit's customActionProvider([...]) — useful when you prefer
 * composing BaseGuard actions into your own custom provider.
 */
export function baseGuardCustomActions(config: BaseGuardActionProviderConfig = {}): CustomActionDescriptor[] {
  const provider = new BaseGuardActionProvider(config);
  return ACTION_SPECS.filter((s) => PRIMARY_ENDPOINTS.includes(s.endpoint)).map((s) => ({
    name: s.agentkitName,
    description: s.description,
    schema: schemaFor(s),
    invoke: async (args: any) => provider.run(s.endpoint, args || {}),
  }));
}

/**
 * Build an AgentKit CustomActionProvider containing the 10 primary BaseGuard actions.
 * Pass the customActionProvider factory from @coinbase/agentkit, or omit it to load it automatically.
 */
export async function baseGuardCustomActionProvider(
  config: BaseGuardActionProviderConfig = {},
  customActionProviderFactory?: (actions: CustomActionDescriptor[]) => unknown,
): Promise<unknown> {
  const factory = customActionProviderFactory ?? ((await import("@coinbase/agentkit")) as any).customActionProvider;
  return factory(baseGuardCustomActions(config));
}

export default baseGuardActionProvider;
