import { afterEach, expect, it, vi } from "vitest";
import { defineComponent, h, reactive } from "vue";
import { FakeDocument, FakeInput } from "@specs/fake-input";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/web/i18n";
import type { WidgetManager } from "@/web/overlay/interfaces";
import type { ImageStripWidget } from "@/web/overlay/widgets";
import WidgetImageStrip from "@/web/overlay/WidgetImageStrip.vue";

// Stands in for the window of a widget while the user edits it
vi.mock("@/web/overlay/Widget.vue", () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.({ isEditing: true }),
  }),
}));

// The real list needs the browser's page
vi.mock("vuedraggable", () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.footer?.(),
  }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

function strip(wmId: number): ImageStripWidget {
  return {
    wmId,
    wmType: "image-strip",
    wmTitle: "",
    wmWants: "show",
    wmZorder: 1,
    wmFlags: ["invisible-on-blur"],
    anchor: { pos: "tc", x: 50, y: 10 },
    images: [],
  };
}

it("adds a picked image to the strip whose button was clicked, with two strips in edit mode", async () => {
  vi.stubGlobal("document", new FakeDocument());
  setupTests();
  const strips = [reactive(strip(4)), reactive(strip(7))];
  const app = createApp(() =>
    strips.map((config) => h(WidgetImageStrip, { config })),
  );
  app.use(await init("en"));
  app.provide<Partial<WidgetManager>>("wm", {});
  const body = fakeNode("body");
  app.mount(body);

  const labels = descendants(body).filter((node) => node.tag === "label");
  expect(labels).toHaveLength(2);
  for (const [index, label] of labels.entries()) {
    // A label opens the first field of the page with its id
    const field = descendants(body).find(
      (node) => node instanceof FakeInput && node.props.id === label.props.for,
    );
    await (present(field) as FakeInput).pick(
      new File(["image"], `map-${index}.png`),
    );
  }

  await vi.waitFor(() => {
    expect(strips.map(({ images }) => images)).toEqual([
      [{ id: 1, url: "map-0.png" }],
      [{ id: 1, url: "map-1.png" }],
    ]);
  });
  app.unmount();
});
