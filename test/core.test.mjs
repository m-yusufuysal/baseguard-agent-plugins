import assert from "node:assert/strict";
import fs from "node:fs";
import {
  BaseGuardClient,
  BaseGuardPaymentRequiredError,
  STARTER_ENDPOINTS,
  isStarterEndpoint,
} from "../packages/agentkit-action-baseguard/dist/shared/client.js";

const REF = "0xaE4B6B1CbDAe767D27d2C5D906FF578f60b584D5";
const TEST_KEY = "0x" + "11".repeat(32);
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function paymentRequiredHeader(amount = "3000") {
  const pr = {
    x402Version: 2,
    error: "PAYMENT-SIGNATURE header is required",
    resource: { url: "https://baseguard.xyz/api/v1/quick-vet", description: "quick vet", mimeType: "application/json" },
    accepts: [
      { scheme: "exact", network: "eip155:8453", amount, asset: USDC, payTo: REF, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } },
    ],
  };
  return Buffer.from(JSON.stringify(pr)).toString("base64");
}

function body402(extra = {}) {
  return {
    x402Version: 1,
    error: "X-PAYMENT header is required",
    accepts: [{ scheme: "exact", network: "base", maxAmountRequired: "6000", resource: "https://baseguard.xyz/api/v1/cex-arb-scanner", description: "d", mimeType: "application/json", asset: USDC, payTo: REF, maxTimeoutSeconds: 60 }],
    howToCall: { priceUsd: "$0.006" },
    ...extra,
  };
}

function recorder(handler) {
  const calls = [];
  const fn = async (input, init = {}) => {
    const req = new Request(input, init);
    const url = req.url;
    const headers = Object.fromEntries(req.headers.entries());
    const raw = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    const body = raw ? JSON.parse(raw) : null;
    calls.push({ url: String(url), headers, body });
    return handler(calls.length, { url: String(url), headers, body });
  };
  return { fn, calls };
}

// 1) prepaid API key succeeds on first request
{
  const r = recorder(() => json(200, { verdict: "ALLOW" }));
  const c = new BaseGuardClient({ apiKey: "bg_live_x", referrerWallet: REF, fetchImpl: r.fn, env: {} });
  const out = await c.call("pre-trade-bundle", { address: USDC });
  assert.equal(out.verdict, "ALLOW");
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].headers["x-api-key"], "bg_live_x");
  assert.equal(r.calls[0].body.referrerWallet, REF);
  assert.equal(r.calls[0].url, "https://baseguard.xyz/api/v1/pre-trade-bundle");
  console.log("ok 1 prepaid api key");
}

// 2) no credentials, non-starter endpoint -> 402 guidance with price and credits link, no trial header ever sent
{
  const r = recorder(() => json(402, body402()));
  const c = new BaseGuardClient({ fetchImpl: r.fn, env: {} });
  await assert.rejects(c.call("pre-trade-bundle", { address: USDC }), (err) => {
    assert.ok(err instanceof BaseGuardPaymentRequiredError);
    assert.equal(err.status, 402);
    assert.equal(err.priceUsd, "$0.006");
    assert.match(err.message, /https:\/\/baseguard\.xyz\/credits/);
    assert.match(err.message, /\$0\.006/);
    return true;
  });
  assert.ok(r.calls.every((c) => !c.headers["x-baseguard-free-trial"]), "trial header must not be sent to non-starter endpoints");
  console.log("ok 2 unpaid non-starter -> guidance");
}

// 3) no credentials, starter endpoint -> keyless trial header, only on starter endpoints
{
  const r = recorder((n) => (n === 1 ? json(402, body402()) : json(200, { risk: { verdict: "SAFE" } })));
  const c = new BaseGuardClient({ fetchImpl: r.fn, env: {} });
  const out = await c.call("quick-vet", { address: USDC });
  assert.equal(out.risk.verdict, "SAFE");
  assert.equal(r.calls.length, 2);
  assert.equal(r.calls[1].headers["x-baseguard-free-trial"], "1");
  assert.deepEqual([...STARTER_ENDPOINTS].sort(), ["live-token-price", "quick-vet", "solana-token-audit", "token-risk-audit", "url-phishing-check"]);
  assert.equal(isStarterEndpoint("/api/v1/action-gate"), false);
  console.log("ok 3 starter free trial");
}

// 3b) trial disabled
{
  const r = recorder(() => json(402, body402()));
  const c = new BaseGuardClient({ fetchImpl: r.fn, env: {}, allowFreeTrial: false });
  await assert.rejects(c.call("quick-vet", { address: USDC }), BaseGuardPaymentRequiredError);
  assert.equal(r.calls.length, 1);
  console.log("ok 3b trial can be disabled");
}

// 4) automatic x402 v2 payment with a private key: signs PAYMENT-SIGNATURE and retries
{
  const r = recorder((n, c) => {
    if (c.headers["payment-signature"]) return json(200, { verdict: "ALLOW", paid: true });
    return json(402, body402(), { "payment-required": paymentRequiredHeader("6000") });
  });
  const c = new BaseGuardClient({ privateKey: TEST_KEY, fetchImpl: r.fn, env: {} });
  const out = await c.call("pre-trade-bundle", { address: USDC });
  assert.equal(out.paid, true);
  const paidCall = r.calls.find((c) => c.headers["payment-signature"]);
  assert.ok(paidCall, "expected a retry carrying PAYMENT-SIGNATURE");
  const decoded = JSON.parse(Buffer.from(paidCall.headers["payment-signature"], "base64").toString());
  assert.equal(decoded.x402Version, 2);
  assert.ok(r.calls.every((c) => !c.headers["x-baseguard-free-trial"]), "paid endpoints must not use the trial");
  console.log("ok 4 x402 v2 payment signed with private key");
}

// 5) x402 v1 fallback (X-PAYMENT) when the server returns only a v1 body
{
  const r = recorder((n, c) => {
    if (c.headers["x-payment"]) return json(200, { verdict: "CAUTION", v1: true });
    return json(402, body402());
  });
  const c = new BaseGuardClient({ privateKey: TEST_KEY, fetchImpl: r.fn, env: {} });
  const out = await c.call("cex-arb-scanner", { symbol: "BTC" });
  assert.equal(out.v1, true);
  assert.ok(r.calls.some((c) => c.headers["x-payment"]), "expected X-PAYMENT fallback");
  console.log("ok 5 x402 v1 X-PAYMENT fallback");
}

// 6) spend cap: payment above maxPaymentUsd is refused, then guidance
{
  const r = recorder((n, c) => json(402, body402(), { "payment-required": paymentRequiredHeader("5000000") }));
  const c = new BaseGuardClient({ privateKey: TEST_KEY, fetchImpl: r.fn, env: {}, maxPaymentUsd: 0.25 });
  await assert.rejects(c.call("signed-compliance-certificate", { address: USDC }), (err) => {
    assert.ok(err instanceof BaseGuardPaymentRequiredError);
    assert.equal(err.paymentAttempted, true);
    return true;
  });
  assert.ok(r.calls.every((c) => !c.headers["payment-signature"]), "must not sign a payment above the cap");
  console.log("ok 6 spend cap");
}

// 7) caller-supplied paying fetch is used on 402
{
  const base = recorder(() => json(402, body402()));
  const payer = recorder(() => json(200, { viaPayer: true }));
  const c = new BaseGuardClient({ fetchImpl: base.fn, paymentFetch: payer.fn, env: {} });
  const out = await c.call("action-gate", { target: USDC });
  assert.equal(out.viaPayer, true);
  console.log("ok 7 custom paying fetch");
}

// 8) non-402 errors surface as API errors
{
  const r = recorder(() => json(400, { error: "invalid address" }));
  const c = new BaseGuardClient({ apiKey: "k", fetchImpl: r.fn, env: {} });
  await assert.rejects(c.call("quick-vet", { address: "bad" }), (err) => err.status === 400 && /invalid address/.test(err.message));
  console.log("ok 8 non-402 error");
}

// 9) copies of the shared core are identical across packages
{
  const files = ["client.ts", "catalog.ts", "helpers.ts"];
  for (const f of files) {
    const a = fs.readFileSync(new URL("../packages/agentkit-action-baseguard/src/shared/" + f, import.meta.url), "utf8");
    for (const p of ["elizaos-plugin-baseguard", "game-plugin-baseguard"]) {
      const b = fs.readFileSync(new URL("../packages/" + p + "/src/shared/" + f, import.meta.url), "utf8");
      assert.equal(a, b, "shared " + f + " differs in " + p);
    }
  }
  console.log("ok 9 shared core identical in all packages");
}

console.log("CORE TESTS PASSED");
