# Running Twiggy Genie until 31 January 2027

Who checks: Simhadri Sudheer. When: every Monday and Thursday, and after each release.

## Two-minute check

1. Open `/api/health`. It must say `"status":"ok"` with 120 restaurants and 3000 dishes.
2. `npm run smoke -- $URL` orders one dosa through MCP. It needs no AI.
3. Send one chat message.
4. Open the [Amplify usage page](https://console.aws.amazon.com/amplifygen3/plan/usage) and compare it with the table below.
5. Open [Gemini rate limits](https://aistudio.google.com/rate-limit).

## Free limits

| What | Limit | When it is used up |
|---|---|---|
| Amplify server time, builds included | 5 vCPU-hours a month | The server part stops until the 1st of next month. No new builds |
| Amplify backend (database, auth) | 100 BCU-hours a month | The backend pauses until someone resumes it |
| Database size | 1 GB | The backend pauses |
| No visitors | 7 days | The backend pauses. The check above also prevents this |
| CDN | 100 GB or 1 million requests a month | The site stops until the 1st |
| Gemini free tier | 500 requests a day for each of 2 models | Chat says so. MCP, cart, bill approval and tracking still work. Resets about 1:30 PM India time |

Amplify limits are from the [AWS pricing guide](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html), read on 23 Dec 2026.
The Gemini limit is from Google's own error message on the same day. Preview and production share one Gemini key, so tests on
the preview use up the quota of production. Do not run the evaluations on days when reviewers may visit.

## If something breaks

| Problem | What to do |
|---|---|
| Backend paused | `aws amplifygen3 backend resume --app twiggy-genie`. It takes a few minutes. Data is kept |
| A bad release | `aws amplifygen3 rollback --env production`. It switches to the last good version in seconds |
| Errors | `aws amplifygen3 logs get --env production --since 1h` |
| Gemini key leaked or broken | Make a new key in AI Studio, set the secret again, deploy |

**A rollback keeps all orders.** It changes only the app code. Orders are in Postgres, and we only ever add migrations that the old
code can live with. Never use `--allow-destroy`, which deletes a database.

**A restart keeps all orders too.** Checked on 23 Dec: placed an order, stopped the server, started it again. The order had moved
on to "accepted" and using its confirmation again was refused.

## Release steps

1. Lint, types, unit, HTTP, database and browser tests pass, and CI is green.
2. Deploy to the preview and test it there.
3. Set the production variables: `GEMINI_API_KEY` (secret), `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL`.
   `MCP_BASE_URL` is optional: without it the app uses the address Amplify gives it.
4. `aws amplifygen3 deploy --env production`, then `aws amplifygen3 backend seed --env production` the first time.
5. Run the two-minute check and the `live` workflow against production, from a network without AWS login.

## Releases

| When (India time) | Commit | What was checked on https://twiggy-genie.amplify.app |
|---|---|---|
| 24 Dec 2026, 00:30 | `cfd96b0` | First release. 50 HTTP tests, 12 browser tests and the smoke check pass from home; the HTTP and browser tests also pass from GitHub's network. The Gemini key is not in the page or its scripts. The safety suite and the evaluation ran at 15:26 the same day, see the README |
| 24 Dec 2026, 16:17 | `bd389d8` | Fix for replies after a refused change and for false order claims. 50 HTTP tests, 12 browser tests, the smoke check and MCP Inspector pass from home. The full evaluation of this version is planned for 25 Dec, after the Gemini quota resets |
