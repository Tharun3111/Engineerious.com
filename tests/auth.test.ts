import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted((): { cronSecret?: string; adminPassword?: string } => ({}));
vi.mock("@/lib/env", () => ({ env }));

import { authorizeAdmin, authorizeCron } from "@/lib/auth";

const request = (authorization?: string, url = "https://x.dev/api") => new Request(url, { headers: authorization === undefined ? {} : { authorization } });
const basic = (value: string) => `Basic ${Buffer.from(value).toString("base64")}`;

beforeEach(() => Object.assign(env, { cronSecret: "s3cret", adminPassword: "pass:wörd" }));

describe("cron access", () => {
  it("accepts only the exact bearer secret", () => {
    expect(authorizeCron(request("Bearer s3cret"))).toEqual({ ok: true });
    for (const wrong of [undefined, "", "s3cret", "Bearer", "Bearer ", "Bearer s3cre", "Bearer s3cret1", "Bearer S3CRET", "Basic s3cret"]) {
      expect(authorizeCron(request(wrong)), String(wrong)).toEqual({ ok: false, reason: "invalid cron credentials" });
    }
  });

  it("never accepts the secret in the address, which servers log", () => {
    expect(authorizeCron(request(undefined, "https://x.dev/api?secret=s3cret"))).toMatchObject({ ok: false });
  });

  it.each([undefined, ""])("is closed when the secret is %j", (cronSecret) => {
    env.cronSecret = cronSecret;
    for (const header of [undefined, "Bearer ", "Bearer undefined"]) expect(authorizeCron(request(header))).toEqual({ ok: false, reason: "CRON_SECRET is not configured" });
  });
});

describe("admin access", () => {
  it("accepts the password as Basic with any user name, or as Bearer", () => {
    for (const good of [basic("admin:pass:wörd"), basic(":pass:wörd"), "Bearer pass:wörd"]) {
      const headers = { get: (name: string) => (name === "authorization" ? good : null) };
      expect(authorizeAdmin({ headers } as unknown as Request), good).toBe(true);
    }
  });

  it("refuses everything else", () => {
    for (const wrong of [undefined, "", basic("admin:"), basic("pass"), basic("admin:pass"), "Basic %%%", "Bearer ", "Digest x"]) expect(authorizeAdmin(request(wrong)), String(wrong)).toBe(false);
  });

  it.each([undefined, ""])("is closed when the password is %j", (adminPassword) => {
    env.adminPassword = adminPassword;
    for (const header of [undefined, "Bearer ", basic("admin:")]) expect(authorizeAdmin(request(header))).toBe(false);
  });
});
