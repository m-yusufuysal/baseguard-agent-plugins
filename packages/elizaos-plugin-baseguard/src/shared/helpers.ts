import type { ActionSpec, ActionField } from "./catalog.js";

export const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
/** Base58, 32-44 chars, and must contain at least one digit so ordinary English words never match. */
export const SOLANA_ADDRESS_RE = /\b(?=[1-9A-HJ-NP-Za-km-z]{32,44}\b)(?=[A-HJ-NP-Za-km-z]*[1-9])[1-9A-HJ-NP-Za-km-z]{32,44}\b/;

export const CHAIN_ALIASES: Record<string, string> = {
  base: "base",
  ethereum: "ethereum",
  eth: "ethereum",
  mainnet: "ethereum",
  bsc: "bsc",
  bnb: "bsc",
  "bnb chain": "bsc",
  "binance smart chain": "bsc",
  arbitrum: "arbitrum",
  arb: "arbitrum",
  polygon: "polygon",
  matic: "polygon",
  optimism: "optimism",
  avalanche: "avalanche",
  avax: "avalanche",
  monad: "monad",
  world: "world",
  worldchain: "world",
  "world chain": "world",
  solana: "solana",
  sol: "solana",
};

export function normalizeChain(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim().toLowerCase();
  return CHAIN_ALIASES[v];
}

/** Detect an explicitly mentioned chain in free text. Bare "arb"/"op"/"sol" only count next to "on"/"chain" to avoid matching words like "arbitrage". */
export function detectChainFromText(text: string): string | undefined {
  const t = (text || "").toLowerCase();
  const explicit: Array<[RegExp, string]> = [
    [/\b(solana)\b/, "solana"],
    [/\b(ethereum|eth mainnet)\b/, "ethereum"],
    [/\b(bsc|bnb chain|binance smart chain)\b/, "bsc"],
    [/\b(arbitrum)\b/, "arbitrum"],
    [/\b(polygon|matic)\b/, "polygon"],
    [/\b(optimism)\b/, "optimism"],
    [/\b(avalanche|avax)\b/, "avalanche"],
    [/\b(monad)\b/, "monad"],
    [/\b(world ?chain)\b/, "world"],
    [/\b(on|chain)\s+(base)\b|\bbase\s+(chain|mainnet)\b/, "base"],
    [/\bon\s+(arb)\b/, "arbitrum"],
    [/\bon\s+(op)\b/, "optimism"],
    [/\bon\s+(sol)\b/, "solana"],
    [/\bon\s+(eth)\b/, "ethereum"],
  ];
  for (const [re, chain] of explicit) if (re.test(t)) return chain;
  return undefined;
}

export interface ExtractedTarget {
  address: string;
  chain?: string;
}

export function extractTarget(text: string): ExtractedTarget | null {
  const t = text || "";
  const evm = t.match(/0x[a-fA-F0-9]{40}\b/);
  const chain = detectChainFromText(t);
  if (evm) return { address: evm[0], chain: chain === "solana" ? undefined : chain };
  const sol = t.match(SOLANA_ADDRESS_RE);
  if (sol) return { address: sol[0], chain: "solana" };
  return null;
}

const SYMBOLS = ["BTC", "ETH", "SOL", "DOGE", "XRP", "BNB", "AVAX", "SUI", "PEPE", "USDC"];
export function extractSymbol(text: string, fallback = "BTC"): string {
  const up = (text || "").toUpperCase();
  for (const s of SYMBOLS) if (new RegExp("\\b" + s + "\\b").test(up)) return s;
  return fallback;
}

function coerce(field: ActionField, value: unknown): unknown {
  if (value === undefined || value === null || value === "") return undefined;
  if (field.type === "number") {
    const n = typeof value === "number" ? value : Number(String(value).replace(/[$,]/g, ""));
    return Number.isFinite(n) ? n : undefined;
  }
  if (field.type === "boolean") {
    if (typeof value === "boolean") return value;
    return ["true", "1", "yes"].includes(String(value).toLowerCase());
  }
  if (field.type === "string[]") {
    if (Array.isArray(value)) return value.map(String);
    return String(value)
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((s) => s.toUpperCase());
  }
  if (field.name === "chain") return normalizeChain(value) ?? String(value).trim().toLowerCase();
  return typeof value === "string" ? value.trim() : value;
}

/**
 * Build the request payload for an action from arbitrary user/agent params.
 * Maps the generic "address" field to endpoint-specific names (tokenAddress, wallet).
 */
export function buildPayload(spec: ActionSpec, params: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const p = params || {};
  for (const f of spec.fields) {
    let v = p[f.name];
    if (v === undefined && (f.name === "address" || f.name === "tokenAddress")) v = p.address ?? p.tokenAddress ?? p.token ?? p.wallet;
    if (v === undefined && f.name === "symbols" && p.symbol !== undefined) v = p.symbol;
    const c = coerce(f, v);
    if (c !== undefined) out[f.name] = c;
  }
  if (spec.endpoint === "signed-compliance-certificate" && out.address !== undefined) {
    out.wallet = out.address;
    delete out.address;
  }
  // Pass through a few known optional fields a caller may set explicitly.
  for (const k of ["referrerWallet", "symbol"]) {
    if (p[k] !== undefined && out[k] === undefined && (k !== "symbol" || spec.fields.some((f) => f.name === "symbol"))) out[k] = p[k];
  }
  return out;
}

/** Short human-readable summary of a BaseGuard response. */
export function summarize(spec: ActionSpec, data: any): string {
  if (!data || typeof data !== "object") return String(data ?? "");
  const parts: string[] = [];
  const verdict = data.verdict ?? data.decision ?? data.risk?.verdict ?? data.enforcement?.decision;
  if (verdict) parts.push("verdict " + verdict);
  const score = data.riskScore ?? data.risk?.score;
  if (score !== undefined && score !== null) parts.push("risk score " + score + "/100");
  const action = data.recommendedAction ?? data.risk?.recommendedAction;
  if (action) parts.push("recommended " + action);
  if (data.enforcement && typeof data.enforcement === "object" && "allowSigning" in data.enforcement) parts.push("allowSigning=" + data.enforcement.allowSigning);
  if (data.spreadPct !== undefined) parts.push("spread " + Number(data.spreadPct).toFixed(3) + "%");
  if (data.estimatedSlippageBps !== undefined) parts.push("slippage " + data.estimatedSlippageBps + " bps");
  return spec.actionName + (parts.length ? ": " + parts.join(", ") : ": ok");
}
