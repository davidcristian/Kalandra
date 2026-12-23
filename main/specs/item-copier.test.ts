import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOVER_MS, ItemCopier } from "../src/windowing/ItemCopier";
import { FakeServer } from "./fake-server";

const cursor = vi.hoisted(() => ({ x: 0, y: 0 }));
vi.mock("electron", () => ({
  screen: { getCursorScreenPoint: () => ({ ...cursor }) },
}));

let server: FakeServer;
let steps: string[];
let isGameActive: boolean;
let copy: () => Promise<string | null>;
let prepared: number;

const ask = async (id: string) => {
  await server.emit("OVERLAY->MAIN::copy-item", { id });
};
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
};

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  steps = [];
  isGameActive = true;
  prepared = 0;
  Object.assign(cursor, { x: 10, y: 20 });
  copy = async () => {
    steps.push("copy");
    return "an item";
  };
  // eslint-disable-next-line no-new -- the instance listens to the page's messages from its constructor
  new ItemCopier(
    server,
    {
      focusGameFor: () => {
        steps.push("game");
        return isGameActive;
      },
      assertOverlayActive: () => steps.push("overlay"),
    },
    async () => await copy(),
    {
      prepare: () => (prepared += 1),
      hold: async () => {
        steps.push("hold");
      },
      free: async () => {
        steps.push("free");
      },
    },
  );
});

describe("ItemCopier", () => {
  it("holds the mouse while the game has the focus and time to see it, and copies once", async () => {
    await ask("a");
    await wait(HOVER_MS - 1);
    expect(steps).toEqual(["hold", "game"]);
    await wait(1);

    expect(steps).toEqual(["hold", "game", "copy", "free", "overlay"]);
    expect(server.sent).toEqual([
      {
        name: "MAIN->OVERLAY::item-copied",
        payload: { id: "a", text: "an item", x: 10, y: 20 },
      },
    ]);
  });

  it.each([
    [
      "before the copy",
      () => {
        cursor.x = 11;
      },
      () => {},
    ],
    [
      "during the copy",
      () => {},
      () => {
        cursor.y = 21;
      },
    ],
  ])(
    "drops the text when the mouse moved %s, since it can be another item's",
    async (_, before, during) => {
      copy = async () => {
        during();
        return "another item";
      };
      await ask("a");
      before();
      await wait(HOVER_MS);

      expect(server.sent[0].payload).toEqual({
        id: "a",
        text: null,
        x: 10,
        y: 20,
      });
    },
  );

  it("prepares to hold the mouse when the pricing mode takes the focus", async () => {
    await server.emit("OVERLAY->MAIN::focus-overlay", undefined);
    expect(prepared).toBe(1);
  });

  it("copies one item after another", async () => {
    await ask("a");
    await ask("b");
    await wait(HOVER_MS);
    expect(steps.slice(5)).toEqual(["hold", "game"]);
    await wait(HOVER_MS);
    expect(server.sent.map((event) => event.payload)).toMatchObject([
      { id: "a" },
      { id: "b" },
    ]);
  });

  it("presses no key while the game cannot get the focus, and says that it copied nothing", async () => {
    isGameActive = false;
    await ask("a");
    await wait(HOVER_MS);

    expect(steps).toEqual(["hold", "game", "free", "overlay"]);
    expect(server.sent[0].payload).toMatchObject({ id: "a", text: null });
  });
});
