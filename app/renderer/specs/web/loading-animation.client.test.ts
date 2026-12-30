import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FunctionalComponent, nextTick, shallowRef } from "vue";
import { type AccountState, SIGNED_OUT } from "@ipc/account";
import type { ConfigProblem } from "@ipc/config-problem";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import {
  priceCheckWidgetMock,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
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
const READY = "Is ready and running in background";
const CHANGED =
  "Kalandra's terms or privacy policy have changed. The price cache is paused until you accept them under Settings, Estimated value.";

const signedIn = (mustAnswer: boolean): AccountState => ({
  status: "signed-in",
  account: { number: 1, role: "Regular", mustAnswer, sharing: false },
});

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
    Object.assign(Host, { account: { value: SIGNED_OUT } });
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

  describe("after the website's terms or privacy policy changed", () => {
    const account = shallowRef<AccountState>(SIGNED_OUT);

    /** Attaches the overlay with this state of the account and these settings, and returns a function that reads the texts. */
    async function start(state: AccountState, savedPrices = true, isOn = true) {
      setupTests({
        showAttachNotification: isOn,
        widgets: [priceCheckWidgetMock({ savedPrices })],
      });
      account.value = state;
      Object.assign(Host, { account });
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      return await textsFor(null);
    }

    it("says for 20 seconds that the cache is paused", async () => {
      const texts = await start(signedIn(true));
      await vi.advanceTimersByTimeAsync(0);
      expect(texts()).toEqual(expect.arrayContaining([READY, CHANGED]));
      await vi.advanceTimersByTimeAsync(19_000);
      expect(texts()).toContain(CHANGED);
      await vi.advanceTimersByTimeAsync(1000);
      expect(texts()).not.toContain("Kalandra");
    });

    it("shows the message again when the website answers after it, but not later in the game", async () => {
      const texts = await start({ status: "signed-in", account: null });
      await vi.advanceTimersByTimeAsync(5000);
      expect(texts()).not.toContain("Kalandra");
      account.value = signedIn(true);
      await vi.advanceTimersByTimeAsync(10);
      expect(texts()).toContain(CHANGED);
      unmount();

      const late = await start({ status: "signed-in", account: null });
      await vi.advanceTimersByTimeAsync(16_000);
      account.value = signedIn(true);
      await vi.advanceTimersByTimeAsync(10);
      expect(late()).not.toContain("Kalandra");
    });

    it.each<[string, AccountState, boolean, boolean]>([
      ["the user accepted them", signedIn(false), true, true],
      ["nobody is signed in", SIGNED_OUT, true, true],
      ["the user has no cache", signedIn(true), false, true],
      ["the notification is off", signedIn(true), true, false],
    ])("says nothing of it when %s", async (_, state, savedPrices, isOn) => {
      const texts = await start(state, savedPrices, isOn);
      await vi.advanceTimersByTimeAsync(10);
      expect(texts().includes(READY)).toBe(isOn);
      expect(texts()).not.toContain(CHANGED);
    });
  });
});
