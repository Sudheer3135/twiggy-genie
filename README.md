# Twiggy Genie

Tell Genie what you can eat, how much you want to spend and when you need it. See why the meal fits before you say yes.

Orders and deliveries are simulations. No payment is ever taken.

**Preview:** https://preview-gyca--twiggy-genie.amplify.app (the stable production URL comes later)

## Status

| Feature | State |
|---|---|
| Dataset import, evaluator token, accounts, profile | Working on the preview |
| MCP: `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order` | Working on the preview |
| MCP: `search_restaurants`, `track_order`, `cancel_order` | Not built yet |
| Cart quantity set, remove and swap; REST commerce routes | Not built yet |
| Gemini chat, streaming, live cart, tracking | Not built yet |
| 40-case evaluation | Not run yet |

## Try the MCP server

```bash
URL=https://preview-gyca--twiggy-genie.amplify.app
curl -s -X POST $URL/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Use the token in any MCP client: transport **Streamable HTTP**, URL `$URL/mcp`, header `Authorization: Bearer <token>`.
Tokens last 72 hours. For MCP Inspector, run `npx @modelcontextprotocol/inspector` and enter the same values.

A complete scripted check, with no website and no AI key: `npm run smoke -- $URL`

## Run it locally

You need Node.js 24, Docker and AWS CLI v2. Local work needs no AWS account.

```bash
npm ci
npm run seed:build                    # downloads the official ZIP, checks its SHA-256, writes seed.sql
aws amplifygen3 local run             # Postgres, auth and the app on http://localhost:3000
aws amplifygen3 local backend seed    # in a second terminal; safe to repeat
```

Already have the ZIP? `npm run seed:build -- path/to/file.zip`

## Tests

```bash
npm test                 # pure rules, no services needed
npm run test:http        # real HTTP and a real MCP client; set TWIGGY_URL to test a deployment
npm run test:browser     # sign-up and profile page, mobile and desktop
npm run test:db          # local only: changes prices and closes a restaurant between bill and checkout
```

`test:db` and the Data API test need the two `AMPLIFY_*` values from `.env.example` in the environment.
Run `test:db` on its own, because it briefly edits the dishes that the HTTP tests read.

## Rules worth knowing

- **Price:** dish price × quantity. No fees or taxes are added.
- **Budget:** applies to the whole cart. If it is left out, there is no limit, but the ₹2,000 step below still applies.
- **ETA:** slowest dish + travel at 20 km/h in a straight line. Without coordinates we use the city centre and say so.
- **Checkout:** a bill can be approved once, within 5 minutes. Any cart, price or profile change makes it stale.
- **Above ₹2,000:** the first `place_order` places nothing and returns `SECOND_CONFIRMATION_REQUIRED` with a
  `second_confirmation_id`. Ask the user again, then call `place_order` with both ids.
- **Allergies:** based on listed allergens, plus obvious names such as prawn. We cannot promise there is no cross-contact.
- **Open or closed:** the dataset's `is_open` flag decides. `open_hours` is only shown.

More: [ARCHITECTURE.md](ARCHITECTURE.md) · [AI usage](docs/AI_USAGE.md)
