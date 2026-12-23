# @baseguard1324/elizaos-plugin

Official ElizaOS plugin for [BaseGuard](https://baseguard.xyz). Compatible with ElizaOS 1.x and 2.x.

## Install

```bash
npm install @baseguard1324/elizaos-plugin
```

```ts
import { baseGuardPlugin, createBaseGuardElizaPlugin } from "@baseguard1324/elizaos-plugin";

export const character = {
  plugins: [baseGuardPlugin],
  // or with explicit options:
  // plugins: [createBaseGuardElizaPlugin({ apiKey: process.env.BASEGUARD_API_KEY })],
};
```

## Settings

Read from `runtime.getSetting(...)` first, then `process.env`, then plugin options.

| Setting | Purpose |
| --- | --- |
| `BASEGUARD_API_KEY` | Prepaid key (`X-API-Key`) |
| `RAPIDAPI_KEY` | RapidAPI key |
| `BASEGUARD_PRIVATE_KEY` / `EVM_PRIVATE_KEY` / `BUYER_PRIVATE_KEY` | Agent wallet key for automatic x402 payment |
| `BASEGUARD_REFERRER_WALLET` | Optional 0x wallet for 10% referral credits |
| `BASEGUARD_BASE_URL` | Optional API base URL |
| `BASEGUARD_FREE_TRIAL` | `false` disables the starter free trial |

## Actions

`BASEGUARD_PRE_TRADE_BUNDLE`, `BASEGUARD_QUICK_VET`, `BASEGUARD_TOKEN_RISK_AUDIT`, `BASEGUARD_TX_FIREWALL`, `BASEGUARD_ACTION_GATE`, `BASEGUARD_DEX_LIQUIDITY_QUOTE`, `BASEGUARD_WHALE_FLOW_SIGNAL`, `BASEGUARD_CEX_ARBITRAGE`, `BASEGUARD_MEV_SLIPPAGE_SIMULATOR`, `BASEGUARD_SIGNED_COMPLIANCE_CERTIFICATE`, `BASEGUARD_POLYMARKET_ARB`, `BASEGUARD_PERP_LIQUIDATION`.

Each action declares `parameters` (address, tokenAddress, chain, ...). If no structured parameter is given, the address is read from the message text. Chains are detected only when explicitly named (`on bsc`, `arbitrum`, ...); the word "arbitrage" is not treated as Arbitrum. Solana mints must be 32-44 base58 characters and contain a digit, so ordinary English words never match.

Handlers return an `ActionResult` (`{ success, text, data }`) and also call the ElizaOS 1.x `callback` when provided.

## Payment order

Every paid call follows the same order:

1. **Prepaid key**: `BASEGUARD_API_KEY` (sent as `X-API-Key`), or `RAPIDAPI_KEY`.
2. **Automatic x402 payment**: when an agent wallet is configured (`BASEGUARD_PRIVATE_KEY`, `EVM_PRIVATE_KEY`, `BUYER_PRIVATE_KEY`, an `evmSigner`, or a `paymentFetch`). Uses `@x402/fetch` v2 (`PAYMENT-SIGNATURE`) and falls back to x402 v1 (`X-PAYMENT`) if the server only returns a v1 quote. A single payment above `maxPaymentUsd` (default $0.25) is refused.
3. **Keyless free trial**: `X-BaseGuard-Free-Trial: 1` is sent **only** to the 5 starter endpoints (`live-token-price`, `token-risk-audit`, `solana-token-audit`, `url-phishing-check`, `quick-vet`). Set `allowFreeTrial: false` to disable.
4. **Clear 402 guidance**: the error names the price and points to https://baseguard.xyz/credits.

Paid endpoints are never requested for free. Optional `BASEGUARD_REFERRER_WALLET` (0x) accrues 10% referral credits.

## Registry metadata

`package.json` includes `agentConfig.pluginParameters` for the settings above.

## License

MIT
