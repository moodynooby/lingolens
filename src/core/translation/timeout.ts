/**
 * Resolve with `promise`, or reject with `makeError()` after `ms`.
 *
 * The losing promise may still settle later; it is marked handled so a
 * provider retry loop cannot surface as an unhandled rejection.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  makeError: () => Error,
): Promise<T> {
  promise.catch(() => {});

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(makeError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
