# `baseguard-x402` — Official Python SDK & Pre-Sign Policy Enforcer

Zero-dependency Python SDK for [BaseGuard](https://baseguard.xyz) — **66 pay-per-call x402 v2 APIs across 10 chains** (`Base`, `Polygon`, `Arbitrum`, `Avalanche`, `Optimism`, `Ethereum`, `Monad`, `World`, `BSC`, `Solana`):

- **Pre-Trade & Wallet Security:** `/api/v1/action-gate` (`$0.01`), `/api/v1/token-risk-audit` (`$0.004`), `/api/v1/deep-honeypot-audit` (`$0.01`), `/api/v1/solana-token-audit` (`$0.004`)
- **General AI Agent Tools:** `/api/v1/deep-research` (`$0.05`), `/api/v1/scrape-structured` (`$0.02`), `/api/v1/domain-intel` (`$0.015`), `/api/v1/chat/completions` (`$0.01`), `/api/v1/rpc` (`$0.002`)
- **Non-Custodial Pre-Sign Policy Enforcer:** Hard-blocks wallet signing (`0` signer calls) when BaseGuard returns `BLOCK` / `REQUIRE_MANUAL_REVIEW` or when local spend caps are exceeded.

## Install

```bash
pip install baseguard-x402
# Optional: enable local Ed25519 JWKS signature verification
pip install "baseguard-x402[ed25519]"
```

## Quick Start — Hard-Block Risky Agent Trades

```python
import os
from baseguard_x402 import BaseGuardEnforcer, BaseGuardPolicyBlockedError

enforcer = BaseGuardEnforcer(
    api_key=os.environ["BASEGUARD_KEY"],  # $1 starter key at https://baseguard.xyz/credits
    max_usd_per_tx=500.0,
    max_usd_per_day=2000.0,
    allowed_chains=["base", "arbitrum", "polygon", "ethereum", "solana"],
)

try:
    out = enforcer.guard_action(
        {"actionType": "swap", "chain": "base", "target": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "amountUsd": 100},
        lambda verdict: wallet.send_transaction(tx),
    )
except BaseGuardPolicyBlockedError as err:
    print("Blocked before signing:", err.code, err.reasons)
```

## Direct API Client

```python
from baseguard_x402 import BaseGuardClient

bg = BaseGuardClient(api_key="bg_live_...")
audit = bg.token_risk_audit("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", chain="base")
research = bg.deep_research("x402 protocol adoption", max_sources=3)
```

- **Credits (`$1` across 22 rails):** https://baseguard.xyz/credits
- **Remote MCP:** https://baseguard.xyz/mcp (1 free live call/day)
- **JWKS Public Key:** https://baseguard.xyz/.well-known/jwks.json
