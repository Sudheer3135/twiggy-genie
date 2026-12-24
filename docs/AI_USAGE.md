# AI usage log

| Date | Tool | What it did | Checked by |
|---|---|---|---|
| 22–23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 1 code, tests and docs from my specification, and deployed the preview | Automated tests, locally and on the preview. My own line-by-line review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 2 and 3 code and tests: search, cart edits, tracking, all eight MCP tools, REST, rate limits | Automated tests. My own review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 4 code and tests: Gemini chat, consent rules, limits, streaming, first chat page | Automated tests and scripted Gemini conversations on the preview. My own review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 5 safety fixes, the attack tests and their report | Automated tests and the attack suite, locally and on the preview. My own review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 6 website: design, dish and bill cards, tool steps, tracking, order again | Automated browser tests on phone and desktop sizes, and screenshots read by Claude. My own review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 7 evaluation (judge, runner, report), ran it, and fixed what it found | Unit tests for the judge, and full runs on the preview. My own review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the Milestone 8 Hinglish replies and voice typing | Unit and browser tests with a pretend microphone, and Hinglish chats with real Gemini. My own review is still pending |
| 23 Dec 2026 | Claude Code (Claude Opus 5.6) | Wrote the operations guide and the release checks | Clean clone, restart test and secret scan run by Claude. My own review is still pending |
| 24 Dec 2026 | Claude Code (Claude Opus 5.6) | Fixed the login check and tracking, and made the first production release after I approved it | Automated tests, locally and on the live site. My own review is still pending |
| 24 Dec 2026 | Claude Code (Claude Opus 5.6) | Ran the evaluation on the live site, read every answer, and saved the results | Claude read the answers by hand and found one bad reply that the checker missed. My own review is still pending |
| 24 Dec 2026 | Claude Code (Claude Opus 5.6), Codex | Codex reviewed the reply filter and found two false replies that still passed. Claude Code fixed them and released the fix after I approved it | Unit tests with the exact sentences, all suites, and four real chats on the preview. My own review is still pending |

The app itself uses Google Gemini at run time. It understands messages and suggests dishes. It does not decide prices, safety or orders.
