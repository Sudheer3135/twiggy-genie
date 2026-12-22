import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a new visitor can create an account, save a profile and log out", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Email").fill(`test-${randomUUID()}@example.com`);
  await page.getByLabel(/Password/).fill(randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();

  await page.getByLabel("Diet").selectOption("jain");
  await page.getByLabel("City").selectOption("Pune");
  await page.getByLabel(/Allergies/).fill("moongfali");
  await page.getByLabel(/Budget/).fill("400");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText("Profile saved.");

  await page.reload();
  await page.getByText("Pune · jain").click();
  await expect(page.getByLabel("City")).toHaveValue("Pune");
  await expect(page.getByLabel(/Allergies/)).toHaveValue("peanut");

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
});
