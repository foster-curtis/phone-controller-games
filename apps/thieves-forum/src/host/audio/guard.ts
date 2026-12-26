// Sound is decoration (SPEC §12.8): a throwing audio call is caught here, so it can't stop the sim step, the
// TV's render or a message to a phone that comes after it. Each kind of failure is logged once, not per
// frame.

/** Wraps `fn` so it never throws; returns `fallback` when it would have. */
export type Guard = <A extends unknown[], R>(
  kind: string,
  fn: (...args: A) => R,
  fallback: R,
) => (...args: A) => R;

export interface Failures {
  readonly guard: Guard;
  /** Logs `error` unless this kind has been logged already. */
  report(kind: string, error: unknown): void;
}

export function createFailures(): Failures {
  const logged = new Set<string>();
  const report = (kind: string, error: unknown): void => {
    if (logged.has(kind)) return;
    logged.add(kind);
    console.error(`Thieves' Forum: sound failed (${kind})`, error);
  };
  return {
    report,
    guard:
      (kind, fn, fallback) =>
      (...args) => {
        try {
          return fn(...args);
        } catch (e) {
          report(kind, e);
          return fallback;
        }
      },
  };
}
