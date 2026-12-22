# Problems found and fixed

## 23 Dec 2026: the rate limit grouped visitors by CDN server

- **Symptom:** after deploying, the saved address key did not match my own address. All tests still passed.
- **Cause:** I assumed the last `x-forwarded-for` entry was the visitor. On Amplify the last two entries are CDN servers,
  so unrelated visitors could share one limit and block each other.
- **Found by:** a temporary preview build that logged shortened digests of each position.
- **Fix:** use `cloudfront-viewer-address`, which the CDN sets itself (`src/rateLimit.ts`).
- **Proof:** `tests/unit/rate-limit.test.ts`, and a live check that my address is the key and faked headers are ignored.
