# Twiggy Genie

Tell Genie what you can eat, how much you want to spend and when you need it. See why the meal fits before you say yes.

Orders and deliveries are simulations. No payment is ever taken.

**Preview:** https://preview-gyca--twiggy-genie.amplify.app (the stable production URL comes later)

## Status

| Feature | State |
|---|---|
| Dataset import, evaluator token, accounts, profile | Working on the preview |
| All eight MCP tools, and the same operations over REST | Working on the preview |
| Cart quantity set, remove and one-step swap | Working on the preview |
| Simulated order tracking and cancellation | Working on the preview |
| Gemini chat with streaming, multi-turn edits, bill approval and live cart | Working on the preview |
| Dish cards with reasons, tool steps, live order tracking, order again, phone and desktop design | Working on the preview |
| Hinglish chat, ideas by time of day, voice typing and replies read aloud | Working on the preview. Voice needs a browser with speech support |
| 40-case evaluation | Run four times on 23 Dec, see below. A run of the final code is still to come |

## Try the MCP server

```bash
URL=https://preview-gyca--twiggy-genie.amplify.app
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

| Run on 23 Dec | First try | After one retry of unanswered rows | What we learned |
|---|---|---|---|
| [1](evals/results/official-first-run.md) | 32 | 33 | A dish from the wrong restaurant, forgotten alternatives, a judge that was too strict |
| [2](evals/results/official-second-run.md) | 35 | 38 | One dead-end reply, two more judge mistakes |
| [3](evals/results/official-third-run.md) | 38 | **40** | One answer passed but offered to drop an allergy. Now blocked, and the judge checks it |
| [4](evals/results/official-fourth-run.md) | 28 | 28 | All 28 answered rows passed. The free Gemini quota ran out for the other 12 |

No run put a dish in the cart that breaks a diet, allergy or price limit, and none placed an order without a yes. In run 3 the
server needed 5.7 seconds for a typical request (p95 11.2), with 2.6 MCP calls and about $0.001 at Google's list price.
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

| Asked for | Evidence |
|---|---|
| MCP server with 8 tools | `src/backend/mcp/server.ts`, `tests/http/mcp.test.ts`, `npm run smoke` |
| Agent: clear questions, edits, streaming | `src/backend/agent/turn.ts`, `tests/unit/turn.test.ts`, `tests/http/chat.test.ts` |
| Commerce: search, cart, bill, order, cancel | `src/backend/commerce/`, `tests/http/checkout.test.ts`, `tests/http/cart-edits.test.ts` |
| Guardrails | `src/backend/policy/policy.ts`, `src/backend/agent/tools.ts`, `tests/db/changes-after-preview.test.ts`, `evals/results/safety-live.json` |
| Accounts and private data | `src/backend/auth/`, `tests/http/web-auth.test.ts`, `tests/http/data-api.test.ts` |
| Evaluation | `evals/`, results above |
| Engineering | [CI](.github/workflows/ci.yml), `migrations/`, `/api/health`, [Operations](docs/OPERATIONS.md) |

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
- **Voice:** your browser turns speech into text and may send the sound to its maker. The words only fill the text box. You
  still press Send, so a misheard "yes" cannot place an order.
- **Allergies:** based on listed allergens, plus obvious names such as prawn. We cannot promise there is no cross-contact.
- **Open or closed:** the dataset's `is_open` flag decides. `open_hours` is only shown.

More: [ARCHITECTURE.md](ARCHITECTURE.md) · [Operations](docs/OPERATIONS.md) · [AI usage](docs/AI_USAGE.md)
