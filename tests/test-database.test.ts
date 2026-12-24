import { describe, expect, it } from "vitest";

import { assertTestDatabase } from "@/lib/test-database";

describe("test database guard", () => {
  it.each([
    "postgresql://postgres@127.0.0.1:55432/engineerious_test",
    "postgresql://postgres:postgres@localhost:5432/engineerious_test",
    "postgresql://postgres@[::1]/engineerious_test",
  ])("accepts %s", (url) => expect(assertTestDatabase(url)).toBe(url));

  it.each([
    [undefined, "not set"],
    ["", "not set"],
    ["nonsense", "not a valid URL"],
    ["postgresql://u:p@ep-x.us-east-1.aws.neon.tech/engineerious_test", "this machine"],
    ["postgresql://u:p@localhost.example.com/engineerious_test", "this machine"],
    ["postgresql://u@localhost/x_test?host=db.example.com", "this machine"],
    ["postgresql://u@localhost/engineerious", "_test"],
    ["postgresql://u@localhost/", "_test"],
  ])("rejects %s without echoing credentials", (url, message) => {
    expect(() => assertTestDatabase(url)).toThrow(message);
  });
});
