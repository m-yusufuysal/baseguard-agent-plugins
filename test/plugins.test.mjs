import assert from "node:assert/strict";
import { createBaseGuardElizaPlugin, formatTrustBadge } from "../packages/elizaos-plugin-baseguard/src/index.js";
import { baseGuardActionProvider } from "../packages/agentkit-action-baseguard/src/index.js";
import { BaseGuard } from "../packages/n8n-nodes-baseguard/nodes/BaseGuard.node.js";

const REF_WALLET = "0xaE4B6B1CbDAe767D27d2C5D906FF578f60b584D5";
const captured = [];

async function mockFetch(url, opts) {
  const body = JSON.parse(opts.body || "{}");
  captured.push({ url, headers: opts.headers, body });
  return {
    ok: true,
    status: 200,
    json: async () => ({
      verdict: "ALLOW",
      priceUsd: 1.0,
      liquidityUsd: 9500000,
      riskScore: 12,
      symbol: body.symbol || "BTC",
      spreadPct: 0.21,
      spreadUsd: 98.5,
      bestBuyVenue: "coinbase",
      bestBuyPriceUsd: 46600,
      bestSellVenue: "okx",
      bestSellPriceUsd: 46698.5,
      ed25519Attestation: { signature: "abcdef1234567890" },
    }),
  };
}

async function run() {
  // 1) ElizaOS Plugin test
  const eliza = createBaseGuardElizaPlugin({
    apiKey: "bg_live_test",
    referrerWallet: REF_WALLET,
    fetchImpl: mockFetch,
  });
  assert.equal(eliza.actions.length, 4);
  const preTrade = eliza.actions[0];
  const valid = await preTrade.validate({}, { content: { text: "Check 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" } });
  assert.equal(valid, true);
  let replyText = "";
  await preTrade.handler({}, { content: { text: "Check 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" } }, {}, {}, async (r) => {
    replyText = r.text;
  });
  assert.match(replyText, /Verified by BaseGuard \(Ed25519:abcdef123456\)/);
  assert.equal(captured[0].body.referrerWallet, REF_WALLET);
  assert.equal(captured[0].headers["X-API-Key"], "bg_live_test");

  await preTrade.handler({}, { content: { text: "Check 0x55d398326f99059fF775485246999027B3197955 on bsc" } }, {}, {}, async () => {});
  assert.equal(captured[1].body.chain, "bsc");

  // 2) Coinbase AgentKit ActionProvider test
  const agentkit = baseGuardActionProvider({
    apiKey: "bg_live_test",
    referrerWallet: REF_WALLET,
    fetchImpl: mockFetch,
  });
  assert.equal(agentkit.supportsNetwork({ networkId: "base-mainnet" }), true);
  assert.equal(agentkit.supportsNetwork({ networkId: "ethereum-mainnet" }), true);
  assert.equal(agentkit.supportsNetwork({ networkId: "eip155:56" }), true);
  assert.equal(agentkit.supportsNetwork({ networkId: "arbitrum-one" }), true);
  const actions = agentkit.getActions();
  assert.equal(actions.length, 7);
  const arbRes = await actions[1].invoke({ symbol: "BTC" });
  assert.equal(arbRes.spreadPct, 0.21);
  assert.equal(captured[2].body.referrerWallet, REF_WALLET);

  // 3) n8n Community Node test
  const node = new BaseGuard();
  assert.equal(node.description.properties[0].options.length, 13);
  node.getInputData = () => [{ json: {} }];
  node.getCredentials = async () => ({ authMode: "prepaid", apiKey: "bg_live_n8n", referrerWallet: REF_WALLET });
  node.getNodeParameter = (name) => (name === "operation" ? "cex-arb-scanner" : '{"symbol":"ETH"}');
  const n8nOut = await node.execute(mockFetch);
  assert.equal(n8nOut[0][0].json.symbol, "ETH");
  assert.equal(captured[3].body.referrerWallet, REF_WALLET);
  assert.equal(captured[3].headers["X-API-Key"], "bg_live_n8n");

  console.log("ALL 3 FRAMEWORK PLUGIN PACKAGES PASSED (ElizaOS + Coinbase AgentKit + n8n)!");
  console.log("Trust Badge Sample:", formatTrustBadge({ ed25519Attestation: { signature: "abcdef1234567890" } }));
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
