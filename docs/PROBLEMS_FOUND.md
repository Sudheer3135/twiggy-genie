# Problems found and fixed

## 23 Dec 2026: the rate limit grouped visitors by CDN server

- **Symptom:** after deploying, the saved address key did not match my own address. All tests still passed.
- **Cause:** I assumed the last `x-forwarded-for` entry was the visitor. On Amplify the last two entries are CDN servers,
  so unrelated visitors could share one limit and block each other.
- **Found by:** a temporary preview build that logged shortened digests of each position.
- **Fix:** use `cloudfront-viewer-address`, which the CDN sets itself (`src/rateLimit.ts`).
- **Proof:** `tests/unit/rate-limit.test.ts`, and a live check that my address is the key and faked headers are ignored.

## 23 Dec 2026: the model said an order was confirmed when it was not

- **Symptom:** after a bill, the user typed "ok". Gemini answered "Order confirm ho gaya hai!". No order existed.
- **Cause:** "ok" is not a clear yes, so code did not place the order. It passed the message to the model, which guessed.
- **Fix:** a vague word now shows the bill again without the model. Each model sentence is also checked before it is shown, and
  a claim about an order or a cart change that did not happen is replaced (`src/agent/speaker.ts`).
- **Proof:** `tests/unit/turn.test.ts`, "a false claim by the model never reaches the user", and the same conversation run again.

## 23 Dec 2026: the first model choice was too slow

- **Symptom:** some replies took 15 to 35 seconds.
- **Cause:** I chose `gemini-3.5-flash-lite` after one fast test. Over 11 calls its first word took 0.6 to 11 seconds.
  `gemini-3.1-flash-lite` took 0.5 to 1.2 seconds over 12 calls.
- **Fix:** swapped the main and backup models, and the backup now takes over after 6 seconds without a reply.
- **Lesson:** measure many calls, not one.

## 23 Dec 2026: a chat failed just after a deployment

- **Symptom:** two of three parallel conversations started seconds after a deployment failed, one with a 504 page.
- **Cause (likely):** new server instances were still starting. The log shows Genie's connection to `/mcp` failing after about
  11 seconds, close to its 10 second limit. I could not reproduce the 504.
- **Fix:** connecting is safe to repeat, so it now gets 4 seconds and then one retry (`src/agent/commerce.ts`). Cart changes and
  orders are never repeated automatically.
- **Check:** 24 chats in three parallel rounds, starting right after the next deployment, all succeeded.
