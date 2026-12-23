// When Gemini's daily quota is used up, it stays silent for about 30 seconds before it says so. After a few failures in a row
// we stop asking for a short time, so people get an honest answer at once.
export function createPause(failures: number, pauseMs: number, now = Date.now) {
  let inARow = 0;
  let until = 0;
  return {
    active: () => now() < until,
    worked: () => { inARow = 0; },
    failed: () => { if (++inARow >= failures) until = now() + pauseMs; }, // after the pause, one more failure pauses again
  };
}
