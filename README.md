<div align="center">

<img src="https://baseguard.xyz/logo.png" alt="BaseGuard" width="84" height="84" />

# baseguard-agent-plugins

**Official agent framework plugins & n8n community node for [BaseGuard](https://baseguard.xyz) — 66 x402 v2 APIs across 10 settlement chains: OpenAI-compatible LLM, deep research, structured scraping, domain intel, action-gate, multi-chain RPC, crypto trading & security.**

[![GitHub Stars](https://img.shields.io/github/stars/m-yusufuysal/baseguard-agent-plugins?style=flat-square&logo=github)](https://github.com/m-yusufuysal/baseguard-agent-plugins/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![ElizaOS](https://img.shields.io/badge/ElizaOS-Plugin-6366f1?style=flat-square)](packages/elizaos-plugin-baseguard)
[![AgentKit](https://img.shields.io/badge/Coinbase-AgentKit-0052ff?style=flat-square)](packages/agentkit-action-baseguard)
[![n8n](https://img.shields.io/badge/n8n-Community%20Node-ea4b71?style=flat-square)](packages/n8n-nodes-baseguard)
[![BaseGuard](https://img.shields.io/badge/BaseGuard-66%20APIs%20%7C%2042%20MCP%20%7C%2010%20Chains-00c853?style=flat-square)](https://baseguard.xyz)

</div>

---

## Packages

| Package | Framework | Included Actions / Operations |
| :--- | :--- | :--- |
| [`@baseguard1324/elizaos-plugin`](packages/elizaos-plugin-baseguard) | **ElizaOS** | `BASEGUARD_PRE_TRADE_BUNDLE`, `BASEGUARD_CEX_ARBITRAGE`, `BASEGUARD_POLYMARKET_ARB`, `BASEGUARD_PERP_LIQUIDATION` + `Verified by BaseGuard (Ed25519)` trust badge |
| [`@baseguard1324/agentkit-actions`](packages/agentkit-action-baseguard) | **Coinbase AgentKit** | 7 `ActionProvider` methods including `pre_trade_bundle`, `mev_slippage_simulator`, `signed_compliance_certificate` & `signed_price_attestation` |
| [`n8n-nodes-baseguard`](packages/n8n-nodes-baseguard) | **n8n** | 13 real-time trading/security operations + ready-to-import workflow templates |

## 10% Builder Referral Credits

Every package supports `BASEGUARD_REFERRER_WALLET=0xYourBaseWallet` (or `referrerWallet` in credentials). Whenever an agent or user runs a paid query through your plugin/template, **10% of the payment accrues as claimable USDC credits** via `POST https://baseguard.xyz/api/v1/credits/claim-referral` (EIP-191 verified).

## Quick Usage

### ElizaOS

```js
import { createBaseGuardElizaPlugin } from "@baseguard1324/elizaos-plugin";

const plugin = createBaseGuardElizaPlugin({
  apiKey: process.env.BASEGUARD_API_KEY, // or rapidApiKey / x402-fetch
  referrerWallet: "0xYourWallet",
});
```

### Coinbase AgentKit

```js
import { baseGuardActionProvider } from "@baseguard1324/agentkit-actions";

const provider = baseGuardActionProvider({
  apiKey: process.env.BASEGUARD_API_KEY,
  referrerWallet: "0xYourWallet",
});
const actions = provider.getActions();
```

### n8n Community Node

Import `packages/n8n-nodes-baseguard/templates/cex-arb-discord-alert.json` into n8n and configure your `BaseGuard API` credential (Prepaid `X-API-Key` or `RapidAPI Key`).

## Verification

```bash
npm test
```

## License

[MIT](LICENSE)
