import { expect, it } from "vitest";
import { describeProgress, msToNextStage } from "../../src/backend/commerce/orders.ts";

const placed = new Date("2026-12-23T10:00:00Z");
const after = (seconds: number) => new Date(placed.getTime() + seconds * 1000);

it.each([
  [-2, "PLACED", true], [0, "PLACED", true], [19, "PLACED", true], [20, "ACCEPTED", true], [60, "PREPARING", true],
  [179, "PREPARING", true], [180, "OUT_FOR_DELIVERY", false], [300, "DELIVERED", false], [90_000, "DELIVERED", false],
])("after %i seconds the order is %s", (seconds, status, canCancel) => {
  expect(describeProgress(placed, null, after(seconds))).toMatchObject({ status, can_cancel: canCancel });
});

it("knows when to look again", () => {
  const placed = "2026-12-23T10:00:00.000Z";
  const at = (seconds: number) => Date.parse(placed) + seconds * 1000;
  expect(msToNextStage(placed, "PLACED", at(5))).toBe(15_500);
  expect(msToNextStage(placed, "PREPARING", at(400))).toBe(2_000);
  expect(msToNextStage(placed, "DELIVERED", at(400))).toBeNull();
  expect(msToNextStage(placed, "CANCELLED", at(5))).toBeNull();
});

it("never moves forward after a cancellation", () => {
  const result = describeProgress(placed, after(70), after(9000));
  expect(result.timeline.map((step) => step.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "CANCELLED"]);
  expect(result.can_cancel).toBe(false);
});
