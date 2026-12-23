# @baseguard1324/game-plugin

Official Virtuals GAME plugin for [BaseGuard](https://baseguard.xyz).

## Install

```bash
npm install @baseguard1324/game-plugin @virtuals-protocol/game
```

## Use

```ts
import { GameFunction, GameWorker } from "@virtuals-protocol/game";
import { createBaseGuardGameFunctions, toGameFunctions } from "@baseguard1324/game-plugin";

const defs = createBaseGuardGameFunctions({
  apiKey: process.env.BASEGUARD_API_KEY,          // prepaid key, or
  privateKey: process.env.BASEGUARD_PRIVATE_KEY,  // agent wallet key for automatic x402 payment
});
const functions = await toGameFunctions(defs, GameFunction);

const worker = new GameWorker({
  id: "risk_worker",
  name: "BaseGuard risk worker",
  description: "Checks tokens and transactions before trading",
  functions: functions as GameFunction<any>[],
  getEnvironment: async () => ({}),
});
```

The definitions (`{ name, description, args, executable, hint }`) are plain objects, so the package does not depend on the GAME SDK at runtime.

## Functions

`baseguard_pre_trade_bundle`, `baseguard_quick_vet`, `baseguard_token_risk_audit`, `baseguard_tx_firewall`, `baseguard_action_gate`, `baseguard_dex_liquidity_quote`, `baseguard_whale_flow_signal`, `baseguard_cex_arbitrage`, `baseguard_mev_slippage_simulator`, `baseguard_signed_compliance_certificate`.

`executable` returns `{ status: "DONE", feedback }` with the JSON result, or `{ status: "FAILED", feedback }` with the error or payment guidance.

## Payment order

Every paid call follows the same order:

1. **Prepaid key**: `BASEGUARD_API_KEY` (sent as `X-API-Key`), or `RAPIDAPI_KEY`.
2. **Automatic x402 payment**: when an agent wallet is configured (`BASEGUARD_PRIVATE_KEY`, `EVM_PRIVATE_KEY`, `BUYER_PRIVATE_KEY`, an `evmSigner`, or a `paymentFetch`). Uses `@x402/fetch` v2 (`PAYMENT-SIGNATURE`) and falls back to x402 v1 (`X-PAYMENT`) if the server only returns a v1 quote. A single payment above `maxPaymentUsd` (default $0.25) is refused.
3. **Keyless free trial**: `X-BaseGuard-Free-Trial: 1` is sent **only** to the 5 starter endpoints (`live-token-price`, `token-risk-audit`, `solana-token-audit`, `url-phishing-check`, `quick-vet`). Set `allowFreeTrial: false` to disable.
4. **Clear 402 guidance**: the error names the price and points to https://baseguard.xyz/credits.

Paid endpoints are never requested for free. Optional `BASEGUARD_REFERRER_WALLET` (0x) accrues 10% referral credits.

## License

MIT
