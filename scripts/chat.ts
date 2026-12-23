// Talk to Genie from the terminal, one argument per message.
// Usage: npm run chat -- [--url=https://app] [--profile='{"diet":"veg"}'] "order a dosa" "make it two" "yes"
// "yes" is sent together with the ids of the bill shown last, exactly as the website does.
import { readEvents } from "../src/shared/readEvents.ts";
import type { ChatEvent } from "../src/shared/events.ts";

const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const base = option("url") ?? "http://localhost:3000";
const profile = { diet: "veg", allergens: [], city: "Bengaluru", ...JSON.parse(option("profile") ?? "{}") };
const headers: Record<string, string> = { "Content-Type": "application/json" };

const { token } = await (await fetch(`${base}/api/eval/token`, { method: "POST", headers, body: JSON.stringify(profile) })).json() as { token: string };
headers.Authorization = `Bearer ${token}`;
let conversation_id: string | undefined;
let approval: object | undefined;

for (const message of process.argv.slice(2).filter((arg) => !arg.startsWith("--"))) {
  console.log(`\nYOU    ${message}`);
  const start = performance.now();
  const reply = await fetch(`${base}/api/chat`, { method: "POST", headers, body: JSON.stringify({ message, conversation_id, approval }) });
  if (!reply.ok) { console.log("ERROR ", reply.status, await reply.text()); break; }
  approval = undefined;
  let text = "";
  let firstText = 0;
  let chunks = 0;
  const show = (event: ChatEvent) => {
    if (event.type === "start") conversation_id = event.conversation_id;
    if (event.type === "text") { firstText ||= performance.now() - start; chunks++; text += event.text; }
    if (event.type === "tool" && event.status !== "running") console.log(`  tool ${event.name} ${event.status} ${event.ms} ms: ${event.summary}`);
    if (event.type === "suggestions") for (const { dish, why } of event.items) console.log(`  card ${dish.name}, ${dish.restaurant}, ₹${dish.price}: ${why.join("; ")}`);
    if (event.type === "bill") approval = { confirmation_id: event.bill.confirmation_id };
    if (event.type === "second_confirmation") approval = { confirmation_id: event.confirmation_id, second_confirmation_id: event.second_confirmation_id };
    if (event.type === "order") console.log(`  order ${event.order_id} ₹${event.total}`);
    if (event.type === "error") console.log(`  ERROR ${event.code}: ${event.message}`);
    if (event.type === "done") {
      console.log(`GENIE  ${text}\n  first text ${Math.round(firstText)} ms in ${chunks} chunks, total ${Math.round(performance.now() - start)} ms, `
        + `${event.tool_calls} tool calls, ${event.usage.model_calls} model calls, ${event.usage.input_tokens}+${event.usage.output_tokens} tokens ${event.usage.models.join(", ")}`);
    }
  };
  for await (const event of readEvents(reply.body!)) show(event);
}
