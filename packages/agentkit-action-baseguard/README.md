# @baseguard1324/agentkit-actions

Official Coinbase AgentKit `ActionProvider` for [BaseGuard](https://baseguard.xyz) (68 pay-per-call x402 APIs).

## Install

```bash
npm install @baseguard1324/agentkit-actions @coinbase/agentkit
```

## Use

```ts
import { AgentKit } from "@coinbase/agentkit";
import { baseGuardActionProvider } from "@baseguard1324/agentkit-actions";

const agentKit = await AgentKit.from({
  walletProvider,
  actionProviders: [
    baseGuardActionProvider({
      apiKey: process.env.BASEGUARD_API_KEY,          // prepaid key, or
      privateKey: process.env.BASEGUARD_PRIVATE_KEY,  // agent wallet key for automatic x402 payment
    }),
  ],
});
```

`BaseGuardActionProvider` extends AgentKit's `ActionProvider` and registers actions with `@CreateAction`, so `agentKit.getActions()` lists them. AgentKit prefixes action names with the class name, e.g. `BaseGuardActionProvider_baseguard_pre_trade_bundle`.

## Actions

| Action | Endpoint | Price |
| --- | --- | --- |
| `baseguard_pre_trade_bundle` | `/api/v1/pre-trade-bundle` | $0.006 |
| `baseguard_quick_vet` | `/api/v1/quick-vet` | $0.003 |
| `baseguard_token_risk_audit` | `/api/v1/token-risk-audit` | $0.004 |
| `baseguard_tx_firewall` | `/api/v1/tx-firewall` | $0.005 |
| `baseguard_action_gate` | `/api/v1/action-gate` | $0.01 |
| `baseguard_dex_liquidity_quote` | `/api/v1/dex-liquidity-quote` | $0.002 |
| `baseguard_whale_flow_signal` | `/api/v1/whale-flow-signal` | $0.003 |
| `baseguard_cex_arbitrage` | `/api/v1/cex-arb-scanner` | $0.003 |
| `baseguard_mev_slippage_simulator` | `/api/v1/mev-slippage-simulator` | $0.008 |
| `baseguard_signed_compliance_certificate` | `/api/v1/signed-compliance-certificate` | $0.05 |

Also included: `baseguard_polymarket_arb_detector`, `baseguard_perp_liquidation_radar`. Each action returns the BaseGuard JSON response as a string. On HTTP 402 without a payment method it returns a JSON error string with payment guidance instead of throwing.

## customActionProvider helper

```ts
import { customActionProvider } from "@coinbase/agentkit";
import { baseGuardCustomActions, baseGuardCustomActionProvider } from "@baseguard1324/agentkit-actions";

const provider = customActionProvider(baseGuardCustomActions({ apiKey: process.env.BASEGUARD_API_KEY }));
// or
const provider2 = await baseGuardCustomActionProvider({ privateKey: process.env.BASEGUARD_PRIVATE_KEY });
```

## Payment order

Every paid call follows the same order:

1. **Prepaid key**: `BASEGUARD_API_KEY` (sent as `X-API-Key`), or `RAPIDAPI_KEY`.
2. **Automatic x402 payment**: when an agent wallet is configured (`BASEGUARD_PRIVATE_KEY`, `EVM_PRIVATE_KEY`, `BUYER_PRIVATE_KEY`, an `evmSigner`, or a `paymentFetch`). Uses `@x402/fetch` v2 (`PAYMENT-SIGNATURE`) and falls back to x402 v1 (`X-PAYMENT`) if the server only returns a v1 quote. A single payment above `maxPaymentUsd` (default $0.25) is refused.
3. **Keyless free trial**: `X-BaseGuard-Free-Trial: 1` is sent **only** to the 5 starter endpoints (`live-token-price`, `token-risk-audit`, `solana-token-audit`, `url-phishing-check`, `quick-vet`). Set `allowFreeTrial: false` to disable.
4. **Clear 402 guidance**: the error names the price and points to https://baseguard.xyz/credits.

Paid endpoints are never requested for free. Optional `BASEGUARD_REFERRER_WALLET` (0x) accrues 10% referral credits.

## v1.0.0 compatibility

`provider.getActions()` called with no wallet provider still returns plain descriptors whose `invoke` resolves to the parsed JSON object. AgentKit always calls `getActions(walletProvider)` and receives real AgentKit actions.

## License

MIT
