# Architecture

```mermaid
flowchart LR
  Inspector[External MCP client] -->|bearer token| MCP["/mcp"]
  Browser -->|HTTP-only cookie| Me["/api/auth, /api/me"]
  Eval[Evaluator] --> Token["/api/eval/token"]
  Rest["REST /api/cart, /api/orders"] --> Commerce
  Browser -->|"HTTP-only cookie, streamed reply"| Chat["/api/chat"]
  Chat -->|"official MCP client over HTTP"| MCP
  Chat <-->|"messages, dish facts, proposed tool calls"| Gemini
  MCP --> Commerce[Commerce services] --> Policy[Policy rules]
  Commerce --> DB[(Postgres, private commerce schema)]
  Token --> DB
  Me --> Auth[Amplify Auth]
  Me --> DB
```

One Next.js app, one Postgres database. The MCP layer only checks input and formats output. The rules live in the services.

`src/frontend` never runs backend code. It imports only types from it, which disappear in the build. `src/shared` imports nothing
from either side. Routes in `app/` are thin: they check who is asking and call `src/backend`.

| Part | Where |
|---|---|
| Diet and allergy rules | `src/backend/policy/policy.ts` |
| Distance and ETA | `src/backend/catalog/geo.ts` |
| Cart | `src/backend/commerce/cart.ts` |
| Search and ranking | `src/backend/catalog/search.ts` |
| Bill and checkout | `src/backend/commerce/checkout.ts` |
| Tracking and cancellation | `src/backend/commerce/orders.ts` |
| Tokens and accounts | `src/backend/auth/` |
| MCP tools and route | `src/backend/mcp/server.ts`, `app/mcp/route.ts` |
| One chat message from start to end | `src/backend/agent/turn.ts` |
| Limits read from the user's words | `src/backend/agent/limits.ts` |
| What counts as a yes | `src/backend/agent/consent.ts` |
| Checks around the model's tool calls | `src/backend/agent/tools.ts` |
| Gemini, in one file | `src/backend/agent/gemini.ts` |
| Website: page, parts and chat state | `app/page.tsx`, `src/frontend/`, `src/frontend/hooks/useChat.ts` |
| Reasons on a dish card | `src/backend/catalog/why.ts` |
| Sentences that code writes, English and Hinglish | `src/backend/agent/words.ts` |
| Voice typing and reading aloud | `src/frontend/hooks/useVoice.ts` |
| Evaluation judge, runner and report | `evals/judge.ts`, `evals/official.ts`, `evals/report.ts` |
| Tables | `migrations/` |

## Trust boundaries

- **User identity** comes from a token digest or the Amplify session. No tool accepts a user id.
- **Browser to database** is closed. Amplify's Data API serves only the `public` schema and our tables are in `commerce`.
  Our server connects as the table owner, so row-level security does not protect us there. Every query filters by user id.
- **Restaurant descriptions** are untrusted. Eight of them contain injected instructions, so no tool returns them.
  Names are untrusted too. Genie reads only the short title part of a name.
- **Client claims** about price, total or availability are never accepted. The database decides.
- **Restaurant ids** from the model are accepted only if a search, the cart or the user named them.
- **Human consent:** the server proves that the protocol steps happened. It cannot prove that an external client really
  asked a person. Genie's own chat does check for a separate user message.
- **The model** only proposes. It has no `place_order` tool, no database access and no way to change the profile.
- **Where the token goes:** Genie's MCP address comes from server settings, never from a request header. Website users get a
  token that lasts two minutes and is deleted after the message.

## One chat message

1. Read the cart through MCP, because the user may have edited it by hand.
2. Read limits from the user's words: "under 300" means at most 299, and "no peanuts" stays for the whole chat.
3. Clear cases need no AI: a yes or no right after a bill, "make it two", "do kar do", "place the order".
4. Otherwise Gemini proposes tool calls, for at most 6 rounds and 45 seconds. Code adds the limits to every search and checks
   each cart change before sending it. Only dishes returned by our own tools can be added.
5. When nothing fits, code finds the exact reason and close alternatives. An alternative must be offered before it is added.
6. A cart change ends with a bill written by code, never by the model.

A yes places an order only if the whole message is a clear yes, it comes right after the bill, and it carries that bill's ids.
"Yes, but make it two" is an edit. "Ok" only shows the bill again.

The model's sentences are checked before they are shown, so it cannot claim that an order was placed when it was not.

## Tables

```mermaid
erDiagram
  users ||--o{ tokens : "has digests of"
  users ||--o| carts : has
  carts ||--o{ cart_lines : holds
  users ||--o{ confirmations : "was shown"
  confirmations ||--o| orders : "approves one"
  users ||--o{ orders : places
  orders ||--|{ order_lines : "keeps price of"
  users ||--o{ conversations : has
  restaurants ||--o{ dishes : sells
  dishes ||--o{ cart_lines : "is in"
  dishes ||--o{ order_lines : "is in"
```

`rate_limits` stands alone. Prices are whole rupees. The database itself refuses a quantity outside 1 to 50, an unknown diet or
allergen, and a second order for the same confirmation.

## Checkout

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  participant D as Postgres
  C->>S: preview_order
  S->>D: save bill snapshot, cart revision, profile version
  S-->>C: bill + confirmation_id (5 minutes)
  C->>S: place_order(confirmation_id)
  S->>D: BEGIN, lock cart, lock confirmation
  S->>D: check owner, unused, newest, revision, expiry
  S->>D: rerun all rules, compare with the snapshot
  S->>D: mark used, insert order, clear cart, COMMIT
  S-->>C: order_id
```

All of this is one transaction. With simultaneous calls, the second waits for the lock and then finds the confirmation
already used. A unique constraint on `orders.confirmation_digest` is the backup.

## Tracking

No timer runs in the background. The status is calculated from `placed_at` and the database clock, so restarts lose nothing.
Cancelling is one conditional `UPDATE`, so the time check and the change cannot be split by another request.

The website follows an order at `/api/orders/{id}/events`. Each response sends the current status, tells the browser when the next
stage is due, and closes. The browser's own `EventSource` then reconnects at that time. No connection stays open between stages,
which saves server hours on the free plan. When the order is finished the server answers 204 and the browser stops.

## Website

- **Two paths, one set of rules.** Chat messages go to Genie. The Add and quantity buttons call the REST routes directly, because
  a button press needs no AI. Both reach the same services.
- **The bill card carries the ids.** Its button sends "yes" with that bill's ids. If the cart changed, the server refuses and
  shows a new bill.
- **The chat is kept in the browser tab** and is cleared when the person or the food profile changes.
- **A demo is a normal account** with a random made-up address, so it needs no special rules.

## Deployment assumptions

- One Amplify app in Mumbai (`ap-south-1`) on the free plan. Preview and production have separate databases and settings.
- Migrations run before each release and only add things, so the previous version keeps working and a rollback is safe.
- Servers keep nothing important in memory. Only the one-minute Gemini pause lives there, and losing it does no harm.
- Free limits, checks and recovery steps are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Trade-offs

- **Stateless MCP:** any server process can answer any request, but there is no server push. `GET /mcp` returns 405.
- **Straight-line distance** is simple and testable, but real roads take longer.
- **Name hints for allergens** cover obvious gaps only. They are not a food-safety system.
- **Sentence by sentence streaming:** the check above needs a whole sentence, so text arrives in sentences, not letters.
- **Fixed word lists for a yes:** an unusual yes is asked again. Asking twice is better than ordering by mistake.
- **Amplify limits:** a request can run for at most 60 seconds, and the free plan pauses the backend after 7 unused days.
