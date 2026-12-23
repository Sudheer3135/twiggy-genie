import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a visitor starts a demo, edits the profile and starts fresh", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Jain", { exact: true }).click();
  await page.getByText("peanut", { exact: true }).click();
  await page.getByLabel("City").selectOption("Pune");
  await page.getByLabel(/Budget/).fill("400");
  await page.getByRole("button", { name: "Start ordering" }).click();

  const chips = page.getByRole("button", { name: /Edit food profile/ });
  await expect(chips).toContainText("Jain");
  await expect(chips).toContainText("No peanut");
  await page.reload();
  await chips.click();
  const sheet = page.getByRole("dialog", { name: "Food profile" });
  await expect(sheet.getByRole("combobox", { name: "City" })).toHaveValue("Pune");
  await sheet.getByLabel(/Budget/).fill("650");
  await sheet.getByRole("button", { name: "Save profile" }).click();
  await expect(chips).toContainText("₹650");

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Start a fresh demo" }).click();
  await expect(page.getByRole("heading", { name: "What can you eat?" })).toBeVisible();
});

test("an account can be created, left and opened again", async ({ page }) => {
  const [email, password] = [`test-${randomUUID()}@example.com`, randomUUID()];
  const account = page.getByRole("dialog", { name: "Account" });
  await page.goto("/");
  await page.getByRole("button", { name: "Log in" }).click();
  await account.getByLabel("Email").fill(email);
  await account.getByLabel("Password").fill(password);
  await account.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Start ordering" }).click();
  await page.getByRole("button", { name: "Account" }).click();
  await account.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("button", { name: "Log in" }).click();
  await account.getByLabel("Email").fill(email);
  await account.getByLabel("Password").fill("a wrong password");
  await account.getByRole("button", { name: "Log in" }).click();
  await expect(account.getByRole("alert")).toHaveText("Email or password is not correct.");
  await account.getByLabel("Password").fill(password);
  await account.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: /Edit food profile/ })).toBeVisible();
});
