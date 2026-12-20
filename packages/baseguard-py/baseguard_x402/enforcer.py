import base64
import hashlib
import json
import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple, TypeVar

from .client import BaseGuardClient, DEFAULT_BASE_URL

T = TypeVar("T")
DEFAULT_PAY_TO = "0xaE4B6B1CbDAe767D27d2C5D906FF578f60b584D5"
ACTION_GATE_PATH = "/api/v1/action-gate"


def _canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


class BaseGuardPolicyBlockedError(RuntimeError):
    """Raised before signing when local spend rules or BaseGuard /action-gate block an action."""

    def __init__(
        self,
        code: str,
        message: str,
        risk_score: Optional[float] = None,
        reasons: Optional[List[str]] = None,
        verdict: Optional[Dict[str, Any]] = None,
    ):
        super().__init__(message)
        self.code = code
        self.risk_score = risk_score
        self.reasons = reasons or []
        self.verdict = verdict


class BaseGuardEnforcer:
    """Non-custodial, fail-closed pre-sign policy enforcer for Python AI agents."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        client: Optional[BaseGuardClient] = None,
        max_usd_per_tx: Optional[float] = None,
        max_usd_per_day: Optional[float] = None,
        allowed_chains: Optional[Iterable[str]] = None,
        blocked_targets: Optional[Iterable[str]] = None,
        block_on_review: bool = True,
        fail_closed: bool = True,
        verify_ed25519: bool = False,
        expected_pay_to: str = DEFAULT_PAY_TO,
        max_receipt_age_sec: int = 300,
    ):
        self.client = client or BaseGuardClient(api_key=api_key, base_url=base_url)
        self.max_usd_per_tx = max_usd_per_tx
        self.max_usd_per_day = max_usd_per_day
        self.allowed_chains = {c.strip().lower() for c in allowed_chains} if allowed_chains else None
        self.blocked_targets = {t.strip().lower() for t in blocked_targets} if blocked_targets else None
        self.block_on_review = block_on_review
        self.fail_closed = fail_closed
        self.verify_ed25519 = verify_ed25519
        self.expected_pay_to = expected_pay_to
        self.max_receipt_age_sec = max_receipt_age_sec
        self._spend_log: List[Tuple[float, float]] = []
        self._jwks_cache: Optional[Tuple[float, Dict[str, Any]]] = None

    def get_rolling_24h_spend_usd(self) -> float:
        cutoff = time.time() - 86400.0
        self._spend_log = [(ts, amt) for ts, amt in self._spend_log if ts >= cutoff]
        return sum(amt for _, amt in self._spend_log)

    def _verify_signature(self, verdict: Dict[str, Any]) -> None:
        att = verdict.get("ed25519Attestation")
        if not isinstance(att, dict) or not att.get("signature") or not att.get("keyId"):
            raise BaseGuardPolicyBlockedError("SIGNATURE_MISSING", "Missing Ed25519 attestation", verdict=verdict)
        stripped = {k: v for k, v in verdict.items() if k not in ("ed25519Attestation", "signedReceipt", "attestation")}
        expected_hash = "0x" + hashlib.sha256(_canonical_json(stripped).encode("utf-8")).hexdigest()
        if expected_hash != att.get("payloadHash"):
            raise BaseGuardPolicyBlockedError("SIGNATURE_INVALID", "Payload hash mismatch (tampered)", verdict=verdict)

        try:
            from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey  # type: ignore
        except ImportError as exc:
            raise BaseGuardPolicyBlockedError(
                "SIGNATURE_INVALID",
                "Install `pip install baseguard-x402[ed25519]` to enable Ed25519 verification",
                verdict=verdict,
            ) from exc

        now = time.time()
        if not self._jwks_cache or now - self._jwks_cache[0] > 300:
            self._jwks_cache = (now, self.client.jwks())
        keys = self._jwks_cache[1].get("keys", [])
        jwk = next((k for k in keys if k.get("kid") == att.get("keyId")), None)
        if not jwk or not jwk.get("x"):
            raise BaseGuardPolicyBlockedError("SIGNATURE_INVALID", f"Unknown keyId: {att.get('keyId')}", verdict=verdict)

        def _b64u(s: str) -> bytes:
            pad = "=" * ((4 - len(s) % 4) % 4)
            return base64.urlsafe_b64decode(s + pad)

        pub = Ed25519PublicKey.from_public_bytes(_b64u(jwk["x"]))
        msg = _canonical_json(
            {
                "endpoint": ACTION_GATE_PATH,
                "payTo": self.expected_pay_to,
                "signedAt": att.get("signedAt"),
                "payloadHash": att.get("payloadHash"),
            }
        ).encode("utf-8")
        try:
            pub.verify(_b64u(att["signature"]), msg)
        except Exception as exc:
            raise BaseGuardPolicyBlockedError("SIGNATURE_INVALID", "Ed25519 signature invalid", verdict=verdict) from exc

    def evaluate_action(self, action: Dict[str, Any]) -> Dict[str, Any]:
        amount = float(action.get("amountUsd") or 0.0)
        chain = str(action.get("chain") or "").strip().lower()
        target = str(action.get("target") or "").strip()

        if self.max_usd_per_tx is not None and amount > self.max_usd_per_tx:
            raise BaseGuardPolicyBlockedError(
                "LOCAL_SPEND_CAP_PER_TX",
                f"Blocked locally: ${amount} exceeds max_usd_per_tx (${self.max_usd_per_tx}).",
                reasons=["LOCAL_SPEND_CAP_PER_TX"],
            )
        if self.max_usd_per_day is not None and self.get_rolling_24h_spend_usd() + amount > self.max_usd_per_day:
            raise BaseGuardPolicyBlockedError(
                "LOCAL_SPEND_CAP_DAILY",
                f"Blocked locally: exceeds max_usd_per_day (${self.max_usd_per_day}).",
                reasons=["LOCAL_SPEND_CAP_DAILY"],
            )
        if self.allowed_chains is not None and chain and chain not in self.allowed_chains:
            raise BaseGuardPolicyBlockedError(
                "LOCAL_CHAIN_NOT_ALLOWED",
                f"Blocked locally: chain '{chain}' not allowed.",
                reasons=["LOCAL_CHAIN_NOT_ALLOWED"],
            )
        if self.blocked_targets is not None and target.lower() in self.blocked_targets:
            raise BaseGuardPolicyBlockedError(
                "LOCAL_TARGET_BLOCKED",
                f"Blocked locally: target '{target}' is denylisted.",
                reasons=["LOCAL_TARGET_BLOCKED"],
            )

        try:
            verdict = self.client.action_gate(
                target=target,
                action_type=str(action.get("actionType") or "swap"),
                chain=chain or None,
                amount_usd=action.get("amountUsd"),
                spender=action.get("spender"),
            )
        except Exception as exc:
            if self.fail_closed:
                raise BaseGuardPolicyBlockedError(
                    "ORACLE_UNREACHABLE_FAIL_CLOSED",
                    f"BaseGuard action-gate failed ({exc}); fail-closed blocking signature.",
                    reasons=["ORACLE_UNREACHABLE_FAIL_CLOSED"],
                ) from exc
            raise

        if self.verify_ed25519:
            self._verify_signature(verdict)

        enforcement = verdict.get("enforcement") or {}
        exp_str = enforcement.get("expiresAt")
        if isinstance(exp_str, str):
            exp_dt = datetime.fromisoformat(exp_str.replace("Z", "+00:00"))
            if datetime.now(timezone.utc) > exp_dt:
                raise BaseGuardPolicyBlockedError("RECEIPT_EXPIRED", "Enforcement receipt expired.", verdict=verdict)

        decision = verdict.get("decision")
        if decision == "BLOCK":
            raise BaseGuardPolicyBlockedError(
                "VERDICT_BLOCK",
                f"BaseGuard BLOCKED action (riskScore={verdict.get('riskScore')})",
                risk_score=verdict.get("riskScore"),
                reasons=verdict.get("reasons") or [],
                verdict=verdict,
            )
        if self.block_on_review and decision == "REQUIRE_MANUAL_REVIEW":
            raise BaseGuardPolicyBlockedError(
                "VERDICT_REQUIRE_MANUAL_REVIEW",
                f"BaseGuard requires manual review (riskScore={verdict.get('riskScore')})",
                risk_score=verdict.get("riskScore"),
                reasons=verdict.get("reasons") or [],
                verdict=verdict,
            )
        if enforcement.get("allowSigning") is False:
            raise BaseGuardPolicyBlockedError(
                "ENFORCEMENT_DISALLOWED",
                "BaseGuard enforcement.allowSigning=False",
                risk_score=verdict.get("riskScore"),
                reasons=verdict.get("reasons") or [],
                verdict=verdict,
            )

        return verdict

    def guard_action(self, action: Dict[str, Any], sign_fn: Callable[[Dict[str, Any]], T]) -> Dict[str, Any]:
        verdict = self.evaluate_action(action)
        amount = float(action.get("amountUsd") or 0.0)
        if amount > 0:
            self._spend_log.append((time.time(), amount))
        result = sign_fn(verdict)
        return {"result": result, "verdict": verdict}
