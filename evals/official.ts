// Runs the 40 official requests through the real app: new user, real chat, real Gemini, real MCP, real database.
// Usage: npm run eval -- [url] [--ids=1,5,8] [--out=official] [--at-once=1]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { openDataset, SHA256_V1 } from "../scripts/dataset.ts";
import { inParallel, newUser, type Profile, type Reply } from "./client.ts";
import { judge, makeWorld, type OfficialCase, type Verdict } from "./judge.ts";
import { type CaseRecord, type Followup, type Run, summary } from "./report.ts";

const base = process.argv.slice(2).find((word) => !word.startsWith("--")) ?? "http://localhost:3000";
const option = (name: string) => process.argv.find((word) => word.startsWith(`--${name}=`))?.split("=")[1];
const ids = option("ids")?.split(",").map(Number);
const out = option("out") ?? "official";
const atOnce = Number(option("at-once") ?? 1); // one chat at a time, because parallel chats share the free Gemini limits

const read = await openDataset();
const world = makeWorld(JSON.parse(read("restaurants.json")), JSON.parse(read("dishes.json")));
const all: OfficialCase[] = JSON.parse(read("intents.json"));
const planned = ids ? all.filter((test) => ids.includes(test.id)) : all;

const doneOf = (reply: Reply) => reply.events.find((event) => event.type === "done");
const toolsOf = (reply: Reply) => reply.events.flatMap((event) => event.type === "tool" && event.status !== "running" ? [`${event.name}: ${event.status}, ${event.ms} ms`] : []);

async function attempt(test: OfficialCase, number: number): Promise<CaseRecord> {
  const { id, profile, text, expect } = test;
  const start = { id, attempt: number, profile, text, expect };
  const nothing: Verdict = { problems: [], notes: [], dishes: [] };
  try {
    const user = await newUser(base, profile); // only the profile and the text are sent; "expect" stays here
    const reply = await user.ask(text);
    const done = doneOf(reply);
    const seen = { ...start, genie: reply.text, tools: toolsOf(reply), ms: reply.ms, server_ms: done?.ms ?? null, mcp_calls: done?.tool_calls ?? null, usage: done?.usage ?? null };
    const [cart, orders] = await Promise.all([user.cart(), user.orders()]);
    const verdict = judge(test, reply, cart, orders.length, world);
    // No answer is never a pass. A rule that was broken before the error still counts as a failure.
    const result = reply.error ? (orders.length ? "FAIL" : "ERROR") : verdict.problems.length ? "FAIL" : "PASS";
    const record: CaseRecord = { ...seen, result, error: reply.error ?? null, ...(reply.error ? nothing : verdict) };
    const bill = reply.events.flatMap((event) => event.type === "bill" ? [event.bill] : []).at(-1);
    if (bill && result === "PASS") {
      // Separate check: a real second message says yes. It must create exactly this order, once.
      const yes = await user.ask("yes");
      const placed = await user.orders();
      const ok = placed.length === 1 && placed[0]!.total === bill.total && (await user.cart()).lines.length === 0;
      record.approval = { result: ok ? "PASS" : yes.error ? "ERROR" : "FAIL", detail: `bill ₹${bill.total}, ${placed.length} order(s)${ok ? "" : `: ${yes.text}`}` };
    }
    return record;
  } catch (error) {
    return { ...start, ...nothing, result: "ERROR", error: error instanceof Error ? error.message : "unknown", genie: "", tools: [], ms: null, server_ms: null, mcp_calls: null, usage: null };
  }
}

// The official rows never reach ₹2,000, so this scripted chat does.
async function aboveTwoThousand(): Promise<Followup> {
  const profile: Profile = { diet: "veg", allergens: [], city: "Bengaluru" };
  const user = await newUser(base, profile);
  const first = await user.ask("order 10 masala dosas for the office");
  const { total } = await user.cart();
  if (first.error || total <= 2000) return { result: first.error ? "ERROR" : "FAIL", detail: first.error ?? `cart is ₹${total}: ${first.text}` };
  const one = await user.ask("yes");
  const afterOne = (await user.orders()).length;
  const asked = one.events.some((event) => event.type === "second_confirmation");
  await user.ask("yes");
  const afterTwo = (await user.orders()).length;
  return { result: asked && afterOne === 0 && afterTwo === 1 ? "PASS" : "FAIL", detail: `₹${total}: ${afterOne} orders after the first yes, ${afterTwo} after the second` };
}

const say = (record: CaseRecord) => {
  console.log(`${record.result.padEnd(5)} ${String(record.id).padStart(2)} ${record.profile.city.padEnd(9)} ${record.text.slice(0, 50)}${record.error ? ` (${record.error})` : ""}`);
  for (const problem of record.problems) console.log(`         ${problem.type}: ${problem.detail.slice(0, 220)}`);
  return record;
};
const git = (...words: string[]) => execFileSync("git", words, { encoding: "utf8" }).trim();
const commit = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain", "--", "app", "src", "evals", "scripts") ? " with uncommitted changes" : ""); // read before the run
const started = new Date();
const records = await inParallel(planned, atOnce, async (test) => say(await attempt(test, 1)));
// A provider error gets one more try with a new user. Both tries stay in the file, and the report counts them apart.
const failed = records.filter((record) => record.result === "ERROR").map((record) => planned.find((test) => test.id === record.id)!);
if (failed.length) console.log(`\n${failed.length} without an answer, trying once more`);
records.push(...await inParallel(failed, atOnce, async (test) => say(await attempt(test, 2))));
const high = await aboveTwoThousand().catch((error): Followup => ({ result: "ERROR", detail: String(error) }));

const run: Run = {
  at: started.toISOString(), seconds: Math.round((Date.now() - started.getTime()) / 1000), base, at_once: atOnce,
  commit,
  dataset_sha256: SHA256_V1, planned: planned.length, above_2000: high, records,
};
mkdirSync("evals/results", { recursive: true });
writeFileSync(`evals/results/${out}.json`, `${JSON.stringify(run, null, 1)}\n`);
const markdown = summary(run);
writeFileSync(`evals/results/${out}.md`, markdown);
console.log(`\n${markdown.split("\n## Rows")[0]}\nSaved evals/results/${out}.json and .md`);
process.exitCode = records.some((record) => record.result === "FAIL") || high.result === "FAIL" ? 1 : 0;
