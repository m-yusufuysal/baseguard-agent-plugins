<div align="center">

<img src="https://baseguard.xyz/logo.png" alt="BaseGuard" width="84" height="84" />

# baseguard-agent-plugins

**Official agent framework plugins and n8n community node for [BaseGuard](https://baseguard.xyz): 68 pay-per-call x402 v2 APIs (72 resources indexed on x402scan) and 42 remote MCP tools.**

</div>

---

## Packages

| Package | Framework | Version | Contents |
| :--- | :--- | :---: | :--- |
| [`@baseguard1324/agentkit-actions`](packages/agentkit-action-baseguard) | **Coinbase AgentKit** | 1.1.0 | Real `ActionProvider` subclass with `@CreateAction` + zod schemas, 10 primary actions, `customActionProvider` helper |
| [`@baseguard1324/elizaos-plugin`](packages/elizaos-plugin-baseguard) | **ElizaOS** (1.x and 2.x) | 1.1.0 | 12 actions with `parameters`, runtime settings, multi-chain, `ActionResult` |
| [`@baseguard1324/game-plugin`](packages/game-plugin-baseguard) | **Virtuals GAME** | 1.0.0 | 10 `GameFunction`-compatible functions |
| [`n8n-nodes-baseguard`](packages/n8n-nodes-baseguard) | **n8n** | 1.1.0 | 13 trading/security operations + workflow template |
| [`baseguard-x402` (Python)](packages/baseguard-py) | Python SDK | 2.5.1 | Client + fail-closed pre-sign enforcer |

## Install

```bash
# Coinbase AgentKit
npm install @baseguard1324/agentkit-actions @coinbase/agentkit

# ElizaOS
npm install @baseguard1324/elizaos-plugin

# Virtuals GAME
npm install @baseguard1324/game-plugin @virtuals-protocol/game
```

### Coinbase AgentKit

```ts
import { baseGuardActionProvider } from "@baseguard1324/agentkit-actions";

const provider = baseGuardActionProvider({
  apiKey: process.env.BASEGUARD_API_KEY,          // or
  privateKey: process.env.BASEGUARD_PRIVATE_KEY,  // automatic x402 payment
});
// pass provider in AgentKit.from({ actionProviders: [provider] })
```

### ElizaOS

```ts
import { baseGuardPlugin } from "@baseguard1324/elizaos-plugin";

const character = { plugins: [baseGuardPlugin] };
// settings: BASEGUARD_API_KEY or BASEGUARD_PRIVATE_KEY / EVM_PRIVATE_KEY (runtime.getSetting or env)
```

### Virtuals GAME

```ts
import { createBaseGuardGameFunctions, toGameFunctions } from "@baseguard1324/game-plugin";

const functions = await toGameFunctions(createBaseGuardGameFunctions({ apiKey: process.env.BASEGUARD_API_KEY }));
```

## Payment order (shared core)

1. Prepaid `BASEGUARD_API_KEY` (`X-API-Key`) or `RAPIDAPI_KEY`.
2. Automatic x402 payment from a configured agent wallet: `@x402/fetch` v2 (`PAYMENT-SIGNATURE`), with x402 v1 (`X-PAYMENT`) fallback. Per-payment cap `maxPaymentUsd` defaults to $0.25.
3. Keyless free trial (`X-BaseGuard-Free-Trial: 1`) **only** on the 5 starter endpoints: `live-token-price`, `token-risk-audit`, `solana-token-audit`, `url-phishing-check`, `quick-vet`.
4. Otherwise a clear HTTP 402 error with the price and https://baseguard.xyz/credits.

Paid endpoints are never made free. Optional `BASEGUARD_REFERRER_WALLET` accrues 10% referral credits.

## 10% Builder Referral Credits

Set `BASEGUARD_REFERRER_WALLET=0xYourBaseWallet`. When an agent runs a paid query through your plugin, 10% of the payment accrues as claimable USDC credits via `POST https://baseguard.xyz/api/v1/credits/claim-referral` (EIP-191 verified).

## Development

The shared client core lives in `packages/agentkit-action-baseguard/src/shared/` and is copied into the ElizaOS and GAME packages; the test suite fails if the copies diverge.

```bash
npm install
npm run build
npm test
```

## License

[MIT](LICENSE)
