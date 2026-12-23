/** Shared catalog of the BaseGuard actions exposed by the framework plugins. Prices verified live on 2026-12-23. */

export type FieldType = "string" | "number" | "boolean" | "string[]";

export interface ActionField {
  name: string;
  type: FieldType;
  required?: boolean;
  description: string;
  enum?: string[];
  default?: unknown;
}

export interface ActionSpec {
  /** Endpoint slug under /api/v1/ */
  endpoint: string;
  /** AgentKit action name */
  agentkitName: string;
  /** ElizaOS / GAME action name */
  actionName: string;
  priceUsd: string;
  description: string;
  fields: ActionField[];
  similes?: string[];
}

export const CHAINS = [
  "base",
  "ethereum",
  "bsc",
  "arbitrum",
  "polygon",
  "optimism",
  "avalanche",
  "monad",
  "world",
  "solana",
] as const;

const address: ActionField = {
  name: "address",
  type: "string",
  required: true,
  description: "Token contract address: 0x-prefixed EVM address, or a Solana SPL mint address.",
};
const chain: ActionField = {
  name: "chain",
  type: "string",
  description: "Chain of the token (default: base). One of: " + CHAINS.join(", ") + ".",
  enum: [...CHAINS],
};
const tokenAddress: ActionField = {
  name: "tokenAddress",
  type: "string",
  required: true,
  description: "Token contract address (0x-prefixed EVM address).",
};

export const ACTION_SPECS: ActionSpec[] = [
  {
    endpoint: "pre-trade-bundle",
    agentkitName: "baseguard_pre_trade_bundle",
    actionName: "BASEGUARD_PRE_TRADE_BUNDLE",
    priceUsd: "$0.006",
    description:
      "4-in-1 pre-trade gate for a token: live price, honeypot/rug audit, DEX slippage and whale flow, with an ALLOW/CAUTION/BLOCK verdict ($0.006 USDC via x402).",
    fields: [address, chain, { name: "tradeSizeUsd", type: "number", description: "Planned trade size in USD for the slippage estimate (default 1000)." }],
    similes: ["SCAN_TOKEN", "CHECK_HONEYPOT", "RUG_CHECK", "AUDIT_TOKEN", "PRE_TRADE_CHECK"],
  },
  {
    endpoint: "quick-vet",
    agentkitName: "baseguard_quick_vet",
    actionName: "BASEGUARD_QUICK_VET",
    priceUsd: "$0.003",
    description:
      "Ultra-fast pre-trade token safety gate returning SAFE/CAUTION verdict, ALLOW/BLOCK recommendation and proxy/mint/blacklist flags ($0.003 USDC via x402; keyless free trial available).",
    fields: [address, chain],
    similes: ["QUICK_VET_TOKEN", "FAST_SAFETY_CHECK"],
  },
  {
    endpoint: "token-risk-audit",
    agentkitName: "baseguard_token_risk_audit",
    actionName: "BASEGUARD_TOKEN_RISK_AUDIT",
    priceUsd: "$0.004",
    description:
      "Deterministic contract bytecode, EIP-1967 proxy and rug-risk audit with a 0-100 risk score across 7 EVM chains ($0.004 USDC via x402; keyless free trial available).",
    fields: [address, chain],
    similes: ["TOKEN_RISK_AUDIT", "CHECK_PROXY_RISK"],
  },
  {
    endpoint: "tx-firewall",
    agentkitName: "baseguard_tx_firewall",
    actionName: "BASEGUARD_TX_FIREWALL",
    priceUsd: "$0.005",
    description:
      "Decode transaction calldata before signing to flag unlimited approvals, drainer spenders and reverting swaps ($0.005 USDC via x402).",
    fields: [
      { name: "to", type: "string", required: true, description: "Target contract address (0x...)." },
      { name: "data", type: "string", required: true, description: "0x-prefixed hex calldata of the transaction." },
      { name: "from", type: "string", description: "Optional sender wallet for eth_call revert simulation." },
      chain,
    ],
    similes: ["CHECK_TX_CALLDATA", "BLOCK_DRAINER_APPROVAL"],
  },
  {
    endpoint: "action-gate",
    agentkitName: "baseguard_action_gate",
    actionName: "BASEGUARD_ACTION_GATE",
    priceUsd: "$0.01",
    description:
      "Pre-sign policy gate for an agent action (swap, transfer, approval): returns a signed enforcement contract (allowSigning, expiresAt, failClosed) the agent checks before signing ($0.01 USDC via x402).",
    fields: [
      { name: "actionType", type: "string", description: "Action type, e.g. swap, transfer, approve." },
      { name: "target", type: "string", description: "Target token or contract address." },
      { name: "amountUsd", type: "number", description: "USD value of the action." },
      chain,
    ],
    similes: ["PRE_SIGN_GATE", "CHECK_BEFORE_SIGNING"],
  },
  {
    endpoint: "dex-liquidity-quote",
    agentkitName: "baseguard_dex_liquidity_quote",
    actionName: "BASEGUARD_DEX_LIQUIDITY_QUOTE",
    priceUsd: "$0.002",
    description:
      "Estimate DEX pool depth, slippage (bps), price impact %, and execution risk before swapping ($0.002 USDC via x402).",
    fields: [tokenAddress, chain, { name: "tradeSizeUsd", type: "number", description: "Trade size in USD (default 1000)." }],
    similes: ["CHECK_SLIPPAGE", "QUOTE_LIQUIDITY"],
  },
  {
    endpoint: "whale-flow-signal",
    agentkitName: "baseguard_whale_flow_signal",
    actionName: "BASEGUARD_WHALE_FLOW_SIGNAL",
    priceUsd: "$0.003",
    description:
      "Analyze 5m/1h/24h buy/sell pressure, volume-to-liquidity velocity, and whale accumulation vs distribution for a token ($0.003 USDC via x402).",
    fields: [tokenAddress, chain],
    similes: ["CHECK_WHALE_FLOW", "ORDER_FLOW_SIGNAL"],
  },
  {
    endpoint: "cex-arb-scanner",
    agentkitName: "baseguard_cex_arbitrage",
    actionName: "BASEGUARD_CEX_ARBITRAGE",
    priceUsd: "$0.003",
    description:
      "Real-time cross-exchange spot arbitrage spreads (OKX, Coinbase, Kraken, Binance, Bybit) for BTC, ETH, SOL and other majors ($0.003 USDC via x402).",
    fields: [{ name: "symbol", type: "string", description: "Ticker symbol, e.g. BTC, ETH, SOL (default BTC)." }],
    similes: ["CHECK_ARBITRAGE", "CEX_SPREAD", "SPOT_ARB"],
  },
  {
    endpoint: "mev-slippage-simulator",
    agentkitName: "baseguard_mev_slippage_simulator",
    actionName: "BASEGUARD_MEV_SLIPPAGE_SIMULATOR",
    priceUsd: "$0.008",
    description:
      "Simulate AMM price impact (bps), sandwich MEV profitability and order-splitting advice before swapping ($0.008 USDC via x402).",
    fields: [tokenAddress, chain, { name: "tradeSizeUsd", type: "number", description: "Trade size in USD." }],
    similes: ["SIMULATE_MEV", "SANDWICH_RISK"],
  },
  {
    endpoint: "signed-compliance-certificate",
    agentkitName: "baseguard_signed_compliance_certificate",
    actionName: "BASEGUARD_SIGNED_COMPLIANCE_CERTIFICATE",
    priceUsd: "$0.05",
    description:
      "Issue a fail-closed RFC 8785 JCS + Ed25519 signed sanctions/compliance certificate for a wallet or counterparty contract ($0.05 USDC via x402).",
    fields: [
      { name: "address", type: "string", required: true, description: "Wallet (or contract) address to screen; sent as wallet." },
      { name: "counterpartyContract", type: "string", description: "Optional counterparty contract address to include in the certificate." },
      chain,
    ],
    similes: ["COMPLIANCE_CERTIFICATE", "SANCTIONS_SCREEN"],
  },
  // Legacy v1.0.0 ElizaOS actions kept for backward compatibility.
  {
    endpoint: "polymarket-arb-detector",
    agentkitName: "baseguard_polymarket_arb_detector",
    actionName: "BASEGUARD_POLYMARKET_ARB",
    priceUsd: "$0.01",
    description: "Detect live Polymarket CLOB ask-depth arbitrage (YES+NO ask < 1.0) and high-volume mispricings ($0.01 USDC via x402).",
    fields: [
      { name: "query", type: "string", description: "Optional keyword filter." },
      { name: "minLiquidityUsd", type: "number", description: "Minimum market liquidity in USD (default 2000)." },
      { name: "limit", type: "number", description: "Maximum opportunities to return (default 5)." },
    ],
    similes: ["POLYMARKET_ODDS", "POLYMARKET_ARB", "PREDICTION_MARKET_ARB", "SUREBET"],
  },
  {
    endpoint: "perp-liquidation-radar",
    agentkitName: "baseguard_perp_liquidation_radar",
    actionName: "BASEGUARD_PERP_LIQUIDATION",
    priceUsd: "$0.008",
    description: "Scan perpetual futures liquidation clusters, open interest, funding APR and squeeze direction ($0.008 USDC via x402).",
    fields: [{ name: "symbols", type: "string[]", description: "Ticker symbols, e.g. BTC, ETH, SOL." }],
    similes: ["LIQUIDATION_RADAR", "SQUEEZE_RISK", "FUNDING_RATE", "PERP_SHOCK"],
  },
];

export const PRIMARY_ENDPOINTS = [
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
];

export function specFor(endpoint: string): ActionSpec {
  const s = ACTION_SPECS.find((x) => x.endpoint === endpoint);
  if (!s) throw new Error("Unknown BaseGuard action: " + endpoint);
  return s;
}
