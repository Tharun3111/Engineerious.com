/** Anything can be thrown, not only an Error. This always gives text to log or show. */
export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
