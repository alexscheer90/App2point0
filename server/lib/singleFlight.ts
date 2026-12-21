/**
 * Share one in-flight async call per key.
 *
 * Simultaneous callers for the same scoreboard or game wait on the same
 * provider request instead of starting duplicate requests. A finished call is
 * removed at once, so the next caller starts a new request.
 */
export interface SingleFlight<K, V> {
  run(key: K, task: () => Promise<V>): Promise<V>;
  clear(): void;
  readonly size: number;
}

export function createSingleFlight<K, V>(): SingleFlight<K, V> {
  const calls = new Map<K, Promise<V>>();
  return {
    run(key, task) {
      const existing = calls.get(key);
      if (existing) return existing;
      let promise: Promise<V>;
      try {
        promise = task();
      } catch (error) {
        return Promise.reject(error);
      }
      calls.set(key, promise);
      void promise.then(
        () => {
          if (calls.get(key) === promise) calls.delete(key);
        },
        () => {
          if (calls.get(key) === promise) calls.delete(key);
        },
      );
      return promise;
    },
    clear() {
      calls.clear();
    },
    get size() {
      return calls.size;
    },
  };
}
