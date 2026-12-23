import assert from "node:assert/strict";
import { GameFunction } from "@virtuals-protocol/game";
import {
  createBaseGuardGameFunctions,
  createBaseGuardGamePlugin,
  toGameFunctions,
} from "../packages/game-plugin-baseguard/dist/index.js";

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

// 1) 10 functions with GAME shape, accepted by the real GameFunction class
{
  const fns = createBaseGuardGameFunctions({ env: {} });
  assert.equal(fns.length, 10);
  for (const f of fns) {
    assert.equal(typeof f.name, "string");
    assert.equal(typeof f.description, "string");
    assert.ok(Array.isArray(f.args));
    assert.equal(typeof f.executable, "function");
  }
  const wrapped = await toGameFunctions(fns, GameFunction);
  assert.equal(wrapped.length, 10);
  assert.ok(wrapped[0] instanceof GameFunction);
  assert.equal(createBaseGuardGamePlugin({ env: {} }).functions.length, 10);
  console.log("ok 1 GAME function shape");
}

// 2) successful call with prepaid key, string args coerced
{
  const r = recorder(() => ok({ verdict: "ALLOW", riskScore: 2 }));
  const fns = createBaseGuardGameFunctions({ apiKey: "bg_game", referrerWallet: REF, fetchImpl: r.fn, env: {} });
  const pre = fns.find((f) => f.name === "baseguard_pre_trade_bundle");
  const res = await pre.executable({ address: USDC, chain: "Base", tradeSizeUsd: "250" });
  assert.equal(res.status, "DONE");
  assert.match(res.feedback, /ALLOW/);
  assert.equal(r.calls[0].body.tradeSizeUsd, 250);
  assert.equal(r.calls[0].body.chain, "base");
  assert.equal(r.calls[0].headers["x-api-key"], "bg_game");
  assert.equal(r.calls[0].body.referrerWallet, REF);
  console.log("ok 2 GAME prepaid call");
}

// 3) mocked 402 -> FAILED with guidance
{
  const r = recorder(() => new Response(JSON.stringify({ x402Version: 1, accepts: [], howToCall: { priceUsd: "$0.005" } }), { status: 402 }));
  const fns = createBaseGuardGameFunctions({ fetchImpl: r.fn, env: {} });
  const fw = fns.find((f) => f.name === "baseguard_tx_firewall");
  const res = await fw.executable({ to: USDC, data: "0x095ea7b3" });
  assert.equal(res.status, "FAILED");
  assert.match(res.feedback, /credits/);
  assert.ok(r.calls.every((c) => !c.headers["x-baseguard-free-trial"]));
  console.log("ok 3 GAME 402 guidance");
}

// 4) automatic x402 payment
{
  const header = Buffer.from(
    JSON.stringify({
      x402Version: 2,
      resource: { url: "https://baseguard.xyz/api/v1/whale-flow-signal", description: "w", mimeType: "application/json" },
      accepts: [{ scheme: "exact", network: "eip155:8453", amount: "3000", asset: USDC, payTo: REF, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }],
    }),
  ).toString("base64");
  const r = recorder((n, c) =>
    c.headers["payment-signature"]
      ? ok({ summary: "accumulation" })
      : new Response(JSON.stringify({ x402Version: 1, accepts: [] }), { status: 402, headers: { "payment-required": header } }),
  );
  const fns = createBaseGuardGameFunctions({ privateKey: "0x" + "11".repeat(32), fetchImpl: r.fn, env: {} });
  const whale = fns.find((f) => f.name === "baseguard_whale_flow_signal");
  const res = await whale.executable({ tokenAddress: USDC });
  assert.equal(res.status, "DONE");
  assert.ok(r.calls.some((c) => c.headers["payment-signature"]));
  console.log("ok 4 GAME x402 payment");
}

console.log("GAME TESTS PASSED");
