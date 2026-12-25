// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.path, useRouter: () => ({ push: vi.fn() }) }));

import { Nav } from "@/components/Nav";

beforeEach(() => {
  m.path = "/";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("has one search panel, and the page scrolls again after it closes", async () => {
  render(<Nav />);
  expect(screen.getAllByRole("button", { name: "Search Engineerious" })).toHaveLength(1);
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  await act(async () => undefined);
  expect(fetch).toHaveBeenCalledOnce();
  expect(document.body.style.overflow).toBe("hidden");
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(document.body.style.overflow).toBe(""));
});
