import json
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, Optional

DEFAULT_BASE_URL = "https://baseguard.xyz"


class BaseGuardHttpError(RuntimeError):
    def __init__(self, status: int, body: Any, message: str = ""):
        super().__init__(message or f"BaseGuard HTTP {status}")
        self.status = status
        self.body = body


class BaseGuardClient:
    """Thin zero-dependency Python client for BaseGuard's 66 x402 v2 APIs across 10 chains."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout_sec: float = 25.0,
        payment_signature_provider: Optional[Callable[[str, Dict[str, Any], Dict[str, Any]], str]] = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.api_key = (api_key or "").strip() or None
        self.timeout_sec = timeout_sec
        self.payment_signature_provider = payment_signature_provider

    def _request(self, method: str, path: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        url = f"{self.base_url}{path}"
        headers = {"Accept": "application/json", "User-Agent": "baseguard-x402-py/2.5.1"}
        data: Optional[bytes] = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(payload).encode("utf-8")
        if self.api_key:
            headers["X-BaseGuard-Key"] = self.api_key

        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_sec) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = {"raw": raw}

            # Optional autonomous x402 v2 retry if caller supplies a payment_signature_provider
            if err.code == 402 and self.payment_signature_provider is not None:
                sig_header = self.payment_signature_provider(url, parsed, dict(err.headers.items()))
                retry_headers = dict(headers)
                retry_headers["PAYMENT-SIGNATURE"] = sig_header
                retry_req = urllib.request.Request(url, data=data, headers=retry_headers, method=method)
                with urllib.request.urlopen(retry_req, timeout=self.timeout_sec) as resp2:
                    return json.loads(resp2.read().decode("utf-8"))

            raise BaseGuardHttpError(err.code, parsed, f"BaseGuard HTTP {err.code} on {path}") from err

    def status(self) -> Dict[str, Any]:
        return self._request("GET", "/api/v1/status")

    def jwks(self) -> Dict[str, Any]:
        return self._request("GET", "/.well-known/jwks.json")

    def action_gate(
        self,
        target: str,
        action_type: str = "swap",
        chain: Optional[str] = None,
        amount_usd: Optional[float] = None,
        spender: Optional[str] = None,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"actionType": action_type, "target": target}
        if chain:
            body["chain"] = chain
        if amount_usd is not None:
            body["amountUsd"] = amount_usd
        if spender:
            body["spender"] = spender
        return self._request("POST", "/api/v1/action-gate", body)

    def token_risk_audit(self, address: str, chain: str = "base") -> Dict[str, Any]:
        return self._request("POST", "/api/v1/token-risk-audit", {"address": address, "chain": chain})

    def deep_honeypot_audit(self, address: str, chain: str = "base") -> Dict[str, Any]:
        return self._request("POST", "/api/v1/deep-honeypot-audit", {"address": address, "chain": chain})

    def solana_token_audit(self, mint: str) -> Dict[str, Any]:
        return self._request("POST", "/api/v1/solana-token-audit", {"mint": mint})

    def deep_research(self, query: str, max_sources: int = 3) -> Dict[str, Any]:
        return self._request("POST", "/api/v1/deep-research", {"query": query, "maxSources": max_sources})

    def scrape_structured(self, url: str) -> Dict[str, Any]:
        return self._request("POST", "/api/v1/scrape-structured", {"url": url})

    def domain_intel(self, domain_or_url: str) -> Dict[str, Any]:
        return self._request("POST", "/api/v1/domain-intel", {"domainOrUrl": domain_or_url})

    def rpc(self, chain: str, method: str, params: Optional[list] = None) -> Dict[str, Any]:
        return self._request("POST", "/api/v1/rpc", {"chain": chain, "method": method, "params": params or []})

    def chat_completions(self, messages: list, model: str = "deepseek-chat") -> Dict[str, Any]:
        return self._request("POST", "/api/v1/chat/completions", {"model": model, "messages": messages})
