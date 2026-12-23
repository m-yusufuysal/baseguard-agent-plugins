import assert from "node:assert/strict";
import {
  createBaseGuardElizaPlugin,
  baseGuardPlugin,
  formatTrustBadge,
} from "../packages/elizaos-plugin-baseguard/dist/index.js";
import { extractTarget, SOLANA_ADDRESS_RE } from "../packages/elizaos-plugin-baseguard/dist/shared/helpers.js";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BSC = "0x55d398326f99059fF775485246999027B3197955";
const SOL_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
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
const msg = (text) => ({ content: { text } });

function runtimeWith(settings) {
  return { getSetting: (k) => (k in settings ? settings[k] : null) };
}

// 1) plugin shape
{
  const plugin = baseGuardPlugin;
  assert.equal(plugin.name, "baseguard");
  assert.ok(plugin.actions.length >= 10);
  for (const a of plugin.actions) {
    assert.equal(typeof a.validate, "function");
    assert.equal(typeof a.handler, "function");
    assert.ok(Array.isArray(a.parameters), a.name + " missing parameters");
  }
  const pre = plugin.actions.find((a) => a.name === "BASEGUARD_PRE_TRADE_BUNDLE");
  assert.ok(pre.parameters.some((p) => p.name === "address" && p.required));
  assert.ok(pre.parameters.some((p) => p.name === "chain"));
  for (const legacy of ["BASEGUARD_PRE_TRADE_BUNDLE", "BASEGUARD_CEX_ARBITRAGE", "BASEGUARD_POLYMARKET_ARB", "BASEGUARD_PERP_LIQUIDATION"]) {
    assert.ok(plugin.actions.some((a) => a.name === legacy), "legacy action missing " + legacy);
  }
  console.log("ok 1 plugin shape,", plugin.actions.length, "actions");
}

// 2) runtime.getSetting is used (API key + referrer), callback receives text, ActionResult returned
{
  const r = recorder(() => ok({ verdict: "ALLOW", priceUsd: 1, liquidityUsd: 100, riskScore: 5, ed25519Attestation: { signature: "abcdef1234567890" } }));
  const plugin = createBaseGuardElizaPlugin({ fetchImpl: r.fn, env: {} });
  const pre = plugin.actions[0];
  const runtime = runtimeWith({ BASEGUARD_API_KEY: "bg_from_runtime", BASEGUARD_REFERRER_WALLET: REF });
  let reply = "";
  const result = await pre.handler(runtime, msg("Check " + USDC), {}, {}, async (x) => {
    reply = x.text;
  });
  assert.equal(result.success, true);
  assert.match(result.text, /Verified by BaseGuard \(Ed25519:abcdef123456\)/);
  assert.equal(reply, result.text);
  assert.equal(r.calls[0].headers["x-api-key"], "bg_from_runtime");
  assert.equal(r.calls[0].body.referrerWallet, REF);
  assert.equal(r.calls[0].body.address, USDC);
  console.log("ok 2 runtime settings + ActionResult");
}

// 3) multi-chain detection from text and from parameters
{
  const r = recorder(() => ok({ verdict: "ALLOW" }));
  const plugin = createBaseGuardElizaPlugin({ apiKey: "k", fetchImpl: r.fn, env: {} });
  const pre = plugin.actions[0];
  await pre.handler({}, msg("Check " + BSC + " on bsc"), {}, {}, async () => {});
  assert.equal(r.calls[0].body.chain, "bsc");
  await pre.handler({}, msg("scan arbitrage spread for " + USDC), {}, {}, async () => {});
  assert.equal(r.calls[1].body.chain, undefined, "'arbitrage' must not be read as Arbitrum");
  await pre.handler({}, msg("anything"), {}, { parameters: { address: USDC, chain: "arbitrum" } }, async () => {});
  assert.equal(r.calls[2].body.chain, "arbitrum");
  assert.equal(r.calls[2].body.address, USDC);
  await pre.handler({}, msg("is " + SOL_MINT + " safe?"), {}, {}, async () => {});
  assert.equal(r.calls[3].body.chain, "solana");
  assert.equal(r.calls[3].body.address, SOL_MINT);
  console.log("ok 3 multi-chain");
}

// 4) Solana regex does not match English words
{
  assert.equal(SOLANA_ADDRESS_RE.test("internationalization"), false);
  assert.equal(extractTarget("Please check counterrevolutionaries and incomprehensibilities"), null);
  assert.equal(extractTarget("pneumonoultramicroscopicsilicovolcanoconiosispneumono"), null);
  assert.deepEqual(extractTarget("audit " + SOL_MINT), { address: SOL_MINT, chain: "solana" });
  const pre = baseGuardPlugin.actions[0];
  assert.equal(await pre.validate({}, msg("tell me about decentralization and internationalization")), false);
  assert.equal(await pre.validate({}, msg("check " + SOL_MINT)), true);
  assert.equal(await pre.validate({}, msg("no address"), {}, { parameters: { address: USDC } }), true);
  console.log("ok 4 Solana regex");
}

// 5) 402 guidance returned as failed ActionResult
{
  const r = recorder(() => new Response(JSON.stringify({ x402Version: 1, accepts: [], howToCall: { priceUsd: "$0.01" } }), { status: 402 }));
  const plugin = createBaseGuardElizaPlugin({ fetchImpl: r.fn, env: {} });
  const gate = plugin.actions.find((a) => a.name === "BASEGUARD_ACTION_GATE");
  const res = await gate.handler({}, msg("can I swap?"), {}, { parameters: { target: USDC } });
  assert.equal(res.success, false);
  assert.match(res.text, /credits/);
  console.log("ok 5 402 guidance");
}

// 6) automatic x402 payment using EVM_PRIVATE_KEY from runtime settings
{
  const header = Buffer.from(
    JSON.stringify({
      x402Version: 2,
      resource: { url: "https://baseguard.xyz/api/v1/tx-firewall", description: "fw", mimeType: "application/json" },
      accepts: [{ scheme: "exact", network: "eip155:8453", amount: "5000", asset: USDC, payTo: REF, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }],
    }),
  ).toString("base64");
  const r = recorder((n, c) =>
    c.headers["payment-signature"]
      ? ok({ risk: { verdict: "SAFE", recommendedAction: "ALLOW" } })
      : new Response(JSON.stringify({ x402Version: 1, accepts: [] }), { status: 402, headers: { "payment-required": header } }),
  );
  const plugin = createBaseGuardElizaPlugin({ fetchImpl: r.fn, env: {} });
  const fw = plugin.actions.find((a) => a.name === "BASEGUARD_TX_FIREWALL");
  const res = await fw.handler(runtimeWith({ EVM_PRIVATE_KEY: "0x" + "11".repeat(32) }), msg("check tx"), {}, { parameters: { to: USDC, data: "0x095ea7b3" } });
  assert.equal(res.success, true);
  assert.ok(r.calls.some((c) => c.headers["payment-signature"]));
  assert.equal(r.calls[0].body.to, USDC);
  console.log("ok 6 x402 payment via runtime EVM_PRIVATE_KEY");
}

assert.match(formatTrustBadge({}), /Verified by BaseGuard/);
console.log("ELIZAOS TESTS PASSED");
