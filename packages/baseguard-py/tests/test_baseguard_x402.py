import unittest
from baseguard_x402 import BaseGuardEnforcer, BaseGuardPolicyBlockedError


class FakeClient:
    def __init__(self, verdict=None, exc=None):
        self.verdict = verdict
        self.exc = exc
        self.calls = 0

    def action_gate(self, **kwargs):
        self.calls += 1
        if self.exc:
            raise self.exc
        return self.verdict


class TestBaseGuardPythonEnforcer(unittest.TestCase):
    def test_allows_safe_action_and_tracks_spend(self):
        client = FakeClient({"decision": "ALLOW", "riskScore": 0, "enforcement": {"allowSigning": True}})
        enforcer = BaseGuardEnforcer(client=client, max_usd_per_tx=500, max_usd_per_day=1000, allowed_chains=["base"])
        signed = []
        out = enforcer.guard_action(
            {"actionType": "swap", "chain": "base", "target": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "amountUsd": 125},
            lambda v: signed.append(v["decision"]) or "0xtx",
        )
        self.assertEqual(out["result"], "0xtx")
        self.assertEqual(len(signed), 1)
        self.assertEqual(enforcer.get_rolling_24h_spend_usd(), 125.0)

    def test_hard_blocks_verdict_block_zero_signer_calls(self):
        client = FakeClient({"decision": "BLOCK", "riskScore": 95, "reasons": ["OFAC_SANCTIONED"]})
        enforcer = BaseGuardEnforcer(client=client)
        called = False
        with self.assertRaises(BaseGuardPolicyBlockedError) as ctx:
            enforcer.guard_action(
                {"actionType": "swap", "chain": "base", "target": "0x1111111111111111111111111111111111111111", "amountUsd": 50},
                lambda _: setattr(self, "_x", True),
            )
        self.assertEqual(ctx.exception.code, "VERDICT_BLOCK")
        self.assertFalse(called)

    def test_blocks_local_spend_cap_before_network(self):
        client = FakeClient({"decision": "ALLOW", "riskScore": 0})
        enforcer = BaseGuardEnforcer(client=client, max_usd_per_tx=100)
        with self.assertRaises(BaseGuardPolicyBlockedError) as ctx:
            enforcer.guard_action(
                {"actionType": "swap", "chain": "base", "target": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "amountUsd": 250},
                lambda _: "never",
            )
        self.assertEqual(ctx.exception.code, "LOCAL_SPEND_CAP_PER_TX")
        self.assertEqual(client.calls, 0)

    def test_fails_closed_when_oracle_unreachable(self):
        client = FakeClient(exc=RuntimeError("network down"))
        enforcer = BaseGuardEnforcer(client=client, fail_closed=True)
        with self.assertRaises(BaseGuardPolicyBlockedError) as ctx:
            enforcer.guard_action(
                {"actionType": "swap", "chain": "base", "target": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "amountUsd": 10},
                lambda _: "never",
            )
        self.assertEqual(ctx.exception.code, "ORACLE_UNREACHABLE_FAIL_CLOSED")


if __name__ == "__main__":
    unittest.main()
