/**
 * Official Coinbase AgentKit ActionProvider for BaseGuard (https://baseguard.xyz)
 * Works with Prepaid X-API-Key, RapidAPI, or x402-fetch wrapped fetchImpl.
 * Automatically forwards optional `referrerWallet` (10% USDC referral credits).
 */

const DEFAULT_BASE_URL = "https://baseguard.xyz";

export class BaseGuardActionProvider {
  constructor(options = {}) {
    this.name = "baseguard";
    this.baseUrl = (options.baseUrl || process.env.BASEGUARD_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.apiKey = (options.apiKey || process.env.BASEGUARD_API_KEY || "").trim();
    this.rapidApiKey = (options.rapidApiKey || process.env.RAPIDAPI_KEY || "").trim();
    this.rapidApiHost = (options.rapidApiHost || process.env.RAPIDAPI_HOST || "baseguard-crypto-trading-security-ai.p.rapidapi.com").trim();
    this.referrerWallet = (options.referrerWallet || process.env.BASEGUARD_REFERRER_WALLET || "").trim();
    this.fetchImpl = options.fetchImpl || fetch;
  }

  supportsNetwork(network) {
    const id = String(network?.networkId || network?.chainId || network || "").toLowerCase();
    return (
      !id ||
      id.includes("base") ||
      id.includes("ethereum") ||
      id.includes("eth") ||
      id.includes("bsc") ||
      id.includes("bnb") ||
      id.includes("arbitrum") ||
      id.includes("polygon") ||
      id.includes("matic") ||
      id.includes("optimism") ||
      id.includes("avalanche") ||
      id.includes("avax") ||
      id.includes("solana") ||
      /^eip155:(1|10|56|137|8453|42161|43114|84532)$/.test(id)
    );
  }

  async invoke(endpoint, payload = {}) {
    const cleanEp = String(endpoint).replace(/^\/?(api\/v1\/)?/, "");
    const url = this.rapidApiKey ? `https://${this.rapidApiHost}/api/v1/${cleanEp}` : `${this.baseUrl}/api/v1/${cleanEp}`;
    const headers = { "Content-Type": "application/json" };
    if (this.rapidApiKey) {
      headers["x-rapidapi-key"] = this.rapidApiKey;
      headers["x-rapidapi-host"] = this.rapidApiHost;
    } else if (this.apiKey) {
      headers["X-API-Key"] = this.apiKey;
    }

    const body = { ...payload };
    if (this.referrerWallet && !body.referrerWallet && /^0x[a-fA-F0-9]{40}$/.test(this.referrerWallet)) {
      body.referrerWallet = this.referrerWallet;
    }

    const res = await this.fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(`BaseGuard ${cleanEp} HTTP ${res.status}: ${data?.error || JSON.stringify(data).slice(0, 180)}`);
    }
    return data;
  }

  getActions() {
    return [
      {
        name: "baseguard_pre_trade_bundle",
        description:
          "4-in-1 pre-trade gate across 7 EVM chains (Base, ETH, BSC, ARB, POL, OP, AVAX) + Solana: returns live price, honeypot/rug audit, DEX slippage & whale flow with ALLOW/CAUTION/BLOCK verdict ($0.006 USDC).",
        invoke: (args) => this.invoke("pre-trade-bundle", args),
      },
      {
        name: "baseguard_cex_arbitrage",
        description:
          "Real-time cross-exchange spot arbitrage spread across OKX, Coinbase & Kraken for BTC, ETH, SOL, DOGE, XRP ($0.003 USDC).",
        invoke: (args) => this.invoke("cex-arb-scanner", args),
      },
      {
        name: "baseguard_polymarket_arb_detector",
        description:
          "Detect live Polymarket CLOB ask-depth arbitrage (YES+NO ask < 1.0) and high-volume mispricing opportunities ($0.01 USDC).",
        invoke: (args) => this.invoke("polymarket-arb-detector", args),
      },
      {
        name: "baseguard_perp_liquidation_radar",
        description:
          "Scan perpetual swap liquidation clusters, open interest, funding APR and squeeze direction ($0.008 USDC).",
        invoke: (args) => this.invoke("perp-liquidation-radar", args),
      },
      {
        name: "baseguard_mev_slippage_simulator",
        description:
          "Simulate AMM price impact (bps), MEV sandwich profitability and order-splitting advice before swapping ($0.008 USDC).",
        invoke: (args) => this.invoke("mev-slippage-simulator", args),
      },
      {
        name: "baseguard_signed_compliance_certificate",
        description:
          "Issue an institutional fail-closed RFC 8785 JCS + Ed25519 signed compliance certificate for a wallet or counterparty contract ($0.05 USDC).",
        invoke: (args) => this.invoke("signed-compliance-certificate", args),
      },
      {
        name: "baseguard_signed_price_attestation",
        description:
          "Issue a multi-venue spot quorum median price proof signed with RFC 8785 JCS + Ed25519 ($0.05 USDC).",
        invoke: (args) => this.invoke("signed-price-attestation", args),
      },
    ];
  }
}

export function baseGuardActionProvider(options = {}) {
  return new BaseGuardActionProvider(options);
}

export default baseGuardActionProvider;
