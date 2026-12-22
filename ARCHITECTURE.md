# Architecture

```mermaid
flowchart LR
  Inspector[External MCP client] -->|bearer token| MCP["/mcp"]
  Browser -->|HTTP-only cookie| Me["/api/auth, /api/me"]
  Eval[Evaluator] --> Token["/api/eval/token"]
  Rest["REST /api/cart, /api/orders"] --> Commerce
  Chat["Genie chat (planned)"] -.->|MCP client| MCP
  MCP --> Commerce[Commerce services] --> Policy[Policy rules]
  Commerce --> DB[(Postgres, private commerce schema)]
  Token --> DB
  Me --> Auth[Amplify Auth]
  Me --> DB
```

One Next.js app, one Postgres database. The MCP layer only checks input and formats output. The rules live in the services.

| Part | Where |
|---|---|
| Diet and allergy rules | `src/policy/policy.ts` |
| Distance and ETA | `src/catalog/geo.ts` |
| Cart | `src/commerce/cart.ts` |
| Search and ranking | `src/catalog/search.ts` |
| Bill and checkout | `src/commerce/checkout.ts` |
| Tracking and cancellation | `src/commerce/orders.ts` |
| Tokens and accounts | `src/auth/` |
| MCP tools and route | `src/mcp/server.ts`, `app/mcp/route.ts` |
| Tables | `migrations/` |

## Trust boundaries

- **User identity** comes from a token digest or the Amplify session. No tool accepts a user id.
- **Browser to database** is closed. Amplify's Data API serves only the `public` schema and our tables are in `commerce`.
  Our server connects as the table owner, so row-level security does not protect us there. Every query filters by user id.
- **Restaurant descriptions** are untrusted. Eight of them contain injected instructions, so no tool returns them.
- **Client claims** about price, total or availability are never accepted. The database decides.
- **Human consent:** the server proves that the protocol steps happened. It cannot prove that an external client really
  asked a person. Genie's own chat will check for a separate user message.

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

## Trade-offs

- **Stateless MCP:** any server process can answer any request, but there is no server push. `GET /mcp` returns 405.
- **Straight-line distance** is simple and testable, but real roads take longer.
- **Name hints for allergens** cover obvious gaps only. They are not a food-safety system.
- **Amplify limits:** a request can run for at most 60 seconds, and the free plan pauses the backend after 7 unused days.
