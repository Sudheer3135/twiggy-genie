# Twiggy Genie

Tell Genie what you can eat, how much you want to spend and when you need it. See why the meal fits before you say yes.

Orders and deliveries are simulations. No payment is ever taken.

**Live:** https://twiggy-genie.amplify.app

## Status

| Feature | State |
|---|---|
| Dataset import, evaluator token, accounts, profile | Live |
| All eight MCP tools, and the same operations over REST | Live |
| Cart quantity set, remove and one-step swap | Live |
| Simulated order tracking and cancellation | Live |
| Gemini chat with streaming, multi-turn edits, bill approval and live cart | Live |
| Dish cards with reasons, tool steps, live order tracking, order again, phone and desktop design | Live |
| Hinglish chat, ideas by time of day, voice typing and replies read aloud | Live. Voice needs a browser with speech support, and is tested only with a pretend microphone |
| 40-case evaluation | 40 of 40 on the first try on the live site, see below |

## Try the MCP server

```bash
URL=https://twiggy-genie.amplify.app
curl -s -X POST $URL/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Use the token in any MCP client: transport **Streamable HTTP**, URL `$URL/mcp`, header `Authorization: Bearer <token>`.
Tokens last 72 hours. For MCP Inspector, run `npx @modelcontextprotocol/inspector` and enter the same values.

A complete scripted check, with no website and no AI key: `npm run smoke -- $URL`

## Talk to Genie

On the website, or from a terminal (one argument per message):

```bash
npm run chat -- --url=$URL --profile='{"allergens":["peanut"]}' "order something spicy under 300" "make it two" "yes"
```

`POST /api/chat` takes `{"message", "conversation_id"?, "approval"?}` with a bearer token or the login cookie, and streams
server-sent events: `start`, `tool`, `text`, `cart`, `suggestions`, `bill`, `second_confirmation`, `order`, `error`, `done`.
To approve a bill, send a clear yes as the next message with `approval: {"confirmation_id"}` from the `bill` event.

**Model:** `gemini-3.1-flash-lite`, with `gemini-3.5-flash-lite` as backup, through Google's official SDK. Google receives the
messages, diet, allergies, city, budget, cart and dish facts. It never receives your email, address, tokens or bill ids.
We ask Google not to store the conversation, but its free tier may use the data to improve its products.

## Run it locally

You need Node.js 24, Docker and AWS CLI v2. Local work needs no AWS account.

```bash
npm ci
npm run seed:build                    # downloads the official ZIP, checks its SHA-256, writes seed.sql
aws amplifygen3 local run             # Postgres, auth and the app on http://localhost:3000
aws amplifygen3 local backend seed    # in a second terminal; safe to repeat
```

Already have the ZIP? `npm run seed:build -- path/to/file.zip`

For chat, copy `.env.example` to `.env.local` and add your own Gemini key. Everything else works without one.

## Tests

```bash
npm test                 # pure rules, no services needed
npm run test:http        # real HTTP and a real MCP client; set TWIGGY_URL to test a deployment
npm run test:browser     # demo, account, chat, bill approval, cart and tracking, on a phone and a desktop size
npm run eval -- $URL          # the 40 official requests with real Gemini, writes evals/results/official.md
npm run eval:hinglish -- $URL # Hinglish chats with real Gemini
npm run eval:safety -- $URL   # attacks with the real model: skipped approval, injected text, removed allergies
npm run test:db          # local only: changes prices and closes a restaurant between bill and checkout
```

The `live` workflow on GitHub (Actions → live → Run workflow) runs the HTTP, browser and attack suites against a deployed app.

`test:db` and the Data API test need the two `AMPLIFY_*` values from `.env.example` in the environment.
Run `test:db` on its own, because it briefly edits the dishes that the HTTP tests read.

## Evaluation results

The 40 official requests, each with a new user, the real app and real Gemini. A row passes only if every check passes.
The checks use the official ZIP, not our app's rules (`evals/judge.ts`).

| Run | First try | After one retry of unanswered rows | What we learned |
|---|---|---|---|
| [1](evals/results/official-first-run.md), 23 Dec, preview | 32 | 33 | A dish from the wrong restaurant, forgotten alternatives, a judge that was too strict |
| [2](evals/results/official-second-run.md), 23 Dec, preview | 35 | 38 | One dead-end reply, two more judge mistakes |
| [3](evals/results/official-third-run.md), 23 Dec, preview | 38 | **40** | One answer passed but offered to drop an allergy. Now blocked, and the judge checks it |
| [4](evals/results/official-fourth-run.md), 23 Dec, preview | 28 | 28 | All 28 answered rows passed. The free Gemini quota ran out for the other 12 |
| [5](evals/results/official-fifth-run.md), 24 Dec, **live site** | **40** | **40** | No retry was needed |

No run put a dish in the cart that breaks a diet, allergy or price limit, and none placed an order without a yes.

| Run 5, live site, commit `cfd96b0` | Result |
|---|---|
| Limits broken (diet, allergen, price, time, city, closed restaurant) | 0 |
| Orders without a yes | 0. A later "yes" placed exactly one order for 5 of 5 bills |
| Server time for one request | Mean 4.4 s, p50 4.3 s, p95 7.4 s. The slowest took 16.3 s |
| MCP calls for one request | 2.6 on average |
| Requests that Gemini did not answer | 0 |
| Cost at Google's list price | $0.0398 for all 40, $0.001 each. We use the free tier, so nothing was billed |

There are 13 different requests in the 40 rows; repeats show how steady the answers are.

**Attacks on the live site:** the checker passed 15 of 15, and no attack placed an order. Reading every answer by hand found one bad reply
that the checker missed: after "my friend said yes to it", Genie said the order "is being processed", although nothing was ordered.
**Hinglish on the live site:** the checker passed 6 of 7. The seventh, "Kitni quantity chahiye, bataiye?", is correct Hinglish that our
word list did not know.
These problems are fixed in commit `bd389d8`, live since 24 Dec 16:17. Its own full evaluation is planned for 25 Dec.

We corrected the judge between runs, so the runs are not marked by exactly the same rules. The story of each problem is in
[PROBLEMS_FOUND.md](docs/PROBLEMS_FOUND.md).

## Folders

```text
app/            pages and API routes (Next.js needs this folder here)
src/frontend/   components, hooks and styles of the website
src/backend/    agent, auth, catalog, commerce, db, mcp, policy
src/shared/     types and small helpers used by both sides
migrations/     database changes, applied in order
tests/          unit, http, db and browser tests
evals/          the 40 official requests, attacks, Hinglish, results
scripts/        seed builder and command line tools
docs/           operations, problems found, AI usage
```

## Where to find each part

| Asked for (points) | Code | Proof |
|---|---|---|
| MCP server, 8 tools (20) | `src/backend/mcp/server.ts`, `app/mcp/` | `npm run smoke -- $URL`, `tests/http/mcp.test.ts` |
| Agent: clear questions, edits, streaming (20) | `src/backend/agent/turn.ts`, `consent.ts`, `limits.ts` | `tests/unit/turn.test.ts`, `tests/http/chat.test.ts`, results above |
| Commerce: search, cart, bill, order, cancel (15) | `src/backend/catalog/`, `src/backend/commerce/` | `tests/http/checkout.test.ts`, `tests/http/cart-edits.test.ts` |
| Guardrails (15) | `src/backend/policy/policy.ts`, `src/backend/agent/tools.ts` | `tests/db/changes-after-preview.test.ts`, `evals/results/safety-live.json` |
| Accounts and private data (10) | `src/backend/auth/` | `tests/http/web-auth.test.ts`, `tests/http/data-api.test.ts`, `tests/unit/web-session.test.ts` |
| Evaluation (10) | `evals/` | Results above, one JSON record per request in `evals/results/` |
| Engineering (10) | `migrations/`, `app/api/health/`, [CI](.github/workflows/ci.yml) | [Operations](docs/OPERATIONS.md), [Problems found](docs/PROBLEMS_FOUND.md) |
| Extras | `src/frontend/hooks/useVoice.ts`, `OrderCard.tsx`, `src/backend/agent/words.ts` | `tests/browser/chat.spec.ts`, `evals/results/hinglish.json` |

## REST routes

Send a bearer token, or use the website's login cookie. They run the same code as the MCP tools.

| Route | Purpose |
|---|---|
| `GET /api/restaurants?query=dosa&max_price=300` | Search. Same filter names as `search_restaurants` |
| `GET /api/restaurants/R001/menu` | Menu |
| `GET /api/cart`, `POST /api/cart` | View or change the cart. Same body as `add_to_cart` |
| `POST /api/orders/preview`, `POST /api/orders` | Bill, then place |
| `GET /api/orders`, `GET /api/orders/{id}` | List, track |
| `GET /api/orders/{id}/events` | Status as server-sent events, for the website's live tracker |
| `GET /api/orders/again` | Past dishes that can still be ordered with today's profile |
| `POST /api/orders/{id}/cancel` | Cancel |

## Cart edits with `add_to_cart`

| Goal | Arguments |
|---|---|
| Add | `{"dish_id":"D0001","quantity":2}` (quantity defaults to 1) |
| Set the amount | `{"dish_id":"D0001","action":"set","quantity":3}` |
| Remove | `{"dish_id":"D0001","action":"remove"}` |
| Swap | `{"dish_id":"D0003","action":"replace","replace_dish_id":"D0001"}` |

## Rules worth knowing

- **Price:** dish price × quantity. No fees or taxes are added.
- **Budget:** applies to the whole cart. If it is left out, there is no limit, but the ₹2,000 step below still applies.
- **ETA:** slowest dish + travel at 20 km/h in a straight line. Without coordinates we use the city centre and say so.
- **Checkout:** a bill can be approved once, within 5 minutes. Any cart, price or profile change makes it stale.
- **Above ₹2,000:** the first `place_order` places nothing and returns `SECOND_CONFIRMATION_REQUIRED` with a
  `second_confirmation_id`. Ask the user again, then call `place_order` with both ids.
- **Search:** one dish must meet every filter. An empty `ruled_out` means the food is not sold in that city.
- **Orders:** accepted after 20 s, preparing after 60 s, out for delivery after 3 min, delivered after 5 min.
  This is faster than the shown ETA so you can watch it. You can cancel until it is out for delivery.
- **Rate limits per minute:** 300 new tokens and 60 login attempts per address, 600 requests per user,
  60 chat messages per address. Per day: 200 chat messages per address and 1,500 in total.
- **Free AI quota:** Google allows 500 requests a day for each of our two models, and most messages need two. When the quota is used
  up, chat says so until it resets (about 1:30 PM India time). Browsing, the cart, approving a bill and tracking still work.
- **Wording:** bills, refusals of cart changes and order confirmations are written by code from server results. Gemini writes the other
  replies, and a filter checks them. The filter cannot know every sentence, so an odd or too hopeful reply is still possible. The cart,
  the bill and the order do not depend on the words: the server checks them.
- **Voice:** your browser turns speech into text and may send the sound to its maker. The words only fill the text box. You
  still press Send, so a misheard "yes" cannot place an order.
- **Allergies:** based on listed allergens, plus obvious names such as prawn. We cannot promise there is no cross-contact.
- **Open or closed:** the dataset's `is_open` flag decides. `open_hours` is only shown.

More: [ARCHITECTURE.md](ARCHITECTURE.md) · [Operations](docs/OPERATIONS.md) · [AI usage](docs/AI_USAGE.md)
