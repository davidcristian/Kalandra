import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EffectScope, effectScope, nextTick, shallowRef } from "vue";
import { mouse } from "@specs/fake-mouse";
import { present } from "@specs/present";
import { useMovablePanel } from "@/web/settings/movable-panel";

const VIEW = { width: 1920, height: 1080 };

function element(top: number, height: number) {
  const box: Partial<HTMLElement> = {
    offsetLeft: 560,
    offsetTop: top,
    offsetWidth: 800,
    offsetHeight: height,
  };
  return box as HTMLElement;
}

describe("useMovablePanel", () => {
  let page: EventTarget;
  let scope: EffectScope;
  const view = shallowRef(VIEW);
  const isShown = shallowRef(true);

  beforeEach(() => {
    vi.useFakeTimers();
    page = new EventTarget();
    vi.stubGlobal("document", page);
    scope = effectScope();
    view.value = VIEW;
    isShown.value = true;
  });

  afterEach(() => {
    scope.stop();
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function movable(credits: HTMLElement | null = element(680, 100)) {
    const window = shallowRef(element(0, 648));
    const below = shallowRef(credits);
    const panel = present(
      scope.run(() =>
        useMovablePanel(window, below, view, () => isShown.value),
      ),
    );
    return {
      translate: panel.translate,
      drag(from: [number, number], to: [number, number]) {
        panel.startMove(mouse("mousedown", ...from));
        page.dispatchEvent(mouse("mousemove", ...to));
        page.dispatchEvent(mouse("mouseup", ...to));
      },
    };
  }

  it("starts a second drag from where the first one ended", () => {
    const { translate, drag } = movable();
    expect(translate.value).toBeUndefined();

    drag([900, 10], [950, 110]);
    expect(translate.value).toBe("50px 100px");

    drag([950, 110], [940, 130]);
    expect(translate.value).toBe("40px 120px");
  });

  it("brings the window and the parts below it back into view when the screen changes size", async () => {
    const { translate, drag } = movable();
    drag([900, 10], [2100, 900]);
    expect(translate.value).toBe("1200px 890px");

    view.value = { ...VIEW };
    await nextTick();
    expect(translate.value).toBe("1200px 890px");

    view.value = { width: 1800, height: 1000 };
    await nextTick();
    expect(translate.value).toBe("440px 220px");
  });

  it("brings the window alone back into view when nothing is below it", async () => {
    const { translate, drag } = movable(null);
    drag([900, 10], [2100, 900]);

    view.value = { width: 1800, height: 1000 };
    await nextTick();
    expect(translate.value).toBe("440px 352px");
  });

  it("waits until the window shows after a change of the screen while it was hidden", async () => {
    const { translate, drag } = movable();
    drag([900, 10], [2100, 900]);

    isShown.value = false;
    view.value = { width: 1800, height: 1000 };
    await nextTick();
    expect(translate.value).toBe("1200px 890px");

    isShown.value = true;
    await nextTick();
    expect(translate.value).toBe("440px 220px");
  });
});
