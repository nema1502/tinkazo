/** Cuando la página no tiene nada que hacer. Una que nunca para sigue igual, de a poco. */
export const enReposo = (f: () => void): void => {
  const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout?: number }) => number };
  if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(f, { timeout: 400 });
  else setTimeout(f, 40);
};
