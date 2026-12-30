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
import { FakePriceSharing } from "./price-check/sharing/fake-price-sharing";

// The fake page has no CSS classes for the animation of the banner
vi.mock("vue", async (importOriginal) => {
  const Transition: FunctionalComponent = (_, { slots }) => slots.default?.();
  return { ...(await importOriginal<typeof import("vue")>()), Transition };
});

const FILE = "C:\\settings\\config.json";
const BACKUP = "C:\\settings\\config-broken-1.json";
const READY = "Is ready and running in background";
const CHANGED =
  "Kalandra's terms or privacy policy have changed. The price cache and sharing are paused until you accept them under Settings, Estimated value.";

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
    let main: FakePriceSharing;
    const account = shallowRef<AccountState>(SIGNED_OUT);

    /** Attaches the overlay with this state of the account and these settings, and returns a function that reads the texts. */
    async function start(state: AccountState, savedPrices = true, isOn = true) {
      main = new FakePriceSharing();
      setupTests({
        showAttachNotification: isOn,
        widgets: [priceCheckWidgetMock({ savedPrices })],
      });
      account.value = state;
      Object.assign(Host, { account });
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      return await textsFor(null);
    }

    /** Lets main answer from now on, which the texts of the app do not need any more. */
    async function answered() {
      vi.stubGlobal("window", { fetch: main.fetch });
      await vi.advanceTimersByTimeAsync(0);
    }

    it("says for 20 seconds that the cache is paused", async () => {
      const texts = await start(signedIn(true));
      await answered();
      expect(texts()).toEqual(expect.arrayContaining([READY, CHANGED]));
      expect(main.asked).toEqual([]);
      await vi.advanceTimersByTimeAsync(19_000);
      expect(texts()).toContain(CHANGED);
      await vi.advanceTimersByTimeAsync(1000);
      expect(texts()).not.toContain("Kalandra");
    });

    it.each([
      ["the user shares price checks", { isOn: true }, true],
      ["the user shares nothing", { isOn: false }, false],
      ["the website takes none", { isOn: true, blocked: "closed" }, false],
    ] as const)(
      "looks at the sharing without the cache: %s",
      async (_, state, isShown) => {
        const texts = await start(
          { status: "signed-in", account: null },
          false,
        );
        main.state = { ...main.state, ...state };
        await answered();
        account.value = signedIn(true);
        await vi.advanceTimersByTimeAsync(10);
        expect(main.asked).toHaveLength(1);
        expect(texts().includes(CHANGED)).toBe(isShown);
      },
    );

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

    it.each<[string, AccountState, boolean]>([
      ["the user accepted them", signedIn(false), true],
      ["nobody is signed in", SIGNED_OUT, true],
      ["the notification is off", signedIn(true), false],
    ])("says nothing of it when %s", async (_, state, isOn) => {
      const texts = await start(state, true, isOn);
      await answered();
      await vi.advanceTimersByTimeAsync(10);
      expect(texts().includes(READY)).toBe(isOn);
      expect(texts()).not.toContain(CHANGED);
    });

    it("keeps the usual message when the website does not answer", async () => {
      const texts = await start(signedIn(true), false);
      main.failure = 502;
      await answered();
      await vi.advanceTimersByTimeAsync(10);
      expect(texts()).toContain(READY);
      expect(texts()).not.toContain(CHANGED);
    });
  });
});
