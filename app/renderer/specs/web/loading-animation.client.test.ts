import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FunctionalComponent, nextTick, shallowRef } from "vue";
import { type AccountState, SIGNED_OUT } from "@ipc/account";
import type { ConfigProblem } from "@ipc/config-problem";
import type { IpcEvent, IpcEventPayload } from "@ipc/types";
import {
  createApp,
  descendants,
  fakeNode,
  type FakeNode,
} from "@specs/fake-page";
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

type Listener = (payload: unknown) => void;

describe("LoadingAnimation.vue", () => {
  const listeners = new Map<string, Set<Listener>>();
  let unmount: (() => void) | undefined;

  function emitHost<Name extends IpcEvent["name"]>(
    name: Name,
    payload: IpcEventPayload<Name>,
  ) {
    for (const cb of listeners.get(name) ?? []) cb(payload);
  }

  function sendStoredData(payload: { isLeft: boolean }) {
    emitHost("MAIN->CLIENT::built-in-browser-data", payload);
  }

  function textOf(node: FakeNode): string {
    if (node.tag === "#text") return node.text;
    return node.children.map(textOf).join(" ");
  }

  beforeEach(() => {
    vi.useFakeTimers();
    listeners.clear();
    unmount = undefined;
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    setupFetchMock();
    Host.configProblem.value = null;
    Host.unregisteredHotkeys.value = [];
    Host.waylandClipboardMissing.value = false;
    Host.waylandKeyboardPermissionNeeded.value = false;
    Host.focus.value = { game: true, overlay: false };
    vi.mocked(Host.onEvent).mockImplementation((name, listener) => {
      const controller = new AbortController();
      const set = listeners.get(name) ?? new Set<Listener>();
      const fn = listener as Listener;
      set.add(fn);
      listeners.set(name, set);
      controller.signal.addEventListener("abort", () => set.delete(fn));
      return controller;
    });
    setupTests({ showAttachNotification: false });
  });

  afterEach(() => {
    unmount?.();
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
    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    return () => descendants(body).map((node) => node.text);
  }

  async function mountBanner(showAttachNotification = true): Promise<FakeNode> {
    setupTests({ showAttachNotification });
    const plugin = await init("en");
    const root = fakeNode("div");
    const app = createApp(LoadingAnimation).use(plugin);
    app.mount(root);
    unmount = () => app.unmount();
    return root;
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

  it("says that main could not delete the data of the built-in browser, since Save closed the settings", async () => {
    const texts = await textsFor(null);
    sendStoredData({ isLeft: false });
    await nextTick();
    expect(texts()).not.toContain("Kalandra");

    sendStoredData({ isLeft: true });
    await nextTick();
    expect(texts()).toContain(
      "The data of the built-in browser could not be deleted. Restart Kalandra to try again.",
    );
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
      unmount?.();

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

  it("shows the Wayland shortcuts notice once when unapproved hotkeys arrive after attach", async () => {
    const root = await mountBanner(true);

    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    expect(textOf(root)).toContain(READY);
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");

    emitHost("MAIN->CLIENT::unregistered-hotkeys", {
      hotkeys: [{ shortcut: "Ctrl + D", reason: "desktop-unapproved" }],
    });
    await nextTick();
    expect(textOf(root)).toContain("Wayland hotkeys need setup");

    vi.advanceTimersByTime(5000);
    await nextTick();
    expect(textOf(root)).toContain("Wayland hotkeys need setup");

    vi.advanceTimersByTime(15000);
    await nextTick();
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");

    Host.unregisteredHotkeys.value = [
      { shortcut: "Ctrl + D", reason: "desktop-unapproved" },
    ];
    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");
  });

  it("shows the Wayland shortcuts notice even with attach notifications off and clears it once approved", async () => {
    const root = await mountBanner(false);
    Host.unregisteredHotkeys.value = [
      { shortcut: "Shift + Space", reason: "desktop-unapproved" },
    ];

    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    expect(textOf(root)).toContain("Wayland hotkeys need setup");

    emitHost("MAIN->CLIENT::unregistered-hotkeys", { hotkeys: [] });
    await nextTick();
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");
    expect(textOf(root)).not.toContain(READY);
  });

  it("shows the missing wl-clipboard notice once even with attach notifications off and combines with unapproved hotkeys", async () => {
    const root = await mountBanner(false);
    Host.waylandClipboardMissing.value = true;

    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    expect(textOf(root)).toContain("Install wl-clipboard");

    emitHost("MAIN->CLIENT::unregistered-hotkeys", {
      hotkeys: [{ shortcut: "Ctrl + D", reason: "desktop-unapproved" }],
    });
    await nextTick();
    expect(textOf(root)).toContain("Install wl-clipboard");
    expect(textOf(root)).toContain("Wayland hotkeys need setup");

    emitHost("MAIN->CLIENT::unregistered-hotkeys", { hotkeys: [] });
    await nextTick();
    expect(textOf(root)).toContain("Install wl-clipboard");
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");

    vi.advanceTimersByTime(20000);
    await nextTick();
    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    expect(textOf(root)).not.toContain("Install wl-clipboard");
  });

  it("waits for game focus before consuming the Wayland notice and retries if focus drops quickly", async () => {
    Host.focus.value = { game: false, overlay: false };
    const root = await mountBanner(false);

    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    emitHost("MAIN->CLIENT::unregistered-hotkeys", {
      hotkeys: [{ shortcut: "Ctrl + D", reason: "desktop-unapproved" }],
    });
    await nextTick();
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");

    emitHost("MAIN->OVERLAY::focus-change", { game: true, overlay: false });
    await nextTick();
    expect(textOf(root)).toContain("Wayland hotkeys need setup");
    vi.advanceTimersByTime(500);
    emitHost("MAIN->OVERLAY::focus-change", { game: false, overlay: false });

    vi.advanceTimersByTime(22000);
    await nextTick();
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");

    emitHost("MAIN->OVERLAY::focus-change", { game: true, overlay: false });
    await nextTick();
    expect(textOf(root)).toContain("Wayland hotkeys need setup");

    vi.advanceTimersByTime(4000);
    emitHost("MAIN->OVERLAY::focus-change", { game: false, overlay: false });
    vi.advanceTimersByTime(20000);
    await nextTick();
    emitHost("MAIN->OVERLAY::focus-change", { game: true, overlay: false });
    await nextTick();
    expect(textOf(root)).not.toContain("Wayland hotkeys need setup");
  });

  it("shows both a config problem and the Wayland shortcuts notice together", async () => {
    const root = await mountBanner(true);
    Host.configProblem.value = {
      reason: "no-config",
      file: "/tmp/config.json",
      backup: "/tmp/config-broken.json",
    };

    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    emitHost("MAIN->CLIENT::unregistered-hotkeys", {
      hotkeys: [{ shortcut: "Ctrl + D", reason: "desktop-unapproved" }],
    });
    await nextTick();
    expect(textOf(root)).toContain("/tmp/config.json");
    expect(textOf(root)).toContain("Wayland hotkeys need setup");
  });

  it("shows the Wayland keyboard permission notice on attach, re-shows on remind, and clears when granted", async () => {
    const root = await mountBanner(false);
    Host.waylandKeyboardPermissionNeeded.value = true;

    emitHost("MAIN->OVERLAY::overlay-attached", undefined);
    await nextTick();
    expect(textOf(root)).toContain("Wayland keyboard permission needs setup");

    vi.advanceTimersByTime(20000);
    await nextTick();
    expect(textOf(root)).not.toContain(
      "Wayland keyboard permission needs setup",
    );

    emitHost("MAIN->CLIENT::desktop-shortcuts-config", {
      available: true,
      keyboardPermissionNeeded: true,
      remindKeyboardPermission: true,
    });
    await nextTick();
    expect(textOf(root)).toContain("Wayland keyboard permission needs setup");

    Host.waylandKeyboardPermissionNeeded.value = false;
    emitHost("MAIN->CLIENT::desktop-shortcuts-config", {
      available: true,
      keyboardPermissionNeeded: false,
    });
    await nextTick();
    expect(textOf(root)).not.toContain(
      "Wayland keyboard permission needs setup",
    );
  });
});
