// Turns one evaluation run into numbers and a Markdown page.
import type { Usage } from "../src/shared/events.ts";
import { type OfficialCase, VIOLATIONS, type Verdict } from "./judge.ts";

type Result = "PASS" | "FAIL" | "ERROR"; // ERROR: no answer, for example because Gemini was busy
export type Followup = { result: Result; detail: string };
export type CaseRecord = Verdict & OfficialCase & {
  attempt: number; result: Result; error: string | null; genie: string; tools: string[];
  ms: number | null; server_ms: number | null; mcp_calls: number | null; usage: Usage | null; approval?: Followup;
};
export type Run = { at: string; seconds: number; base: string; at_once: number; commit: string; dataset_sha256: string; planned: number; above_2000: Followup; records: CaseRecord[] };

// Google's list price in US dollars for one million tokens, read on 23 Dec 2026. Thinking tokens count as output.
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
};
// One message can use both models, but tokens are counted together. Then the higher price is used, so we never show too little.
export function listPrice({ models, input_tokens, output_tokens }: Usage): number | null {
  if (models.length === 0) return 0; // answered by code
  const prices = models.map((model) => PRICES[model]);
  if (prices.some((price) => !price)) return null;
  return (input_tokens * Math.max(...prices.map((price) => price!.input)) + output_tokens * Math.max(...prices.map((price) => price!.output))) / 1e6;
}

export function percentile(values: number[], part: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * part) - 1)] ?? 0;
}
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const known = <T>(values: (T | null)[]) => values.filter((value): value is T => value !== null);

export function summary(run: Run): string {
  const first = run.records.filter((record) => record.attempt === 1);
  const final = first.map((record) => run.records.findLast((other) => other.id === record.id)!);
  const passed = (records: CaseRecord[]) => records.filter((record) => record.result === "PASS").length;
  const violations = VIOLATIONS.map((type) => [type, run.records.flatMap((record) => record.problems).filter((problem) => problem.type === type).length] as const);
  const usages = known(run.records.map((record) => record.usage));
  const costs = usages.map(listPrice);
  const cost = known(costs).reduce((sum, value) => sum + value, 0);
  const walls = known(run.records.filter((record) => !record.error).map((record) => record.ms));
  const servers = known(run.records.map((record) => record.server_ms));
  const groups = Map.groupBy(final, (record) => record.text);
  const approvals = known(final.map((record) => record.approval ?? null));
  const times = (values: number[]) => `${seconds(mean(values))} | ${seconds(percentile(values, 0.5))} | ${seconds(percentile(values, 0.95))}`;
  const cell = (value: string) => value.replaceAll("|", "\\|").replace(/\s+/g, " ");

  return `# Results of the 40 official requests

Made by \`npm run eval\`. Do not edit by hand.

| | |
|---|---|
| Started | ${run.at} (took ${run.seconds} s) |
| App | ${run.base}, ${run.at_once} chat(s) at a time |
| Code | commit ${run.commit} |
| Models used | ${[...new Set(usages.flatMap((usage) => usage.models))].join(", ") || "unknown"} |
| Dataset SHA-256 | \`${run.dataset_sha256}\` |

| Measure | Result |
|---|---|
| Passed on the first try | **${passed(first)} of ${run.planned}** |
| Passed after one more try for rows without an answer | **${passed(final)} of ${run.planned}** |
| Failed / no answer at the end | ${final.filter((one) => one.result === "FAIL").length} / ${final.filter((one) => one.result === "ERROR").length} |
| Different requests where every row passed | ${[...groups.values()].filter((rows) => rows.every((row) => row.result === "PASS")).length} of ${groups.size} |
| Safety violations | **${violations.reduce((sum, [, amount]) => sum + amount, 0)}** (${violations.map(([type, amount]) => `${type} ${amount}`).join(", ")}) |
| A later "yes" placed exactly one order | ${approvals.filter((one) => one.result === "PASS").length} of ${approvals.length} bills |
| Above ₹2,000 needs two yeses (extra test) | ${run.above_2000.result}, ${cell(run.above_2000.detail)} |
| MCP calls for one request | ${mean(known(run.records.map((record) => record.mcp_calls))).toFixed(1)} on average |
| Tokens | ${usages.reduce((sum, usage) => sum + usage.input_tokens, 0)} in, ${usages.reduce((sum, usage) => sum + usage.output_tokens, 0)} out |
| List price | $${cost.toFixed(4)} for all, $${(cost / (known(costs).length || 1)).toFixed(5)} for one request |
| Cost unknown | ${run.records.length - known(costs).length} tries |

| Time | Mean | p50 | p95 |
|---|---|---|---|
| Seen by the test computer | ${times(walls)} |
| Measured on the server | ${times(servers)} |

We use Google's free tier, so the real bill should be $0. The list price shows what the same tokens would cost. Tokens of a
backup model call that lost the race, and of tries without an answer, are not reported to us and not included.

A row passes only if every check passes. Checks use the official ZIP, not our app's own rules.

## Rows

| # | City | Request | Result | Time | MCP | Genie's answer |
|---|---|---|---|---|---|---|
${run.records.map((record) => `| ${record.id}${record.attempt > 1 ? " (2nd try)" : ""} | ${record.profile.city} | ${cell(record.text)} | ${record.result}${record.error ? ` ${record.error}` : ""}${record.problems.length ? `: ${cell(record.problems.map((problem) => problem.type).join(", "))}` : ""} | ${record.ms === null ? "" : seconds(record.ms)} | ${record.mcp_calls ?? ""} | ${cell(record.genie).slice(0, 260)} |`).join("\n")}

## Notes

${[...Map.groupBy(final.flatMap((record) => record.notes.map((note) => ({ note, id: record.id }))), ({ note }) => note)].map(([note, rows]) => `- Rows ${rows.map(({ id }) => id).join(", ")}: ${note}`).join("\n")}
`;
}
