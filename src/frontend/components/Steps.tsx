import type { Tool } from "../hooks/useChat.ts";

const LABELS: Record<string, [running: string, done: string]> = {
  view_cart: ["Checking your cart", "Checked your cart"], search_restaurants: ["Searching dishes", "Searched dishes"],
  get_menu: ["Reading the menu", "Read the menu"], add_to_cart: ["Changing your cart", "Changed your cart"],
  preview_order: ["Preparing your bill", "Prepared your bill"], place_order: ["Placing your order", "Sent your approval"],
  track_order: ["Checking your order", "Checked your order"], cancel_order: ["Cancelling your order", "Asked to cancel"],
};
const label = (tool: Tool) => LABELS[tool.name]?.[tool.status === "running" ? 0 : 1] ?? tool.name;
const outcome = { ok: "", refused: "Not allowed: ", failed: "Failed: ", running: "" };

// What Genie really did, with time and result. One line while working, a list to open afterwards.
export function Steps({ tools, working, slow }: { tools: Tool[]; working: boolean; slow: boolean }) {
  const latest = tools.at(-1);
  if (working) {
    return (
      <p className="flex items-center gap-2 text-soft">
        <span aria-hidden="true" className="size-2 animate-pulse-dot rounded-full bg-saffron-deep" />
        {latest?.status === "running" ? label(latest) : slow ? "Still working. The AI is slow right now, your cart is safe" : "Thinking"}…
      </p>
    );
  }
  if (tools.length === 0) return null;
  const total = tools.reduce((sum, tool) => sum + (tool.ms ?? 0), 0);
  const names = [...new Set(tools.map(label))].map((name, index) => index ? name.toLowerCase() : name).join(", ");
  return (
    <details className="text-sm text-soft">
      <summary className="w-fit rounded-md py-1 underline decoration-line underline-offset-4 hover:decoration-ink">{names} ({total < 1000 ? `${total} ms` : `${(total / 1000).toFixed(1)} s`})</summary>
      <ol aria-label="What Genie did" className="mt-1 space-y-1 border-t border-line pt-2">
        {tools.map((tool) => (
          <li key={tool.id} className="flex justify-between gap-4">
            <span className="min-w-0"><span className="font-semibold text-ink">{label(tool)}. </span>{outcome[tool.status]}{tool.summary}</span>
            <span className="shrink-0 tabular-nums">{tool.ms} ms</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
