export function createStore(initialState) {
  let currentState = initialState;
  const listeners = new Set();

  return {
    getState() {
      return currentState;
    },
    setState(nextState) {
      currentState = nextState;
      for (const listener of listeners) listener(currentState);
      return currentState;
    },
    subscribe(listener) {
      if (typeof listener !== "function") throw new TypeError("Store listener must be a function.");
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
