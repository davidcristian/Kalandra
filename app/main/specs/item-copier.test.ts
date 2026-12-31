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
let canMove: boolean;
let moveFailure: Error | null;
let lines: string[];
let copy: () => Promise<string | null>;

const ask = async (id: string, at: typeof cursor | null = null) => {
  await server.emit("OVERLAY->MAIN::copy-item", { id, at });
};
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
};

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  steps = [];
  isGameActive = true;
  canMove = true;
  moveFailure = null;
  lines = [];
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
      move: async ({ x, y }) => {
        steps.push(`move ${x},${y}`);
        if (moveFailure) throw moveFailure;
        if (canMove) Object.assign(cursor, { x, y });
        return canMove;
      },
    },
    { write: (line) => lines.push(line) },
  );
});

describe("ItemCopier", () => {
  it("gives the game the focus and time to see the cursor, copies once and gives the focus back", async () => {
    await ask("a");
    await wait(HOVER_MS - 1);
    expect(steps).toEqual(["game"]);
    await wait(1);

    expect(steps).toEqual(["game", "copy", "overlay"]);
    expect(server.sent).toEqual([
      {
        name: "MAIN->OVERLAY::item-copied",
        payload: {
          id: "a",
          text: "an item",
          area: { left: 10, top: 20, right: 10, bottom: 20 },
        },
      },
    ]);
  });

  it("says where the mouse went during the copy, also when it came back", async () => {
    copy = async () => {
      cursor.y = 26;
      return "another item";
    };
    await ask("a");
    await wait(HOVER_MS / 2);
    cursor.x = 4;
    await wait(HOVER_MS / 4);
    cursor.x = 13;
    await wait(HOVER_MS / 4);

    expect(server.sent[0].payload).toMatchObject({
      area: { left: 4, top: 20, right: 13, bottom: 26 },
    });
  });

  it("stops following the mouse after the copy", async () => {
    await ask("a");
    await wait(HOVER_MS);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("puts the mouse on the item that a controller selected, once the game has the focus and before it follows the mouse", async () => {
    await ask("a", { x: 300, y: 400 });
    await wait(HOVER_MS);

    expect(steps).toEqual([
      "game",
      "move 296,396",
      "move 300,400",
      "copy",
      "overlay",
    ]);
    expect(server.sent[0].payload).toEqual({
      id: "a",
      text: "an item",
      area: { left: 300, top: 400, right: 300, bottom: 400 },
    });
  });

  it("copies nothing when it cannot put the mouse on the item", async () => {
    canMove = false;
    await ask("a", { x: 300, y: 400 });
    await wait(HOVER_MS);

    expect(steps).toEqual(["game", "move 296,396", "overlay"]);
    expect(server.sent[0].payload).toMatchObject({ text: null });
  });

  it("copies one item after another", async () => {
    await ask("a");
    await ask("b");
    await wait(HOVER_MS);
    expect(steps).toEqual(["game", "copy", "overlay", "game"]);
    await wait(HOVER_MS);
    expect(server.sent.map((event) => event.payload)).toMatchObject([
      { id: "a" },
      { id: "b" },
    ]);
  });

  it("logs an error of the mouse, sends no text for that item, and copies the next one", async () => {
    moveFailure = new Error("no screen");
    await ask("a", { x: 300, y: 400 });
    await wait(0);

    expect(steps).toEqual(["game", "move 296,396", "overlay"]);
    expect(server.sent.map((event) => event.payload)).toEqual([
      { id: "a", text: null, area: { left: 0, top: 0, right: 0, bottom: 0 } },
    ]);
    expect(lines).toEqual([
      "error [ItemCopier] Cannot copy an item: no screen",
    ]);

    moveFailure = null;
    await ask("b", { x: 300, y: 400 });
    await wait(HOVER_MS);

    expect(server.sent[1].payload).toMatchObject({ id: "b", text: "an item" });
    expect(lines).toHaveLength(1);
  });

  it("gives the focus back and stops following the mouse after an error in the copy", async () => {
    copy = async () => {
      throw new Error("access denied");
    };
    await ask("a");
    await wait(HOVER_MS);

    expect(steps).toEqual(["game", "overlay"]);
    expect(vi.getTimerCount()).toBe(0);
    expect(server.sent[0].payload).toMatchObject({ id: "a", text: null });
  });

  it("presses no key while the game cannot get the focus, and says that it copied nothing", async () => {
    isGameActive = false;
    await ask("a");
    await wait(HOVER_MS);

    expect(steps).toEqual(["game", "overlay"]);
    expect(server.sent[0].payload).toMatchObject({ id: "a", text: null });
  });
});
