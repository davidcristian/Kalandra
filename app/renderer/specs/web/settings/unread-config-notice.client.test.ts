import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nextTick, shallowRef } from "vue";
import type { ConfigProblem } from "@ipc/config-problem";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import { settingsDraft } from "@/web/settings/draft";
import UnreadConfigNotice from "@/web/settings/UnreadConfigNotice.vue";

const FILE = "C:\\settings\\config.json";
const UNREADABLE: ConfigProblem = {
  reason: "unreadable",
  file: FILE,
  message: "EBUSY: resource busy or locked, open",
};

const { configProblem } = Host;
let unmount: () => void;

/** Mounts the notice as the Settings window does, and returns a function that reads its text. */
async function textFor(problem: ConfigProblem | null) {
  Object.assign(Host, { configProblem: shallowRef(problem) });
  const app = createApp(UnreadConfigNotice);
  app.use(await init("en"));
  const body = fakeNode("body");
  app.mount(body);
  unmount = () => app.unmount();
  return () =>
    descendants(body)
      .filter((node) => node.tag === "#text")
      .map((node) => node.text)
      .join("");
}

beforeEach(() => {
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  setupFetchMock();
  setupTests({ accountName: "User#1" });
});

afterEach(() => {
  unmount();
  settingsDraft.close(AppConfig());
  Object.assign(Host, { configProblem });
  vi.unstubAllGlobals();
});

it("says that main could not read the file and that nothing is saved, until the page has the user's settings", async () => {
  const text = await textFor(UNREADABLE);
  expect(text()).toContain(
    `could not read your settings file ${FILE} (EBUSY: resource busy or locked, open)`,
  );
  expect(text()).toContain("does not save settings");

  Host.configProblem.value = null;
  await nextTick();
  expect(text()).toBe("");
});

it.each<[string, ConfigProblem | null]>([
  ["a file that main read", null],
  [
    "a file that main moved aside, which a save replaces",
    { reason: "no-config", file: FILE, backup: "config-broken.json" },
  ],
])("shows nothing for %s", async (_, problem) => {
  expect((await textFor(problem))()).toBe("");
});

it("starts the open copy again from the user's settings once the page has them", async () => {
  await textFor(UNREADABLE);
  settingsDraft.open({ ...AppConfig(), accountName: "Default" });
  present(settingsDraft.copy.value).autoSaveSettings = false;

  Host.configProblem.value = null;
  await nextTick();
  expect(present(settingsDraft.copy.value).accountName).toBe("User#1");
});
