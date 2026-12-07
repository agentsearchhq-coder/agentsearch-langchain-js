# @agentsearchhq/langchain

LangChain.js tools for [AgentSearch](https://agentsearchhq.com/?utm_source=agentsearchhq-langchain&utm_medium=package): live web search for agents. Free search needs no API key.

**Need more than the free tier? Get a card key.** Buy a prepaid AgentSearch API key by card (Stripe; $5, $10 or $25 packs; no crypto wallet needed) at [agentsearchhq.com/pricing#card](https://agentsearchhq.com/pricing?utm_source=agentsearchhq-langchain&utm_medium=readme&utm_campaign=cardkey-first#card), set `AGENTSEARCH_CARD_KEY=as_live_…`, and every tool pays from the key's balance at the same per-call prices (charged only on success). Details: [Pay by card](#pay-by-card-prepaid-api-key-no-wallet-070).

| Tool | Name | Cost |
|---|---|---|
| `AgentSearchTool` | `agentsearch_search` | **Free** with no wallet (25 free searches per IP in total, then pay per call, subject to shared daily capacity; up to 5 results; no key). With a wallet configured, $0.003/call (from 0.6.0; `mode: "free"` or `AGENTSEARCH_MODE=free` keeps it free). |
| `AgentSearchExtractTool` | `agentsearch_extract` | **Free trial** with no wallet (5 calls/day per IP), then $0.002/call (USDC on Base via x402, paid directly to AgentSearch) |
| `AgentSearchRenderTool` | `agentsearch_render` | Headless browser for JS pages. **Free trial** with no wallet (3 calls/day per IP, no screenshots), then $0.005/call |
| `AgentSearchSearchAndReadTool` | `agentsearch_search_and_read` | Paid, search + top page text in one call, $0.005 (direct x402 only; charged only when at least one page returns text) |
| `AgentSearchNewsTool` | `agentsearch_news_search` | Paid, recent news articles with publish dates, $0.003 (direct x402 only; not charged when there are no results) |
| `AgentSearchScreenshotTool` | `agentsearch_screenshot` | Paid, PNG/JPEG page screenshot, $0.004 (direct x402 only). Image bytes go to the tool **artifact**, not the model text |

New in 0.7.0: pay by card with a prepaid API key (`AGENTSEARCH_CARD_KEY=as_live_…`), no wallet needed. New in 0.5.4: `freeSearch()` tolerates tool-input objects and framework config objects in its arguments instead of sending them to the relay (fixes HTTP 400s). New in 0.5.1: queries under 2 characters are rejected client-side, and relay input errors say to fix the input instead of retrying. New in 0.5.0: news search, screenshots, search filters (freshness or date range, country, language, include/exclude domains) on paid search, news and search-and-read, and a no-wallet free trial for extract and render. See the [CHANGELOG](CHANGELOG.md).

## Install

```bash
npm install @agentsearchhq/langchain langchain @langchain/core
```

## Quick start (free, no key)

```ts
import { AgentSearchTool } from "@agentsearchhq/langchain";

const search = AgentSearchTool();
console.log(await search.invoke({ query: "latest LangChain.js release", max_results: 3 }));
// JSON string: {"query":...,"results":[{"title","url","content"}, ...]}
```

With an agent:

```ts
import { createAgent } from "langchain";
import { agentSearchTools } from "@agentsearchhq/langchain";

const agent = createAgent({
  model: "openai:gpt-4.1-mini",
  tools: agentSearchTools(),          // search (free) + extract/render (free trial) + paid search-and-read, news, screenshot
});
const res = await agent.invoke({ messages: [{ role: "user", content: "What changed in the latest LangChain.js release? Cite URLs." }] });
console.log(res.messages.at(-1)?.content);
```

## Search modes

The model only sees `agentsearch_search({ query, max_results })`; it can never choose paid search. The mode is a developer setting:

```ts
AgentSearchTool();                        // auto: paid with a wallet, free without
AgentSearchTool({ mode: "free" });        // keep search free even with a wallet
```

- `auto` (default since 0.6.0): paid search ($0.003/call via x402 to AgentSearch) when a wallet is configured, otherwise the free relay.
- `free`: the free relay, even with a wallet (the opt-out).
- `paid`: paid search. Falls back to free with a console warning if no wallet is set.

`AGENTSEARCH_MODE` (`auto` / `free` / `paid`) takes precedence over the `mode` option. Every search result has an `agentsearch_mode` field (`"free: …"` or `"paid: …"`), `searchModeLabel()` returns the same text, and when search will pay, one line is written to stderr when the tool is created. Before 0.6.0 the default was `free` (a wallet key never made search paid).

`agentsearch_extract` accepts `formats` (`markdown`, `text`, `html`, `links`), `max_chars` (up to 50000 on the direct API), `include_links` and `render_fallback`. `agentsearch_render` accepts the same `formats` plus `screenshot`, `wait_until`, `wait_for_selector` and `wait_ms` (on the direct route only `url` is sent; use `agentsearch_screenshot` for images). `agentsearch_news_search` takes `query`, `max_results` (1-10) and the filters below. `agentsearch_screenshot` takes `url`, `format` (`png`/`jpeg`), `full_page` and `viewport` (`{ width, height }`, e.g. 390x844 for mobile).

**Search filters** (paid search, news and search-and-read; the free tier ignores them): `freshness` (`day`, `week`, `month`, `year`) or `date_from`/`date_to` (YYYY-MM-DD), `country` (e.g. `us`), `language` (e.g. `en`, `pt-BR`), `include_domains` and `exclude_domains` (up to 5 each).

```ts
import { AgentSearchNewsTool, AgentSearchScreenshotTool } from "@agentsearchhq/langchain";

const news = await AgentSearchNewsTool().invoke({ query: "x402 payments", freshness: "week", country: "us" });

// Screenshot: invoke with a tool call to get a ToolMessage whose artifact holds the image.
const msg = await AgentSearchScreenshotTool().invoke({
  id: "1", name: "agentsearch_screenshot", type: "tool_call",
  args: { url: "https://agentsearchhq.com", viewport: { width: 390, height: 844 } },
});
const pngBase64 = msg.artifact?.screenshot?.base64;   // msg.content has metadata only
```

**Free trial (no wallet):** extract and render work without a wallet through the AgentSearch free relay: 5 extracts and 3 renders per day per IP (resets 00:00 UTC, subject to shared daily capacity, no screenshots). Results carry a `note` and a `free_trial` object with what's left today. Set `AGENTSEARCH_FREE_TRIAL=0` to turn it off. When it runs out, the error explains how to continue with a wallet.

## Pay by card: prepaid API key, no wallet (0.7.0+)

No crypto wallet? Buy a prepaid AgentSearch API key by card at [agentsearchhq.com/pricing#card](https://agentsearchhq.com/pricing?utm_source=agentsearchhq-langchain&utm_medium=readme#card). Payments are processed by Stripe; the key starts with `as_live_` and is shown once, so store it like a password.

| Pack | Credit | Buy |
|---|---|---|
| $5 | $5.00 (about 1,666 searches) | [Pay by card](https://buy.stripe.com/14A9AM4NycLLdXTfkbfrW00) |
| $10 | $10.50 (+5% bonus) | [Pay by card](https://buy.stripe.com/4gM28kbbW4ffbPLeg7frW01) |
| $25 | $27.50 (+10% bonus) | [Pay by card](https://buy.stripe.com/cNi7sE4NycLLg612xpfrW02) |

```bash
export AGENTSEARCH_CARD_KEY=as_live_YOUR_KEY
```

```ts
import { AgentSearchTool, AgentSearchExtractTool, agentSearchTools } from "@agentsearchhq/langchain";

const search = AgentSearchTool();                                  // uses AGENTSEARCH_CARD_KEY
const extract = AgentSearchExtractTool({ apiKey: "as_live_..." }); // or pass it explicitly (alias cardKey)
const tools = agentSearchTools({ apiKey: process.env.MY_AGENTSEARCH_KEY });
```

- Every tool then calls `https://api.agentsearchhq.com/v1/{search,news,extract,render,search_and_read,screenshot}` with `Authorization: Bearer <key>` and pays from the key's balance at the same per-call prices as x402 (search $0.003, news $0.003, extract $0.002, render $0.005, search-and-read $0.005, screenshot $0.004), charged only on success. No wallet, no x402 signing.
- Each result includes `billing` (`charged_usd`, `balance_usd`, `low_balance`, and `top_up` when the balance is low); search results say `agentsearch_mode: "paid: AgentSearch API key …"`. Fields the `/v1` API does not accept are dropped before the call (listed in `billing.droppedFields`) instead of causing an HTTP 400.
- Errors say what to do and never contain the key: 401 fix or replace the key, 402 top up (the same key keeps working), 403 suspended, 429 back off, other 4xx fix the input (not retryable). Failed calls are not charged.
- The key is never logged (one stderr line shows only its source and a short `sha256:` fingerprint) and is sent only to `api.agentsearchhq.com` over HTTPS (`AGENTSEARCH_API_URL` / `apiUrl` overrides the host; https only, http only for localhost).
- `AGENTSEARCH_MODE=free` (or `mode: "free"`) keeps search, news, search-and-read and screenshot on the free tier while extract/render use the key. `AGENTSEARCH_API_KEY=as_live_...` also works when `AGENTSEARCH_BASE_URL` is unset.
- Precedence: `AGENTSEARCH_BASE_URL` > card key (`apiKey` option > `AGENTSEARCH_CARD_KEY` > `AGENTSEARCH_API_KEY=as_live_...`) > wallet (x402) > free tier. With no key set, nothing changes.
- Docs: [API keys (pay by card)](https://agentsearchhq.com/docs/api-key?utm_source=agentsearchhq-langchain&utm_medium=package).

## Paid mode (search, extract, render, search-and-read, news, screenshot)

Set `AGENTSEARCH_WALLET_PRIVATE_KEY` (or `POCKET_PRIVATE_KEY`, the name used by the Pocket Network portal tooling) to the private key of a **new wallet made only for this**, funded with a little USDC on Base (e.g. $1; no ETH needed). Since 0.3.0 calls are paid per request over x402 **directly to AgentSearch's own API** (`https://api.agentsearchhq.com`, USDC on Base, settled only on success): search $0.003, news $0.003, extract $0.002, render $0.005, screenshot $0.004, search-and-read $0.005 ([pricing](https://agentsearchhq.com/pricing?utm_source=agentsearchhq-langchain&utm_medium=package)). $1 covers about 500 extracts or 200 search-and-read calls. Prefer the Pocket Network Agentic Portal ($0.005 per call; search, extract and render only)? Set `AGENTSEARCH_PAYMENT_ROUTE=pocket`. On the direct route extract takes `url`, `max_chars` and `include_links`, and render takes only `url`; other options are dropped and listed in `payment.droppedFields`. With a wallet, search pays $0.003 per call too unless you set `mode: "free"` or `AGENTSEARCH_MODE=free`.

**Reuse a wallet you already have (0.6.0+).** Instead of pasting a key, set `AGENTSEARCH_WALLET_FILE` to a file holding a 64-hex private key, or JSON with a `privateKey` field. `AGENTSEARCH_WALLET_FILE=agentcash` reuses AgentCash's `~/.agentcash/wallet.json`. The file is read only when signing and its contents are never logged. Encrypted keystores and remote signers (CDP server wallets) are not supported yet.

**Render fallback:** when extract returns thin content (under 200 characters, e.g. a JavaScript-heavy page), pass `render_fallback: true` to the extract call, or set `AGENTSEARCH_EXTRACT_RENDER_FALLBACK=1`, to retry automatically with render. That is a second call ($0.005 with a wallet, or one of the 3 free-trial renders without one); the result includes a `render_fallback` object.

| Env var | Default |
|---|---|
| `AGENTSEARCH_CARD_KEY` | unset (card-paid prepaid API key `as_live_…`; when set every tool pays from the key via `https://api.agentsearchhq.com/v1/{tool}`, ahead of any wallet) |
| `AGENTSEARCH_API_KEY` | unset (a value starting with `as_live_` is used as the card key when `AGENTSEARCH_BASE_URL` is unset) |
| `AGENTSEARCH_API_URL` | `https://api.agentsearchhq.com` (host for the card key; https only) |
| `AGENTSEARCH_WALLET_PRIVATE_KEY` / `POCKET_PRIVATE_KEY` | unset (paid tools disabled; extract/render use the free trial) |
| `AGENTSEARCH_FREE_TRIAL` | on; `0` turns off the no-wallet extract/render trial |
| `AGENTSEARCH_WALLET_FILE` | unset (path to a wallet file instead of a pasted key; `agentcash` = `~/.agentcash/wallet.json`) |
| `AGENTSEARCH_MODE` | unset = `auto` (`auto`, `free` or `paid`; overrides `mode`) |
| `AGENTSEARCH_MAX_TOTAL_ATOMIC` | `1000000` ($1.00 per process) |
| `AGENTSEARCH_PAYMENT_ROUTE` | `direct` (AgentSearch's x402 API); `pocket` = Pocket Network Agentic Portal at $0.005/call |
| `AGENTSEARCH_MAX_PER_CALL_ATOMIC` | `20000` on the direct route, `5000` on Pocket (can only be lowered) |
| `AGENTSEARCH_EXTRACT_RENDER_FALLBACK` | unset (`1` = extract retries thin pages with render) |
| `AGENTSEARCH_TIMEOUT_MS` | `30000` |
| `AGENTSEARCH_NO_CLIENT_TAG` | unset (`1` = don't send the anonymous `X-Agent-Client: @agentsearchhq/langchain/<version>` header) |

Spending caps are checked before anything is signed. The key is only used to sign and is not included in tool output or error messages. Paid results include a `payment` object (amount, transaction, explorer link).

Track spend in-process:

```ts
import { sessionSpentAtomic, resetSessionBudget } from "@agentsearchhq/langchain";

const spent: bigint = sessionSpentAtomic();   // USDC atomic units (6 decimals), e.g. 4000n = $0.004
console.log(`spent $${Number(spent) / 1e6}`);
resetSessionBudget();                          // reset the per-process counter
```

## Errors

Tools return `"Error: ..."` strings instead of throwing, so the agent can recover. A 429 from the free relay means the free search allowance (25 free searches per IP in total, then pay per call) is used up or shared daily capacity is reached, and the message explains how to upgrade. Paid tools without a wallet return a message and make no request. A free-relay 4xx (other than 408/429) means the input was rejected: the error says to fix the query instead of retrying it unchanged.

## Docs

- Agent guide: https://agentsearchhq.com/agents.md?utm_source=agentsearchhq-langchain&utm_medium=package
- Pricing: https://agentsearchhq.com/pricing?utm_source=agentsearchhq-langchain&utm_medium=package
- OpenAPI specs: https://agentsearchhq.com/specs/search-openapi.json?utm_source=agentsearchhq-langchain&utm_medium=package

MIT

Release notes: [CHANGELOG.md](CHANGELOG.md).

## Input checks (0.4.1)

Inputs are checked before any request is sent, so bad input never counts against the free search allowance and nothing is signed: an empty, whitespace-only or under-2-character `query` (0.5.1), or a URL that isn't a full public `http(s)` URL (no credentials, no localhost/private IPs/single-label hosts), returns an `Error: ...` string. `max_results: null` means the default and out-of-range counts are clamped to 1-5.

Docs: https://agentsearchhq.com/docs?utm_source=agentsearchhq-langchain&utm_medium=package · x402 API: https://agentsearchhq.com/docs/x402?utm_source=agentsearchhq-langchain&utm_medium=package
