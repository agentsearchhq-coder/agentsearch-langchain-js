// Card-paid API key (as_live_...) tests. Mocked fetch only: no network, no real key, nothing charged.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as lib from "../dist/index.js";
import { AgentSearchTool, AgentSearchExtractTool, AgentSearchRenderTool, AgentSearchSearchAndReadTool, AgentSearchNewsTool, AgentSearchScreenshotTool, agentSearchTools } from "../dist/index.js";

const KEY = "as_live_TESTKEY0123456789abcdef";
const ENV = ["AGENTSEARCH_CARD_KEY", "AGENTSEARCH_API_KEY", "AGENTSEARCH_BASE_URL", "AGENTSEARCH_API_URL", "AGENTSEARCH_MODE", "AGENTSEARCH_WALLET_PRIVATE_KEY", "POCKET_PRIVATE_KEY", "AGENTSEARCH_WALLET_FILE", "AGENTSEARCH_FREE_TRIAL", "AGENTSEARCH_PAYMENT_ROUTE", "AGENTSEARCH_NO_CLIENT_TAG"];
beforeEach(() => { for (const k of ENV) delete process.env[k]; });

/** Records every call; answers by URL with (status, body, headers). */
function mock(handler = () => [200, { results: [{ title: "T", url: "https://a" }], provider: "serper" }, { "x-agentsearch-charged-usd": "0.003", "x-agentsearch-balance-usd": "4.997" }]) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    const [status, body, headers = {}] = handler(String(url), JSON.parse(init.body));
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  };
  f.calls = calls;
  return f;
}
const noNet = async () => { throw new Error("no network expected"); };
const parse = (s) => JSON.parse(s);

test("env key: search -> POST api.agentsearchhq.com/v1/search with Bearer, billing from headers, provider stripped", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  const f = mock();
  const r = parse(await AgentSearchTool({ fetch: f }).invoke({ query: "hello world", max_results: 2, freshness: "week" }));
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, "https://api.agentsearchhq.com/v1/search");
  assert.equal(f.calls[0].headers.authorization, `Bearer ${KEY}`);
  assert.match(f.calls[0].headers["X-Agent-Client"], /^@agentsearchhq\/(langchain|ai-sdk)\/\d+\.\d+\.\d+$/);
  assert.deepEqual(f.calls[0].body, { query: "hello world", max_results: 2, freshness: "week" });
  assert.equal(r.provider, undefined);
  assert.equal(r.results[0].title, "T");
  assert.equal(r.billing.route, "agentsearch-api-key");
  assert.equal(r.billing.endpoint, "/v1/search");
  assert.equal(r.billing.price_usd, "$0.003");
  assert.equal(r.billing.charged_usd, "0.003");
  assert.equal(r.billing.balance_usd, "4.997");
  assert.equal(r.billing.low_balance, false);
  assert.match(r.agentsearch_mode, /^paid: AgentSearch API key, \$0\.003/);
  assert.match(r.note, /prepaid API key/);
  assert.ok(!JSON.stringify(r).includes(KEY));
});

test("low balance header adds top_up link", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  const f = mock(() => [200, { results: [] }, { "x-agentsearch-low-balance": "true" }]);
  const r = parse(await AgentSearchTool({ fetch: f }).invoke({ query: "abc" }));
  assert.equal(r.billing.low_balance, true);
  assert.equal(r.billing.top_up, "https://agentsearchhq.com/pricing#card");
});

test("apiKey option and cardKey alias work without env; option beats env", async () => {
  const f = mock();
  await AgentSearchTool({ fetch: f, apiKey: KEY }).invoke({ query: "abc" });
  assert.equal(f.calls[0].headers.authorization, `Bearer ${KEY}`);
  await AgentSearchNewsTool({ fetch: f, cardKey: KEY + "X" }).invoke({ query: "abc" });
  assert.equal(f.calls[1].url, "https://api.agentsearchhq.com/v1/news");
  assert.equal(f.calls[1].headers.authorization, `Bearer ${KEY}X`);
  process.env.AGENTSEARCH_CARD_KEY = "as_live_ENVKEY_zzzzzzzz";
  await AgentSearchTool({ fetch: f, apiKey: KEY }).invoke({ query: "abc" });
  assert.equal(f.calls[2].headers.authorization, `Bearer ${KEY}`);
});

test("AGENTSEARCH_API_KEY=as_live_... is a card key; other values are not", async () => {
  process.env.AGENTSEARCH_API_KEY = KEY;
  const f = mock();
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  assert.equal(f.calls[0].url, "https://api.agentsearchhq.com/v1/search");
  process.env.AGENTSEARCH_API_KEY = "selfhosted-token";
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  assert.equal(f.calls[1].url, "https://relay.agentsearchhq.com/v1/search");
  assert.equal(f.calls[1].headers.authorization, undefined);
  assert.equal(lib.hasCardKey(), false);
});

test("AGENTSEARCH_BASE_URL set: card key is not used (base URL > card key)", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  process.env.AGENTSEARCH_BASE_URL = "https://self.example.com";
  assert.equal(lib.hasCardKey(), false);
  const f = mock();
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  assert.equal(f.calls[0].url, "https://relay.agentsearchhq.com/v1/search");
});

test("card key beats a wallet: no x402, /v1 not /x402/v1", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  process.env.AGENTSEARCH_WALLET_PRIVATE_KEY = "0x" + "11".repeat(32);
  const f = mock();
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  await AgentSearchExtractTool({ fetch: f }).invoke({ url: "https://example.com" });
  assert.deepEqual(f.calls.map((c) => c.url), ["https://api.agentsearchhq.com/v1/search", "https://api.agentsearchhq.com/v1/extract"]);
});

test("all six tools route to /v1/{tool} with the key", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  const f = mock(() => [200, { ok: true, markdown: "x".repeat(500) }]);
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  await AgentSearchExtractTool({ fetch: f }).invoke({ url: "https://example.com", max_chars: 90000 });
  await AgentSearchRenderTool({ fetch: f }).invoke({ url: "https://example.com" });
  await AgentSearchSearchAndReadTool({ fetch: f }).invoke({ query: "abc", num_results: 2 });
  await AgentSearchNewsTool({ fetch: f }).invoke({ query: "abc" });
  await AgentSearchScreenshotTool({ fetch: f }).invoke({ url: "https://example.com", full_page: true });
  assert.deepEqual(f.calls.map((c) => c.url.replace("https://api.agentsearchhq.com", "")), ["/v1/search", "/v1/extract", "/v1/render", "/v1/search_and_read", "/v1/news", "/v1/screenshot"]);
  assert.equal(f.calls[1].body.max_chars, 50000);
  for (const c of f.calls) assert.equal(c.headers.authorization, `Bearer ${KEY}`);
});

test("unknown fields are dropped before /v1 (the API 400s on them) and reported", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  const f = mock(() => [200, { url: "https://example.com", markdown: "hi" }]);
  const r = parse(await AgentSearchRenderTool({ fetch: f }).invoke({ url: "https://example.com", wait_ms: 100, screenshot: true }));
  assert.deepEqual(f.calls[0].body, { url: "https://example.com" });
  assert.deepEqual(r.billing.droppedFields.sort(), ["screenshot", "wait_ms"]);
  const body = lib.cardKeyBody("search", { query: "q", max_results: 3, include_domains: [], foo: 1, bar: null });
  assert.deepEqual(body, { body: { query: "q", max_results: 3 }, dropped: ["foo"] });
});

test("agentSearchTools passes apiKey to every tool", async () => {
  const f = mock(() => [200, { ok: true, markdown: "x".repeat(500) }]);
  const tools = agentSearchTools({ fetch: f, apiKey: KEY });
  await tools[0].invoke({ query: "abc" });
  await tools[1].invoke({ url: "https://example.com" });
  await tools[2].invoke({ url: "https://example.com" });
  await tools[3].invoke({ query: "abc" });
  await tools[4].invoke({ query: "abc" });
  await tools[5].invoke({ url: "https://example.com" });
  assert.equal(f.calls.length, 6);
  for (const c of f.calls) { assert.match(c.url, /^https:\/\/api\.agentsearchhq\.com\/v1\//); assert.equal(c.headers.authorization, `Bearer ${KEY}`); }
});

test("AGENTSEARCH_MODE=free keeps search/news/search_and_read/screenshot free; extract/render still use the key", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  process.env.AGENTSEARCH_MODE = "free";
  const f = mock(() => [200, { ok: true, markdown: "x".repeat(500) }]);
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  await AgentSearchNewsTool({ fetch: f }).invoke({ query: "abc" });
  await AgentSearchSearchAndReadTool({ fetch: f }).invoke({ query: "abc" });
  await AgentSearchScreenshotTool({ fetch: f }).invoke({ url: "https://example.com" });
  await AgentSearchExtractTool({ fetch: f }).invoke({ url: "https://example.com" });
  await AgentSearchRenderTool({ fetch: f }).invoke({ url: "https://example.com" });
  assert.deepEqual(f.calls.map((c) => c.url), [
    "https://relay.agentsearchhq.com/v1/search", "https://relay.agentsearchhq.com/v1/news", "https://relay.agentsearchhq.com/v1/search_and_read",
    "https://relay.agentsearchhq.com/v1/screenshot", "https://api.agentsearchhq.com/v1/extract", "https://api.agentsearchhq.com/v1/render",
  ]);
  for (const c of f.calls.slice(0, 4)) assert.equal(c.headers.authorization, undefined);
  delete process.env.AGENTSEARCH_MODE;
  const g = mock();
  await AgentSearchNewsTool({ fetch: g, mode: "free" }).invoke({ query: "abc" });
  assert.equal(g.calls[0].url, "https://relay.agentsearchhq.com/v1/news");
  const r = parse(await AgentSearchTool({ fetch: g, mode: "free" }).invoke({ query: "abc" }));
  assert.equal(g.calls[1].url, "https://relay.agentsearchhq.com/v1/search");
  assert.match(r.agentsearch_mode, /^free: .*an API key is configured/);
});

test("free relay limit with a key in free mode explains how to pay from the key", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  process.env.AGENTSEARCH_MODE = "free";
  for (const status of [429, 402]) {
    const m = await AgentSearchTool({ fetch: mock(() => [status, {}]) }).invoke({ query: "abc" });
    assert.match(m, /Free search limit reached.*API key is configured.*AGENTSEARCH_MODE=free/);
    const n = await AgentSearchNewsTool({ fetch: mock(() => [status, {}]) }).invoke({ query: "abc" });
    assert.match(n, /Free news limit reached.*API key is configured/);
  }
});

test("no key: free-limit, trial-limit and paid-only messages point to the card key first", async () => {
  const m = await AgentSearchTool({ fetch: mock(() => [429, {}]) }).invoke({ query: "abc" });
  assert.match(m, /Free search limit reached/);
  assert.ok(m.indexOf("AGENTSEARCH_CARD_KEY") < m.indexOf("AGENTSEARCH_WALLET_PRIVATE_KEY"));
  assert.match(m, /pricing\?utm_source=agentsearchhq-(langchain|ai-sdk)&utm_medium=limit-message&utm_campaign=cardkey-first#card/);
  const m402 = await AgentSearchTool({ fetch: mock(() => [402, {}]) }).invoke({ query: "abc" });
  assert.match(m402, /Free search limit reached/);
  const n = await AgentSearchNewsTool({ fetch: mock(() => [429, {}]) }).invoke({ query: "abc" });
  assert.ok(n.indexOf("AGENTSEARCH_CARD_KEY") < n.indexOf("AGENTSEARCH_WALLET_PRIVATE_KEY"));
  const t = await AgentSearchExtractTool({ fetch: mock(() => [429, { error: { message: "cap" } }]) }).invoke({ url: "https://example.com" });
  assert.ok(t.indexOf("AGENTSEARCH_CARD_KEY") < t.indexOf("AGENTSEARCH_WALLET_PRIVATE_KEY"));
  process.env.AGENTSEARCH_FREE_TRIAL = "0";
  const p = await AgentSearchRenderTool({ fetch: noNet }).invoke({ url: "https://example.com" });
  assert.match(p, /No wallet or API key is configured.*AGENTSEARCH_CARD_KEY/);
});

test("HTTP errors are clear, key-free, and say whether to retry", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  const cases = [
    [401, { error: { code: "invalid_key", message: `bad key ${KEY}` } }, /rejected the API key \(HTTP 401 invalid_key: bad key \[key\]\).*Do not retry/],
    [402, { error: "insufficient_balance", top_up: [{ buy_url: "https://buy.stripe.com/x" }, { buy_url: "http://evil" }] }, /out of credit.*Top up: https:\/\/buy\.stripe\.com\/x \(/],
    [402, { error: "expired" }, /Top up at https:\/\/agentsearchhq\.com\/pricing#card/],
    [403, { error: "suspended" }, /suspended this API key/],
    [429, { error: "daily_cap" }, /rate limit for this API key.*daily_cap/],
    [400, { error: { code: "invalid_request", message: "unknown field" } }, /rejected the search request \(HTTP 400 invalid_request: unknown field\).*retryable: false/],
    [502, "<html>bad gateway</html>", /search failed \(HTTP 502\)\. Failed calls are not charged/],
  ];
  for (const [status, body, re] of cases) {
    const m = await AgentSearchTool({ fetch: mock(() => [status, body]) }).invoke({ query: "abc" });
    assert.match(m, /^Error: /);
    assert.match(m, re);
    assert.ok(!m.includes(KEY), `key leaked for ${status}`);
  }
  const net = await AgentSearchTool({ fetch: async () => { throw new Error(`boom ${KEY}`); } }).invoke({ query: "abc" });
  assert.match(net, /failed before a reply \(boom \[key\]\)/);
  assert.equal(lib.cardKeyErrorText("news", 401, {}, KEY).includes(KEY), false);
});

test("malformed keys error before any request (value not shown)", async () => {
  process.env.AGENTSEARCH_CARD_KEY = "not-a-key-secret";
  const m = await AgentSearchTool({ fetch: noNet }).invoke({ query: "abc" });
  assert.match(m, /AGENTSEARCH_CARD_KEY is set but does not look like an AgentSearch API key.*Nothing was sent/);
  assert.ok(!m.includes("not-a-key-secret"));
  delete process.env.AGENTSEARCH_CARD_KEY;
  process.env.AGENTSEARCH_API_KEY = "as_live_!";
  assert.match(await AgentSearchExtractTool({ fetch: noNet }).invoke({ url: "https://example.com" }), /AGENTSEARCH_API_KEY starts with as_live_ but is not a valid/);
  delete process.env.AGENTSEARCH_API_KEY;
  assert.match(await AgentSearchTool({ fetch: noNet, apiKey: "oops" }).invoke({ query: "abc" }), /apiKey does not look like/);
});

test("AGENTSEARCH_API_URL / apiUrl: https or localhost only", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  process.env.AGENTSEARCH_API_URL = "http://api.example.com";
  assert.match(await AgentSearchTool({ fetch: noNet }).invoke({ query: "abc" }), /must be https.*Nothing was sent/);
  const f = mock();
  await AgentSearchTool({ fetch: f, apiUrl: "http://localhost:8787/" }).invoke({ query: "abc" });
  assert.equal(f.calls[0].url, "http://localhost:8787/v1/search");
  process.env.AGENTSEARCH_API_URL = "https://staging.example.com";
  await AgentSearchTool({ fetch: f }).invoke({ query: "abc" });
  assert.equal(f.calls[1].url, "https://staging.example.com/v1/search");
});

test("extract render_fallback with a key renders thin pages and keeps extract billing", async () => {
  process.env.AGENTSEARCH_CARD_KEY = KEY;
  const f = mock((url) => url.endsWith("/v1/extract") ? [200, { markdown: "thin" }, { "x-agentsearch-charged-usd": "0.002" }] : [200, { markdown: "y".repeat(400) }, { "x-agentsearch-charged-usd": "0.005" }]);
  const r = parse(await AgentSearchExtractTool({ fetch: f }).invoke({ url: "https://example.com", render_fallback: true }));
  assert.deepEqual(f.calls.map((c) => c.url), ["https://api.agentsearchhq.com/v1/extract", "https://api.agentsearchhq.com/v1/render"]);
  assert.equal(r.render_fallback.used, true);
  assert.equal(r.render_fallback.extract_billing.charged_usd, "0.002");
  assert.equal(r.billing.charged_usd, "0.005");
});

test("logs only a fingerprint, never the key", async () => {
  process.env.AGENTSEARCH_CARD_KEY = "as_live_FINGERPRINT_test_1234";
  const lines = [];
  const orig = console.error;
  console.error = (...a) => lines.push(a.join(" "));
  try {
    await AgentSearchTool({ fetch: mock() }).invoke({ query: "abc" });
  } finally { console.error = orig; }
  const joined = lines.join("\n");
  assert.ok(!joined.includes("as_live_FINGERPRINT_test_1234"));
  assert.match(joined, /card-paid API key from AGENTSEARCH_CARD_KEY \(sha256:[0-9a-f]{8}\)/);
  assert.equal(lib.cardKeyFingerprint("x"), "sha256:2d711642");
});

test("descriptions and exports mention the card key; constants match MCP 1.9.x", async () => {
  const tools = agentSearchTools();
  for (const t of tools) assert.match(t.description, /AGENTSEARCH_CARD_KEY=as_live_.*pricing#card.*api\.agentsearchhq\.com\/v1\//);
  assert.equal(lib.CARD_KEY_ENV_VAR, "AGENTSEARCH_CARD_KEY");
  assert.equal(lib.LEGACY_API_KEY_ENV_VAR, "AGENTSEARCH_API_KEY");
  assert.equal(lib.CARD_KEY_URL_ENV_VAR, "AGENTSEARCH_API_URL");
  assert.equal(lib.CARD_KEY_PREFIX, "as_live_");
  assert.equal(lib.DEFAULT_API_URL, "https://api.agentsearchhq.com");
  assert.equal(lib.BUY_KEY_URL, "https://agentsearchhq.com/pricing#card");
  assert.equal(lib.API_KEY_DOCS_URL, "https://agentsearchhq.com/docs/api-key");
});

test("PACKAGE_VERSION matches package.json", async () => {
  const fs = await import("node:fs");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const util = await import(new URL("../dist/util.js", import.meta.url).href);
  assert.equal(util.PACKAGE_VERSION, pkg.version);
  const cl = fs.readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  assert.match(cl, new RegExp(`## ${pkg.version.replace(/\./g, "\\.")} `));
});
