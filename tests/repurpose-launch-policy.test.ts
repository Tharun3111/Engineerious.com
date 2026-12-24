import { describe, expect, it } from "vitest";

import {
  isCopyReadyPlatform,
  resolveLaunchPlatforms,
} from "@/lib/repurpose/launch-policy";

describe("launch distribution policy", () => {
  it("defaults to LinkedIn, X, and Instagram", () => {
    expect(resolveLaunchPlatforms()).toEqual(["linkedin", "x", "instagram"]);
  });

  it("accepts an explicit subset of launch platforms", () => {
    expect(resolveLaunchPlatforms(["linkedin"])).toEqual(["linkedin"]);
    expect(resolveLaunchPlatforms(["instagram"])).toEqual(["instagram"]);
    expect(resolveLaunchPlatforms(["x"])).toEqual(["x"]);
  });

  it("rejects deferred platforms", () => {
    expect(() => resolveLaunchPlatforms(["youtube"])).toThrow(
      "Only linkedin, x, instagram drafts are enabled for the launch.",
    );
  });

  it("rejects a mixed request containing any deferred platform", () => {
    expect(() => resolveLaunchPlatforms(["linkedin", "facebook"])).toThrow(
      "Only linkedin, x, instagram drafts are enabled for the launch.",
    );
  });

  it("marks launch platforms as copy-ready, everything else not", () => {
    expect(isCopyReadyPlatform("linkedin")).toBe(true);
    expect(isCopyReadyPlatform("instagram")).toBe(true);
    expect(isCopyReadyPlatform("facebook")).toBe(false);
    expect(isCopyReadyPlatform("x")).toBe(true);
    expect(isCopyReadyPlatform("youtube")).toBe(false);
  });
});
