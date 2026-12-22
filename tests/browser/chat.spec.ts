import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// Uses only the paths that need no AI, so the result does not depend on Gemini's free quota.
test("bill, manual cart edit, stale approval, then one order", async ({ page, baseURL }) => {
  await page.goto("/");
  await page.getByLabel("Email").fill(`test-${randomUUID()}@example.com`);
  await page.getByLabel(/Password/).fill(randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
  const added = await page.request.post("/api/cart", { data: { dish_id: "D0001" }, headers: { Origin: baseURL! } });
  expect(added.ok()).toBe(true);
  await page.reload();

  const cart = page.getByRole("region", { name: "Cart" });
  const say = async (text: string) => {
    await page.getByLabel("Message to Genie").fill(text);
    await page.getByRole("button", { name: "Send" }).click();
  };
  await say("make it two");
  await expect(cart).toContainText("₹686");
  const approve = page.getByRole("button", { name: "Approve and place order" });
  await expect(approve).toBeEnabled();

  await page.getByRole("button", { name: /One less/ }).click();
  await expect(cart).toContainText("₹343");
  await expect(approve).toBeDisabled();

  await say("place the order");
  await expect(approve).toHaveCount(2);
  await expect(approve.first()).toBeDisabled();
  await approve.last().click();
  await expect(page.getByText(/Your order is placed. Total ₹343/)).toBeVisible();
  await expect(cart).toContainText("Your cart is empty.");
});
