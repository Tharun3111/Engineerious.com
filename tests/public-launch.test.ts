import { describe, expect, it } from "vitest";

import {
  isClosedPublicPath,
  isDeferredPublicPath,
  isInvalidDailyDatePath,
  isInvalidModelPath,
  isInvalidStoryPath,
  isInvalidTopicPath,
  isInvalidPaperPath,
  isPublicItemType,
  shouldCloseResearchPath,
} from "@/lib/public-launch";

describe("public launch gate", () => {
  it("recognizes exact and nested deferred paths", () => {
    expect(isDeferredPublicPath("/open-source")).toBe(false);
    expect(isDeferredPublicPath("/open-source/")).toBe(false);
    expect(isDeferredPublicPath("/open-source/123")).toBe(true);
    expect(isDeferredPublicPath("/about")).toBe(false);
    // Closed and deferred are separate lists — neither leaks into the other.
    expect(isDeferredPublicPath("/news")).toBe(false);
    expect(isDeferredPublicPath("/models/123")).toBe(false);
  });

  it("recognizes exact and nested closed paths", () => {
    expect(isClosedPublicPath("/news")).toBe(false);
    expect(isClosedPublicPath("/models")).toBe(false);
    expect(isClosedPublicPath("/resources")).toBe(true);
    expect(isClosedPublicPath("/resources/eval-checklist")).toBe(true);
    expect(isClosedPublicPath("/about")).toBe(false);
    expect(isClosedPublicPath("/open-source")).toBe(false);
  });

  it("does not match a path that merely starts with a closed prefix's characters", () => {
    expect(isClosedPublicPath("/newsletter")).toBe(false);
    expect(isDeferredPublicPath("/submitted")).toBe(false);
  });

  it("closes deferred routes by default", () => {
    expect(shouldCloseResearchPath("/open-source/42")).toBe(true);
    expect(shouldCloseResearchPath("/about")).toBe(false);
  });

  it("opens deferred routes only with an explicit true value", () => {
    expect(shouldCloseResearchPath("/open-source", "true")).toBe(false);
    expect(shouldCloseResearchPath("/open-source", "false")).toBe(false);
  });

  it("keeps placeholder resources shut even when the research flag is on", () => {
    expect(shouldCloseResearchPath("/resources", "true")).toBe(true);
    expect(shouldCloseResearchPath("/resources", "false")).toBe(true);
  });

  it("accepts named model pages, and rejects retired item numbers and malformed names", () => {
    for (const valid of ["/models", "/models/", "/models/compare", "/models/gpt-6.3-astra", "/models/gpt-6.3-astra/", "/models/glm-4.6v", "/modelships/x"]) expect(isInvalidModelPath(valid), valid).toBe(false);
    for (const invalid of ["/models/1", "/models/123/", "/models/GPT-6", "/models/a/b", "/models/-a", "/models/a.", "/models/a_b", "/models/%20"]) expect(isInvalidModelPath(invalid), invalid).toBe(true);
  });

  it("lets share images through beside a valid page only", () => {
    expect([isInvalidStoryPath("/news/a-story-01234567/opengraph-image"), isInvalidModelPath("/models/gpt-9/opengraph-image"), isInvalidPaperPath("/papers/2612.00001/opengraph-image")]).toEqual([false, false, false]);
    expect([isInvalidStoryPath("/news/opengraph-image"), isInvalidStoryPath("/news/a-story-01234567/other"), isInvalidModelPath("/models/gpt-9/other"), isInvalidPaperPath("/papers/opengraph-image")]).toEqual([true, true, true, true]);
  });

  it("accepts only arXiv numbers as paper pages", () => {
    for (const valid of ["/papers", "/papers/", "/papers/2612.39766", "/papers/2612.39766/", "/papers/0704.0001", "/papersmith/x"]) expect(isInvalidPaperPath(valid), valid).toBe(false);
    for (const invalid of ["/papers/1", "/papers/2612.39766v2", "/papers/2612.39766/x", "/papers/abc", "/papers/%20"]) expect(isInvalidPaperPath(invalid), invalid).toBe(true);
  });

  it("leaves the routes the site actually publishes alone", () => {
    for (const open of ["/", "/news", "/news/a-story-0a1b2c3d", "/models", "/models/qwen", "/blog", "/blog/some-post", "/about", "/archive", "/subscribe"]) {
      expect(shouldCloseResearchPath(open, "true")).toBe(false);
      expect(shouldCloseResearchPath(open)).toBe(false);
    }
  });

  it("exposes only open-source rows, and only behind the explicit gate", () => {
    expect(isPublicItemType("oss", "true")).toBe(true);
    expect(isPublicItemType("oss", "false")).toBe(false);
    expect(isPublicItemType("oss")).toBe(false);
    expect(isPublicItemType("news", "true")).toBe(false);
    expect(isPublicItemType("model", "true")).toBe(false);
  });

  it("rejects malformed Daily date paths before a streamed page can return 200", () => {
    for (const valid of [
      "/daily",
      "/daily/",
      "/daily/2024-02-29",
      "/daily/2024-02-29/",
      "/daily/2024-02-29/opengraph-image",
      "/dailyish/not-a-date",
      "/about",
    ]) {
      expect(isInvalidDailyDatePath(valid), valid).toBe(false);
    }
    for (const invalid of [
      "/daily/not-a-date",
      "/daily/2026-02-30",
      "/daily/2026-08-25/extra",
      "/daily/2026-02-30/opengraph-image",
      "/daily/2026-08-25/opengraph-image/extra",
      "/daily/2026-8-25",
    ]) {
      expect(isInvalidDailyDatePath(invalid), invalid).toBe(true);
    }
  });

  it("accepts only story permalinks under /news", () => {
    for (const valid of ["/news", "/news/", "/news/story-0a1b2c3d", "/news/glm-5-4-weights-01234567/", "/newsletter", "/about"]) {
      expect(isInvalidStoryPath(valid), valid).toBe(false);
    }
    for (const invalid of [
      "/news/1", "/news/0a1b2c3d", "/news/story", "/news/story-0A1B2C3D", "/news/-x-0a1b2c3d", "/news/a--b-0a1b2c3d",
      "/news/story-0a1b2c3d/extra", "/news//story-0a1b2c3d", "/news/%2e%2e-0a1b2c3d",
    ]) {
      expect(isInvalidStoryPath(invalid), invalid).toBe(true);
    }
  });

  it("rejects unknown topic paths while leaving registered hubs to runtime visibility", () => {
    for (const valid of [
      "/topics",
      "/topics/",
      "/topics/rag",
      "/topics/agents/",
      "/topics/mcp",
      "/about",
    ]) {
      expect(isInvalidTopicPath(valid), valid).toBe(false);
    }
    for (const invalid of [
      "/topics/retrieval",
      "/topics/RAG",
      "/topics/rag/extra",
      "/topics//rag",
    ]) {
      expect(isInvalidTopicPath(invalid), invalid).toBe(true);
    }
  });
});
