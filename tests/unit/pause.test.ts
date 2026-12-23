import { expect, it } from "vitest";
import { createPause } from "../../src/backend/agent/pause.ts";

it("pauses after two failures in a row, tries again later, and recovers", () => {
  let time = 1000;
  const pause = createPause(2, 60, () => time);
  pause.failed();
  pause.worked();
  pause.failed();
  expect(pause.active()).toBe(false); // one failure alone is normal
  pause.failed();
  expect(pause.active()).toBe(true);
  time += 60;
  expect(pause.active()).toBe(false);
  pause.failed();
  expect(pause.active()).toBe(true); // still broken
  time += 60;
  pause.worked();
  pause.failed();
  expect(pause.active()).toBe(false);
});
