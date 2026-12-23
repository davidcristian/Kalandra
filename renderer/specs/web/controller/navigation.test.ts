import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import { setupTests } from "@specs/vitest.setup";
import { hotkeyConfig } from "@specs/web/hotkey-config";
import type { Config } from "@/web/Config";
import { connectControllers, moveStick } from "./fake-controller";
import { type FakePage, openPage } from "./fake-page";

const [CLICK, BACK, CLEAR, UP, DOWN, LEFT, RIGHT] = [0, 1, 2, 12, 13, 14, 15];

let page: FakePage;
let config: Config;
let hold: ReturnType<typeof connectControllers>;
let sent: string[];

/** Holds a button for a moment and lets go of it. */
async function press(button: number) {
  hold([button]);
  await vi.advanceTimersByTimeAsync(50);
  hold([]);
  await vi.advanceTimersByTimeAsync(50);
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  page = openPage();
  sent = [];
  config = reactive({
    ...hotkeyConfig(),
    controller: { enabled: true, bindings: {} },
  });
  setupTests(config);
  const { Host } = await import("@/web/background/IPC");
  vi.mocked(Host.sendEvent).mockImplementation((event) => {
    sent.push(event.name);
  });
  const { startNavigation } = await import("@/web/controller/navigation");
  hold = connectControllers(1);
  startNavigation();
  await vi.advanceTimersByTimeAsync(50);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the cursor", () => {
  it("shows at the first press, and then moves", async () => {
    page.add("first", [0, 0]);
    page.add("second", [0, 40]);
    page.add("beside", [100, 0]);

    await press(CLICK);
    expect([page.cursor, page.events.includes("click first")]).toEqual([
      "first",
      false,
    ]);
    await press(DOWN);
    expect(page.cursor).toBe("second");
    await press(DOWN);
    expect(page.cursor).toBe("second");
    await press(UP);
    await press(RIGHT);
    expect(page.cursor).toBe("beside");
    await press(LEFT);
    expect(page.cursor).toBe("first");
  });

  it("starts after the close button of a window", async () => {
    page.add("close", [0, 0], { tabIndex: -1 });
    page.add("first", [0, 40]);

    await press(DOWN);
    expect(page.cursor).toBe("first");
    await press(UP);
    expect(page.cursor).toBe("close");
  });

  it("is over an element as a mouse from a click until it moves away", async () => {
    const box = page.add("box", [0, 0, 200, 30], { tagName: "DIV" });
    page.add("a", [0, 0], { parentElement: box });
    page.add("b", [100, 0], { parentElement: box });

    await press(DOWN);
    expect(page.events.splice(0)).toEqual(["mousemove a"]);
    await press(CLICK);
    expect(page.events.splice(0)).toEqual([
      "mousedown a",
      "mouseup a",
      "click a",
      "mouseenter box",
      "mouseenter a",
    ]);
    await press(RIGHT);
    expect(page.events.splice(0)).toEqual(["mouseleave a", "mousemove b"]);
    await press(CLICK);
    expect(page.events.at(-1)).toBe("mouseenter b");
  });

  it("goes to the hidden rows of a list first, and past covered and disabled buttons", async () => {
    const list = page.add("list", [0, 0, 200, 50], {
      tagName: "DIV",
      overflowY: "auto",
    });
    page.add("row 1", [0, 10], { parentElement: list });
    page.add("row 2", [0, 90], { parentElement: list });
    page.add("footer", [0, 60]);
    page.add("covered", [100, 10]);
    page.add("cover", [90, 0, 120, 45], { tagName: "DIV" });
    page.add("off", [230, 10], { disabled: true });
    page.add("far", [330, 10]);

    await press(DOWN);
    expect(page.cursor).toBe("row 1");
    await press(RIGHT);
    expect(page.cursor).toBe("far");
    await press(LEFT);
    await press(DOWN);
    expect([page.cursor, page.scrolledTo]).toEqual(["row 2", "row 2"]);
  });

  it("starts again beside the place of an element that is gone", async () => {
    page.add("top", [0, 0]);
    const search = page.add("search", [0, 100]);
    page.add("result", [0, 130]);
    await press(DOWN);
    await press(DOWN);
    expect(page.cursor).toBe("search");

    page.remove(search);
    await press(DOWN);
    expect(page.cursor).toBe("result");
  });

  it("goes away when the player moves the mouse", async () => {
    page.add("first", [0, 0]);
    expect(page.hidesMouse).toBe(false);
    await press(DOWN);
    expect(page.hidesMouse).toBe(true);
    page.dispatchEvent(new Event("mousemove"));
    expect(page.cursor).toBe("first");

    page.moveMouse(5);
    page.moveMouse(5);
    expect(page.cursor).toBe("first");

    page.moveMouse(6);
    expect([page.cursor, page.hidesMouse]).toEqual([undefined, false]);
  });
});

describe("the buttons", () => {
  it("click with the events of a mouse, at the release", async () => {
    page.add("save", [0, 0]);
    await press(DOWN);
    page.events = [];

    hold([CLICK]);
    await vi.advanceTimersByTimeAsync(50);
    expect(page.events.splice(0)).toEqual(["mousedown save"]);
    hold([]);
    await vi.advanceTimersByTimeAsync(50);
    expect(page.events).toEqual([
      "mouseup save",
      "click save",
      "mouseenter save",
    ]);
  });

  it("change a number until the change ends, and then move again", async () => {
    page.add("min", [0, 0], { tagName: "INPUT", type: "number", value: "5" });
    page.add("below", [0, 40]);
    await press(DOWN);
    await press(CLICK);
    page.events = [];

    await press(UP);
    await press(CLICK);
    expect(page.elements[0].value).toBe("6");
    expect(page.events).toEqual(["input min", "change min"]);
    expect([sent, page.activeElement]).toEqual([[], null]);
    await press(DOWN);
    expect(page.cursor).toBe("below");
  });

  it("give a text field the focus, which the back button takes away first", async () => {
    page.add("name", [0, 0], { tagName: "INPUT", type: "text" });
    await press(DOWN);
    await press(CLICK);
    expect(page.activeElement?.name).toBe("name");

    await press(BACK);
    expect([page.activeElement, sent]).toEqual([null, []]);
    await press(BACK);
    expect(sent).toEqual(["OVERLAY->MAIN::focus-game"]);
  });

  it("close an open menu before they return to the game", async () => {
    page.add("status", [0, 0]);
    await press(DOWN);
    await press(CLICK);
    page.events = [];
    page.isPopupOpen = true;

    await press(BACK);
    expect(page.events).toEqual(["mouseleave status", "mousedown body"]);
    expect(sent).toEqual([]);
    page.isPopupOpen = false;
    await press(BACK);
    expect(sent).toEqual(["OVERLAY->MAIN::focus-game"]);
  });

  it("empty a filter as the right mouse button does", async () => {
    page.add("min", [0, 0], { tagName: "INPUT", type: "number" });
    await press(DOWN);
    page.events = [];
    await press(CLEAR);
    expect(page.events).toEqual(["mousedown 2 min", "contextmenu 2 min"]);
  });

  it("scroll the list around the cursor, or else the first long one", async () => {
    const long = { tagName: "DIV", overflowY: "auto", scrollHeight: 90 };
    const first = page.add("first", [0, 100, 200, 50], long);
    const list = page.add("list", [0, 0, 200, 50], long);
    page.add("row", [0, 0], { parentElement: list });

    moveStick(1, 3);
    await vi.advanceTimersByTimeAsync(20);
    moveStick(0, 3);
    expect([first.scrollTop > 0, list.scrollTop]).toEqual([true, 0]);
    await press(DOWN);
    moveStick(1, 3);
    await vi.advanceTimersByTimeAsync(20);
    expect(list.scrollTop).toBeGreaterThan(0);
  });
});

describe("the buttons of the prices", () => {
  const LAYER = "data-controller-prices";
  let used: string[];

  async function usePrices() {
    const { pricesUse } = await import("@/web/controller/prices-use");
    used = [];
    pricesUse.value = {
      back: () => used.push("back"),
      close: () => used.push("close"),
    };
    await vi.advanceTimersByTimeAsync(50);
    return pricesUse;
  }

  function addLayer() {
    const layer = page.add("layer", [0, 0, 0, 0], { tagName: "DIV" });
    layer.setAttribute(LAYER);
    return layer;
  }

  it("are the only ones that the cursor reaches, from the first one on, until the use ends", async () => {
    page.add("menu", [0, 60]);
    const layer = addLayer();
    page.add("mode", [100, 0], { parentElement: layer });
    page.add("close", [200, 0], { parentElement: layer });
    await press(CLICK);
    const use = await usePrices();
    expect(page.cursor).toBe("mode");

    await press(RIGHT);
    expect(page.cursor).toBe("close");
    await press(LEFT);
    await press(DOWN);
    await press(LEFT);
    expect(page.cursor).toBe("mode");

    use.value = null;
    await press(LEFT);
    expect(page.cursor).toBe("menu");
  });

  it("take the back button in place of the game", async () => {
    page.add("mode", [100, 0], { parentElement: addLayer() });
    await usePrices();
    await press(BACK);
    expect([used, sent]).toEqual([["back"], []]);
  });

  it("give the cursor to the nearest one when the one under it is gone", async () => {
    const layer = addLayer();
    page.add("far", [300, 0], { parentElement: layer });
    const item = page.add("item", [0, 40], { parentElement: layer });
    page.add("near", [0, 0], { parentElement: layer });
    await usePrices();
    await press(DOWN);
    await press(LEFT);
    while (page.cursor !== "item") await press(DOWN);

    page.remove(item);
    await vi.advanceTimersByTimeAsync(50);
    expect(page.cursor).toBe("near");
  });

  it("get the click of the item around them", async () => {
    const item = page.add("item", [0, 0], {
      tagName: "DIV",
      parentElement: addLayer(),
    });
    item.setAttribute("data-controller-stop");
    const again = page.add("again", [30, 5, 20, 10], { parentElement: item });
    again.setAttribute("data-controller-click");
    await usePrices();
    expect(page.cursor).toBe("item");

    await press(CLICK);
    expect(page.events).toContain("click again");
  });

  it("keep the cursor while the game has the focus for a copy, and when main moves the mouse", async () => {
    const { startCopy, endCopy } = await import("@/web/controller/prices-use");
    page.add("item", [0, 0], { parentElement: addLayer() });
    await usePrices();
    page.moveMouse(900);
    await press(DOWN);
    startCopy({ x: 40, y: 0 });
    page.isFocused = false;
    await vi.advanceTimersByTimeAsync(200);
    page.moveMouse(41);
    endCopy();
    await vi.advanceTimersByTimeAsync(100);
    expect([page.cursor, page.hidesMouse]).toEqual(["item", true]);
    page.isFocused = true;
    await vi.advanceTimersByTimeAsync(50);
    expect(page.cursor).toBe("item");

    page.moveMouse(60);
    expect(page.cursor).toBeUndefined();
    await press(DOWN);
    page.isFocused = false;
    await vi.advanceTimersByTimeAsync(400);
    expect(page.cursor).toBeUndefined();
  });
});

describe("when the controller is not for the page", () => {
  it("works from the tick in the open Settings window, before Save", async () => {
    page.add("save", [0, 0]);
    config.controller.enabled = false;
    await nextTick();
    await press(DOWN);
    expect(page.cursor).toBeUndefined();

    const { settingsDraft } = await import("@/web/settings/draft");
    settingsDraft.open(config);
    const draft = settingsDraft.copy.value;
    if (draft) draft.controller.enabled = true;
    await nextTick();
    await vi.advanceTimersByTimeAsync(50);
    await press(DOWN);
    expect(page.cursor).toBe("save");
  });

  it.each([
    ["without the focus", () => (page.isFocused = false)],
    ["with the setting off", () => (config.controller.enabled = false)],
  ])("does nothing %s, and takes the cursor away", async (_, change) => {
    page.add("save", [0, 0]);
    await press(DOWN);
    change();
    await nextTick();
    await vi.advanceTimersByTimeAsync(50);
    expect(page.cursor).toBeUndefined();
    page.events = [];

    await press(DOWN);
    await press(CLICK);
    await press(BACK);
    expect([page.events, sent]).toEqual([[], []]);
  });

  it("does nothing with the buttons that a field of the settings waits for", async () => {
    page.add("save", [0, 0]);
    const { recordPress } = await import("@/web/controller/buttons");
    recordPress(() => {});
    await press(DOWN);
    expect(page.cursor).toBeUndefined();
    await press(DOWN);
    expect(page.cursor).toBe("save");
  });
});
