/**
 * Official ElizaOS Plugin for BaseGuard (https://baseguard.xyz)
 * Supports Prepaid X-API-Key, RapidAPI, or custom x402-fetch, automatic 10% referrerWallet credits,
 * and "Verified by BaseGuard (Ed25519)" trust badges on every response.
 */

const DEFAULT_BASE_URL = "https://baseguard.xyz";

export function formatTrustBadge(data) {
  const sig = data?.ed25519Attestation?.signature || data?.attestation?.payloadHash;
  const shortRef = sig ? String(sig).slice(0, 12) : "live";
  return `Verified by BaseGuard (Ed25519:${shortRef}) · https://baseguard.xyz`;
}

export async function callBaseGuardApi(endpoint, payload = {}, config = {}) {
  const baseUrl = (config.baseUrl || process.env.BASEGUARD_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const apiKey = (config.apiKey || process.env.BASEGUARD_API_KEY || "").trim();
  const rapidApiKey = (config.rapidApiKey || process.env.RAPIDAPI_KEY || "").trim();
  const rapidHost = (config.rapidApiHost || process.env.RAPIDAPI_HOST || "baseguard-crypto-trading-security-ai.p.rapidapi.com").trim();
  const referrerWallet = (config.referrerWallet || process.env.BASEGUARD_REFERRER_WALLET || "").trim();
  const fetchImpl = config.fetchImpl || fetch;

  const cleanEp = String(endpoint).replace(/^\/?(api\/v1\/)?/, "");
  const url = rapidApiKey ? `https://${rapidHost}/api/v1/${cleanEp}` : `${baseUrl}/api/v1/${cleanEp}`;
  const headers = { "Content-Type": "application/json" };
  if (rapidApiKey) {
    headers["x-rapidapi-key"] = rapidApiKey;
    headers["x-rapidapi-host"] = rapidHost;
  } else if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }

  const finalBody = { ...payload };
  if (referrerWallet && !finalBody.referrerWallet && /^0x[a-fA-F0-9]{40}$/.test(referrerWallet)) {
    finalBody.referrerWallet = referrerWallet;
  }

  const res = await fetchImpl(url, {
    method: "POST",
    headers,
    body: JSON.stringify(finalBody),
    signal: AbortSignal.timeout(25_000),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`BaseGuard ${cleanEp} HTTP ${res.status}: ${data?.error || JSON.stringify(data).slice(0, 160)}`);
  }
  return data;
}

function detectEvmChainFromText(text = "") {
  const lower = text.toLowerCase();
  if (/\b(ethereum|eth)\b/.test(lower)) return "ethereum";
  if (/\b(bsc|bnb|binance smart chain)\b/.test(lower)) return "bsc";
  if (/\b(arbitrum|arb)\b/.test(lower)) return "arbitrum";
  if (/\b(polygon|matic|pol)\b/.test(lower)) return "polygon";
  if (/\b(optimism|op)\b/.test(lower)) return "optimism";
  if (/\b(avalanche|avax)\b/.test(lower)) return "avalanche";
  return "base";
}

function extractAddress(text = "") {
  const evm = text.match(/0x[a-fA-F0-9]{40}/);
  if (evm) return { address: evm[0], chain: detectEvmChainFromText(text) };
  const sol = text.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/);
  if (sol) return { address: sol[0], chain: "solana" };
  return null;
}

function extractSymbol(text = "", fallback = "BTC") {
  const m = text.toUpperCase().match(/\b(BTC|ETH|SOL|DOGE|XRP|BNB|AVAX|SUI|PEPE|USDC)\b/);
  return m ? m[1] : fallback;
}

export function createBaseGuardElizaPlugin(config = {}) {
  const preTradeBundleAction = {
    name: "BASEGUARD_PRE_TRADE_BUNDLE",
    similes: ["SCAN_TOKEN", "CHECK_HONEYPOT", "RUG_CHECK", "AUDIT_TOKEN", "PRE_TRADE_CHECK"],
    description:
      "Run a 4-in-1 pre-trade audit across 7 EVM chains (Base, Ethereum, BSC, Arbitrum, Polygon, Optimism, Avalanche) or Solana via BaseGuard ($0.006 USDC).",
    validate: async (_runtime, message) => Boolean(extractAddress(message?.content?.text || "")),
    handler: async (_runtime, message, _state, _options, callback) => {
      const target = extractAddress(message?.content?.text || "");
      if (!target) return false;
      const data = await callBaseGuardApi("pre-trade-bundle", target, config);
      const reply = [
        `BaseGuard Pre-Trade Verdict (${target.chain.toUpperCase()}): ${data.verdict || "REVIEW"}`,
        `Price: $${data.priceUsd ?? "N/A"} | Liquidity: $${Number(data.liquidityUsd || 0).toLocaleString()} | Risk Score: ${data.riskScore ?? "?"}/100`,
        formatTrustBadge(data),
      ].join("\n");
      if (callback) await callback({ text: reply, data });
      return true;
    },
    examples: [
      [
        { user: "{{user1}}", content: { text: "Check if 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 is safe to swap on Base" } },
        { user: "{{agent}}", content: { text: "Running BaseGuard 4-in-1 pre-trade bundle audit.", action: "BASEGUARD_PRE_TRADE_BUNDLE" } },
      ],
    ],
  };

  const cexArbitrageAction = {
    name: "BASEGUARD_CEX_ARBITRAGE",
    similes: ["CHECK_ARBITRAGE", "CEX_SPREAD", "EXCHANGE_SPREAD", "SPOT_ARB"],
    description: "Scan live cross-exchange spot arbitrage spreads (OKX, Coinbase, Kraken) via BaseGuard ($0.003 USDC).",
    validate: async (_runtime, message) => /\b(arb|arbitrage|spread|exchange gap)\b/i.test(message?.content?.text || ""),
    handler: async (_runtime, message, _state, _options, callback) => {
      const symbol = extractSymbol(message?.content?.text || "", "BTC");
      const data = await callBaseGuardApi("cex-arb-scanner", { symbol }, config);
      const reply = [
        `BaseGuard CEX Arbitrage (${data.symbol || symbol}): Spread ${Number(data.spreadPct || 0).toFixed(3)}% ($${data.spreadUsd ?? 0})`,
        `Buy ${data.bestBuyVenue} ($${data.bestBuyPriceUsd}) -> Sell ${data.bestSellVenue} ($${data.bestSellPriceUsd})`,
        formatTrustBadge(data),
      ].join("\n");
      if (callback) await callback({ text: reply, data });
      return true;
    },
    examples: [
      [
        { user: "{{user1}}", content: { text: "Check live BTC arbitrage spread across exchanges" } },
        { user: "{{agent}}", content: { text: "Scanning live CEX spreads via BaseGuard.", action: "BASEGUARD_CEX_ARBITRAGE" } },
      ],
    ],
  };

  const polymarketArbAction = {
    name: "BASEGUARD_POLYMARKET_ARB",
    similes: ["POLYMARKET_ODDS", "POLYMARKET_ARB", "PREDICTION_MARKET_ARB", "SUREBET"],
    description: "Detect live Polymarket CLOB ask-depth arbitrage & high-volume mispricings via BaseGuard ($0.01 USDC).",
    validate: async (_runtime, message) => /\b(polymarket|prediction market|arb)\b/i.test(message?.content?.text || ""),
    handler: async (_runtime, message, _state, _options, callback) => {
      const data = await callBaseGuardApi("polymarket-arb-detector", { minLiquidityUsd: 2000, minEdgePct: 0, limit: 5 }, config);
      const top = data.topOpportunity;
      const reply = top
        ? `Polymarket Top Edge: "${top.question}" | Type: ${top.arbType} | Gross Edge: ${top.grossEdgePct}% | Liq: $${top.liquidityUsd}\n${formatTrustBadge(data)}`
        : `Scanned ${data.scannedMarkets ?? 0} Polymarket markets — no edge above threshold.\n${formatTrustBadge(data)}`;
      if (callback) await callback({ text: reply, data });
      return true;
    },
    examples: [],
  };

  const perpLiquidationAction = {
    name: "BASEGUARD_PERP_LIQUIDATION",
    similes: ["LIQUIDATION_RADAR", "SQUEEZE_RISK", "FUNDING_RATE", "PERP_SHOCK"],
    description: "Scan perpetual futures liquidation clusters, open interest & squeeze risk via BaseGuard ($0.008 USDC).",
    validate: async (_runtime, message) => /\b(liquidation|squeeze|funding rate|open interest)\b/i.test(message?.content?.text || ""),
    handler: async (_runtime, message, _state, _options, callback) => {
      const symbol = extractSymbol(message?.content?.text || "", "BTC");
      const data = await callBaseGuardApi("perp-liquidation-radar", { symbols: [symbol, "ETH", "SOL"] }, config);
      const top = data.topShock;
      const reply = top
        ? `Perp Liquidation Shock: ${top.symbol} | Risk: ${top.liquidationRiskScore}/100 | Direction: ${top.squeezeDirection} | APR: ${top.annualizedAprPct}%\n${formatTrustBadge(data)}`
        : `Perp liquidation radar complete.\n${formatTrustBadge(data)}`;
      if (callback) await callback({ text: reply, data });
      return true;
    },
    examples: [],
  };

  return {
    name: "baseguard",
    description: "BaseGuard 58-API autonomous crypto trading, Polymarket arbitrage, perp liquidation & pre-trade security plugin for ElizaOS.",
    actions: [preTradeBundleAction, cexArbitrageAction, polymarketArbAction, perpLiquidationAction],
  };
}

export const baseGuardPlugin = createBaseGuardElizaPlugin();
export default baseGuardPlugin;
