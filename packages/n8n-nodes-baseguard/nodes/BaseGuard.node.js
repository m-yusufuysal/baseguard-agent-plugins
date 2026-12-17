const OPERATIONS = [
  { name: "Pre-Trade Bundle (4-in-1 Gate, $0.006)", value: "pre-trade-bundle" },
  { name: "CEX Arbitrage Scanner ($0.003)", value: "cex-arb-scanner" },
  { name: "Perp Funding Rate Radar ($0.003)", value: "perp-funding-radar" },
  { name: "Perp Liquidation Radar ($0.008)", value: "perp-liquidation-radar" },
  { name: "Polymarket Arbitrage Detector ($0.01)", value: "polymarket-arb-detector" },
  { name: "MEV Slippage Simulator ($0.008)", value: "mev-slippage-simulator" },
  { name: "Smart-Money Wallet PnL ($0.015)", value: "smart-money-pnl" },
  { name: "Crypto Catalyst News Signal ($0.008)", value: "crypto-catalyst-signal" },
  { name: "1H Technical Signals ($0.003)", value: "market-technical-signals" },
  { name: "Token Risk Audit (7 EVM Chains, $0.004)", value: "token-risk-audit" },
  { name: "Solana Token Audit ($0.004)", value: "solana-token-audit" },
  { name: "Signed Compliance Certificate ($0.05)", value: "signed-compliance-certificate" },
  { name: "Signed Price Attestation ($0.05)", value: "signed-price-attestation" },
];

export class BaseGuard {
  constructor() {
    this.description = {
      displayName: "BaseGuard",
      name: "baseGuard",
      group: ["transform"],
      version: 1,
      subtitle: "={{$parameter[\"operation\"]}}",
      description: "Real-time crypto arbitrage, Polymarket CLOB dislocations, perp liquidations, MEV slippage & 7-EVM + Solana rug-shield APIs",
      defaults: { name: "BaseGuard" },
      inputs: ["main"],
      outputs: ["main"],
      credentials: [{ name: "baseGuardApi", required: true }],
      properties: [
        {
          displayName: "Operation",
          name: "operation",
          type: "options",
          noDataExpression: true,
          options: OPERATIONS,
          default: "cex-arb-scanner",
        },
        {
          displayName: "Payload JSON",
          name: "payloadJson",
          type: "json",
          default: "{\"symbol\":\"BTC\"}",
          description: "JSON body for the selected BaseGuard endpoint.",
        },
      ],
    };
  }

  async execute(fetchImpl = fetch) {
    const items = this.getInputData();
    const creds = await this.getCredentials("baseGuardApi");
    const out = [];

    for (let i = 0; i < items.length; i++) {
      const operation = this.getNodeParameter("operation", i);
      const rawPayload = this.getNodeParameter("payloadJson", i);
      const body = typeof rawPayload === "string" ? JSON.parse(rawPayload || "{}") : { ...(rawPayload || {}) };

      if (creds.referrerWallet && !body.referrerWallet && /^0x[a-fA-F0-9]{40}$/.test(creds.referrerWallet)) {
        body.referrerWallet = creds.referrerWallet;
      }

      const isRapid = creds.authMode === "rapidapi";
      const rapidHost = "baseguard-crypto-trading-security-ai.p.rapidapi.com";
      const url = isRapid
        ? `https://${rapidHost}/api/v1/${operation}`
        : `https://baseguard.xyz/api/v1/${operation}`;
      const headers = { "Content-Type": "application/json" };
      if (isRapid) {
        headers["x-rapidapi-key"] = creds.apiKey;
        headers["x-rapidapi-host"] = rapidHost;
      } else {
        headers["X-API-Key"] = creds.apiKey;
      }

      const res = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25_000),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(`BaseGuard ${operation} HTTP ${res.status}: ${JSON.stringify(json).slice(0, 180)}`);
      }
      out.push({ json });
    }
    return [out];
  }
}

export default BaseGuard;
