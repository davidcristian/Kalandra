import { afterEach, expect, it, vi } from "vitest";

// These two look for the browser's page while they load
vi.mock("vuedraggable", () => ({ default: {} }));
vi.mock("vue3-apexcharts", () => ({ default: {} }));

afterEach(() => {
  vi.unstubAllGlobals();
});

// The config and the widgets import each other, so an import in another order can read a value before it exists
it("loads the page's modules in the order of main.ts", async () => {
  vi.resetModules();
  vi.doUnmock("@/web/Config");
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());

  const { default: app } = await import("@/web/App.vue");

  expect(app).toBeDefined();
}, 30_000);
