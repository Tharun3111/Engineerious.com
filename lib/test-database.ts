const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Returns the URL only when it is unmistakably a local test database. */
export function assertTestDatabase(value: string | undefined): string {
  if (!value) throw new Error("TEST_DATABASE_URL is not set");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL");
  }
  // A `host` query parameter overrides the URL host in node-postgres.
  if (!LOCAL_HOSTS.has(url.hostname) || url.searchParams.has("host")) {
    throw new Error("TEST_DATABASE_URL must point at this machine");
  }
  if (!url.pathname.endsWith("_test")) {
    throw new Error('TEST_DATABASE_URL database name must end in "_test"');
  }
  return value;
}
