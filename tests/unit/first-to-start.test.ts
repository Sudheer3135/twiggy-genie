import { setTimeout as sleep } from "node:timers/promises";
import { expect, test, vi } from "vitest";
import { firstToStart } from "../../src/backend/agent/gemini.ts";

const speaker = (name: string, startsAfter: number) => vi.fn(async (stop: AbortSignal, onStart: () => void) => {
  await sleep(startsAfter, undefined, { signal: stop });
  onStart();
  await sleep(20, undefined, { signal: stop });
  return name;
});

test("a quick main model is used alone", async () => {
  const backup = speaker("backup", 1);
  expect(await firstToStart([speaker("main", 5), backup], 60)).toBe("main");
  await sleep(80);
  expect(backup).not.toHaveBeenCalled();
});

test("a silent main model loses to the backup and is stopped", async () => {
  const main = speaker("main", 500);
  expect(await firstToStart([main, speaker("backup", 5)], 30)).toBe("backup");
  expect(main.mock.calls[0]![0].aborted).toBe(true);
});

test("a slow main model may still win after the backup started", async () => {
  expect(await firstToStart([speaker("main", 50), speaker("backup", 300)], 20)).toBe("main");
});

test("a failed main model starts the backup at once, and two failures are reported", async () => {
  const broken = async () => { throw new Error("503"); };
  const start = performance.now();
  expect(await firstToStart([broken, speaker("backup", 1)], 5_000)).toBe("backup");
  expect(performance.now() - start).toBeLessThan(1_000);
  await expect(firstToStart([broken, broken], 10)).rejects.toThrow();
});
