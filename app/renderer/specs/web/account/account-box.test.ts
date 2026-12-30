import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { type AccountState, SIGNED_OUT } from "@ipc/account";
import type { IpcEvent } from "@ipc/types";
import { setupTests } from "@specs/vitest.setup";
import AccountBox from "@/web/account/AccountBox.vue";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";

let plugin: Awaited<ReturnType<typeof init>>;
let sent: IpcEvent[] = [];

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});
beforeEach(() => {
  sent = [];
  vi.mocked(Host.sendEvent).mockImplementation((event) => {
    sent.push(event);
  });
});
afterAll(() => {
  Host.account.value = SIGNED_OUT;
  vi.unstubAllGlobals();
});

const account = {
  number: 12345678,
  role: "Regular",
  mustAnswer: false,
  sharing: false,
};

it.each<[AccountState, string, string]>([
  [
    SIGNED_OUT,
    "Sign in with Discord to use the options below. Sign in",
    "sign-in",
  ],
  [
    { status: "signed-out", failed: true },
    "The sign-in did not work. Sign in",
    "sign-in",
  ],
  [
    { status: "waiting" },
    "Finish the sign-in in your browser. Cancel",
    "cancel",
  ],
  [
    { status: "signed-in", account: null },
    "Signed in with Discord. Sign out",
    "sign-out",
  ],
  [
    { status: "signed-in", account },
    "Signed in with Discord. Sign out",
    "sign-out",
  ],
  [
    { status: "signed-in", account: { ...account, mustAnswer: true } },
    "Kalandra's terms or privacy policy have changed. Read them on the website to go on. Open website",
    "open-website",
  ],
])("shows %j as %s, with its button", async (state, expected, action) => {
  Host.account.value = state;
  let click: unknown;
  const app = createSSRApp(AccountBox);
  app.mixin({
    created() {
      click = (this as { act?: unknown }).act ?? click;
    },
  });
  const html = await renderToString(app.use(plugin));
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&#39;", "'")
    .replace(/\s+/g, " ")
    .trim();
  expect(text).toBe(expected);
  (click as () => void)();
  expect(sent).toEqual([
    { name: "CLIENT->MAIN::account-action", payload: { action } },
  ]);
});
