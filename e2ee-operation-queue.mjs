export function createE2EEOperationQueue() {
  let tail = Promise.resolve();
  let pending = 0;

  return Object.freeze({
    run(operation) {
      if (typeof operation !== "function") {
        return Promise.reject(new TypeError("E2EE queue expects an operation."));
      }
      pending += 1;
      const current = tail.catch(() => {}).then(async () => {
        try {
          return await operation();
        } finally {
          pending -= 1;
        }
      });
      tail = current.catch(() => {});
      return current;
    },

    get pending() {
      return pending;
    }
  });
}
