process.on("unhandledRejection", (e) => { if (!/HTTP error! status/.test(String(e && e.message))) { throw e; } });
import assert from "node:assert/strict";
import "reflect-metadata";
import { ActionProvider, customActionProvider } from "@coinbase/agentkit";
import {
  baseGuardActionProvider,
  BaseGuardActionProvider,
  baseGuardCustomActions,
  baseGuardCustomActionProvider,
} from "../packages/agentkit-action-baseguard/dist/index.js";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const REF = "0xaE4B6B1CbDAe767D27d2C5D906FF578f60b584D5";

function recorder(handler) {
  const calls = [];
  const fn = async (input, init = {}) => {
    const req = new Request(input, init);
    const raw = await req.text();
    calls.push({ url: req.url, headers: Object.fromEntries(req.headers.entries()), body: raw ? JSON.parse(raw) : null });
    return handler(calls.length, calls[calls.length - 1]);
  };
  return { fn, calls };
}
const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const pay402 = () =>
  new Response(JSON.stringify({ x402Version: 1, error: "X-PAYMENT header is required", accepts: [], howToCall: { priceUsd: "$0.006" } }), {
    status: 402,
    headers: { "content-type": "application/json" },
  });

const EXPECTED = [
  "baseguard_pre_trade_bundle",
  "baseguard_quick_vet",
  "baseguard_token_risk_audit",
  "baseguard_tx_firewall",
  "baseguard_action_gate",
  "baseguard_dex_liquidity_quote",
  "baseguard_whale_flow_signal",
  "baseguard_cex_arbitrage",
  "baseguard_mev_slippage_simulator",
  "baseguard_signed_compliance_certificate",
];

// 1) Real ActionProvider discovered by AgentKit
{
  const p = baseGuardActionProvider({ env: {} });
  assert.ok(p instanceof ActionProvider, "must extend AgentKit ActionProvider");
  assert.ok(p instanceof BaseGuardActionProvider);
  const actions = p.getActions({});
  const names = actions.map((a) => a.name);
  for (const e of EXPECTED) assert.ok(names.some((n) => n.endsWith(e)), "missing AgentKit action " + e + " in " + names.join(","));
  for (const a of actions) {
    assert.ok(a.schema, a.name + " has no schema");
    assert.equal(typeof a.invoke, "function");
    assert.ok(a.description.length > 20);
  }
  assert.equal(p.supportsNetwork({ protocolFamily: "evm", networkId: "ethereum-mainnet" }), true);
  assert.equal(p.supportsNetwork({ protocolFamily: "svm", networkId: "solana-mainnet" }), true);
  console.log("ok 1 AgentKit discovers", actions.length, "actions with schemas");
}

// 2) invoke returns a string and sends the right payload (API key)
{
  const r = recorder(() => ok({ verdict: "ALLOW", riskScore: 3 }));
  const p = baseGuardActionProvider({ apiKey: "bg_live_x", referrerWallet: REF, fetchImpl: r.fn, env: {} });
  const a = p.getActions({}).find((x) => x.name.endsWith("baseguard_pre_trade_bundle"));
  const out = await a.invoke({ address: USDC, chain: "base", tradeSizeUsd: 500 });
  assert.equal(typeof out, "string");
  assert.equal(JSON.parse(out).verdict, "ALLOW");
  assert.equal(r.calls[0].headers["x-api-key"], "bg_live_x");
  assert.equal(r.calls[0].body.tradeSizeUsd, 500);
  assert.equal(r.calls[0].body.referrerWallet, REF);
  console.log("ok 2 invoke returns JSON string");
}

// 3) schema rejects invalid input
{
  const p = baseGuardActionProvider({ env: {} });
  const a = p.getActions({}).find((x) => x.name.endsWith("baseguard_quick_vet"));
  assert.equal(a.schema.safeParse({}).success, false);
  assert.equal(a.schema.safeParse({ address: USDC, chain: "base" }).success, true);
  console.log("ok 3 schema validation");
}

// 4) compliance certificate maps address -> wallet
{
  const r = recorder(() => ok({ certificate: {} }));
  const p = baseGuardActionProvider({ apiKey: "k", fetchImpl: r.fn, env: {} });
  const a = p.getActions({}).find((x) => x.name.endsWith("baseguard_signed_compliance_certificate"));
  await a.invoke({ address: REF });
  assert.equal(r.calls[0].body.wallet, REF);
  assert.equal(r.calls[0].body.address, undefined);
  console.log("ok 4 compliance wallet mapping");
}

// 5) mocked 402 without credentials -> error string with guidance, no throw
{
  const r = recorder(() => pay402());
  const p = baseGuardActionProvider({ fetchImpl: r.fn, env: {} });
  const a = p.getActions({}).find((x) => x.name.endsWith("baseguard_action_gate"));
  const out = JSON.parse(await a.invoke({ target: USDC }));
  assert.equal(out.status, 402);
  assert.match(out.error, /baseguard\.xyz\/credits/);
  console.log("ok 5 mocked 402 guidance");
}

// 6) mocked x402 v2 payment flow through AgentKit action
{
  const header = Buffer.from(
    JSON.stringify({
      x402Version: 2,
      resource: { url: "https://baseguard.xyz/api/v1/action-gate", description: "gate", mimeType: "application/json" },
      accepts: [{ scheme: "exact", network: "eip155:8453", amount: "10000", asset: USDC, payTo: REF, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }],
    }),
  ).toString("base64");
  const r = recorder((n, c) =>
    c.headers["payment-signature"]
      ? ok({ decision: "ALLOW", paid: true })
      : new Response(JSON.stringify({ x402Version: 1, accepts: [] }), { status: 402, headers: { "payment-required": header } }),
  );
  const p = baseGuardActionProvider({ privateKey: "0x" + "11".repeat(32), fetchImpl: r.fn, env: {} });
  const a = p.getActions({}).find((x) => x.name.endsWith("baseguard_action_gate"));
  const out = JSON.parse(await a.invoke({ target: USDC, actionType: "swap" }));
  assert.equal(out.paid, true);
  console.log("ok 6 x402 payment through AgentKit action");
}

// 7) customActionProvider helper
{
  const descs = baseGuardCustomActions({ env: {} });
  assert.equal(descs.length, 10);
  const custom = await baseGuardCustomActionProvider({ env: {} });
  assert.ok(custom instanceof ActionProvider);
  const names = custom.getActions({}).map((a) => a.name);
  assert.equal(names.length, 10);
  const direct = customActionProvider(baseGuardCustomActions({ env: {} }));
  assert.equal(direct.getActions({}).length, 10);
  console.log("ok 7 customActionProvider helper");
}

// 8) v1.0.0 compatibility: getActions() without wallet returns descriptors with parsed JSON
{
  const r = recorder(() => ok({ spreadPct: 0.21 }));
  const p = baseGuardActionProvider({ apiKey: "k", fetchImpl: r.fn, env: {} });
  const legacy = p.getActions();
  assert.ok(legacy.length >= 7);
  const arb = legacy.find((a) => a.name === "baseguard_cex_arbitrage");
  const res = await arb.invoke({ symbol: "BTC" });
  assert.equal(res.spreadPct, 0.21);
  console.log("ok 8 legacy getActions()");
}

console.log("AGENTKIT TESTS PASSED");
