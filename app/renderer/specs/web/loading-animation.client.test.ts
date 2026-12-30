import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FunctionalComponent, nextTick, shallowRef } from "vue";
import type { ConfigProblem } from "@ipc/config-problem";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import type { Config } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import LoadingAnimation from "@/web/overlay/LoadingAnimation.vue";

// The fake page has no CSS classes for the animation of the banner
vi.mock("vue", async (importOriginal) => {
  const Transition: FunctionalComponent = (_, { slots }) => slots.default?.();
  return { ...(await importOriginal<typeof import("vue")>()), Transition };
});

const FILE = "C:\\settings\\config.json";
const BACKUP = "C:\\settings\\config-broken-1.json";

describe("LoadingAnimation.vue", () => {
  let attach: () => void;
  let unmount: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    setupFetchMock();
    const listeners: Array<(payload: undefined) => void> = [];
    vi.mocked(Host.onEvent).mockImplementation((_, listener) => {
      listeners.push(listener as (payload: undefined) => void);
      return new AbortController();
    });
    attach = () => {
      for (const listener of listeners) listener(undefined);
    };
    setupTests({ showAttachNotification: false });
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Mounts the banner after main sent this problem, attaches the overlay, and returns a function that reads its texts. */
  async function textsFor(
    problem: ConfigProblem | null,
    language: Config["language"] = "en",
  ): Promise<() => string[]> {
    Object.assign(Host, { configProblem: shallowRef(problem) });
    const app = createApp(LoadingAnimation);
    app.use(await init(language));
    const body = fakeNode("body");
    app.mount(body);
    unmount = () => app.unmount();
    attach();
    await nextTick();
    return () => descendants(body).map((node) => node.text);
  }

  it.each<[Config["language"], string]>([
    [
      "en",
      `Your settings file ${FILE} was not valid. Kalandra kept it as ${BACKUP} and started with the default settings.`,
    ],
    [
      "de",
      `Deine Einstellungsdatei ${FILE} war ungültig. Kalandra hat sie als ${BACKUP} gesichert und mit den Standardeinstellungen gestartet.`,
    ],
  ])(
    "names the copy of a settings file that main moved aside, in %s, for 20 seconds",
    async (language, text) => {
      const texts = await textsFor(
        { reason: "no-config", file: FILE, backup: BACKUP },
        language,
      );
      expect(texts()).toContain(text);

      await vi.advanceTimersByTimeAsync(19_000);
      expect(texts()).toContain(text);
      await vi.advanceTimersByTimeAsync(1000);
      expect(texts()).not.toContain(text);
    },
  );

  it("shows nothing without a problem while the notification is off", async () => {
    const texts = await textsFor(null);
    expect(texts()).not.toContain("Kalandra");
  });
});
