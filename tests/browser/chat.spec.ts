import { expect, type Page, test } from "@playwright/test";

// Uses only the paths that need no AI, so the result does not depend on Gemini's free quota.
async function startWithDosa(page: Page, baseURL: string) {
  await page.goto("/");
  await page.getByLabel(/Budget/).fill("1000");
  await page.getByRole("button", { name: "Start ordering" }).click();
  await expect(page.getByLabel("Message to Genie")).toBeVisible();
  const added = await page.request.post("/api/cart", { data: { dish_id: "D0001" }, headers: { Origin: baseURL } });
  expect(added.ok()).toBe(true);
  await page.reload();
}
const say = async (page: Page, text: string) => {
  await page.getByLabel("Message to Genie").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
};
// On a phone the cart is a sheet behind the bar with the total. On a desktop it is always open.
async function openCart(page: Page) {
  const bar = page.getByRole("button", { name: /View cart/ });
  if (await bar.isVisible()) await bar.click();
  return page.getByRole("dialog", { name: "Your cart" }).or(page.getByRole("complementary", { name: "Cart" })).filter({ visible: true });
}

test("bill, manual cart edit, closed bill, one order, live tracking, cancel", async ({ page, baseURL }) => {
  await startWithDosa(page, baseURL!);
  await say(page, "make it two");
  const approve = page.getByRole("button", { name: /Approve and place order/ });
  await expect(approve).toContainText("₹686");

  const cart = await openCart(page);
  await cart.getByRole("button", { name: /One less/ }).click();
  await expect(cart.getByText("₹343").last()).toBeVisible();
  await expect(approve).toHaveCount(0);
  await expect(page.getByText("This bill is closed.")).toHaveCount(1);
  await cart.getByRole("button", { name: "Review bill" }).click();

  await approve.dblclick(); // a double click must not order twice
  await expect(page.getByText(/Your order is placed. Total ₹343/)).toBeVisible();
  const tracking = page.getByRole("region", { name: "Order tracking" });
  await expect(tracking).toHaveCount(1);
  await expect(tracking.getByRole("listitem").filter({ hasText: "Order placed" })).toHaveAttribute("aria-current", "step");
  await expect(tracking.getByRole("listitem").filter({ hasText: "Restaurant accepted" })).toHaveAttribute("aria-current", "step", { timeout: 25_000 });

  await page.reload(); // the chat and the order must survive a refresh
  await tracking.getByRole("button", { name: "Cancel order" }).click();
  await tracking.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(tracking).toContainText("Cancelled at");
});

test("the page fits the screen and the cart opens from the keyboard", async ({ page, baseURL }) => {
  await startWithDosa(page, baseURL!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const bar = page.getByRole("button", { name: /View cart/ });
  if (!(await bar.isVisible())) return; // desktop has no sheet
  await bar.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Your cart" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bar).toBeFocused();
});

test("spoken words wait in the box until the person sends them", async ({ page, baseURL }) => {
  // A pretend microphone, because a test computer has none.
  await page.addInitScript(() => {
    class Speech { onresult?: (event: object) => void; onend?: () => void; abort() {} start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: "yes place the order" }]] }); this.onend?.(); }, 100); } }
    Object.assign(window, { SpeechRecognition: Speech, webkitSpeechRecognition: Speech });
  });
  await startWithDosa(page, baseURL!);
  await say(page, "place the order");
  await expect(page.getByRole("button", { name: /Approve and place order/ })).toBeVisible();
  await page.getByRole("button", { name: "Speak your message" }).click();
  await expect(page.getByLabel("Message to Genie")).toHaveValue("yes place the order");
  await expect(page.getByText(/Your order is placed/)).toHaveCount(0);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Your order is placed/)).toBeVisible();
});

test("tracking comes back after the server fails for a moment", async ({ page, baseURL }) => {
  let failures = 2;
  await page.route("**/api/orders/*/events", (route) => failures-- > 0 ? route.fulfill({ status: 503, body: "{}" }) : route.continue());
  await startWithDosa(page, baseURL!);
  await say(page, "place the order");
  await page.getByRole("button", { name: /Approve and place order/ }).click();
  await expect(page.getByRole("region", { name: "Order tracking" }).getByRole("listitem").filter({ hasText: "Order placed" })).toContainText(/\d+:\d+/, { timeout: 20_000 });
  expect(failures).toBeLessThan(0); // both failures really happened
});
