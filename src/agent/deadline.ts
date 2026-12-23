// The Gemini SDK can lose an abort signal after garbage collection and then wait for minutes.
// So we never wait for it alone: every wait also ends when our own signal says stop.
export function orAbort<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

export async function* eventsUntilAbort<T>(signal: AbortSignal, stream: AsyncIterable<T>): AsyncGenerator<T> {
  const events = stream[Symbol.asyncIterator]();
  try {
    while (true) {
      const { done, value } = await orAbort(signal, events.next());
      if (done) return;
      yield value;
    }
  } finally {
    void events.return?.().catch(() => {}); // close the connection, but do not wait for it
  }
}
