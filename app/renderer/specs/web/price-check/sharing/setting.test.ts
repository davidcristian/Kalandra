import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { SIGNED_OUT } from "@ipc/account";
import type { PriceSharing } from "@ipc/price-sharing";
import { Host } from "@/web/background/IPC";
import { init, loadLang } from "@/web/i18n";
import example from "@/web/price-check/sharing/example.json";
import SharingSetting from "@/web/price-check/sharing/SharingSetting.vue";
import { settle } from "../../held-requests";
import { FakePriceSharing, sharedDays } from "./fake-price-sharing";
import { signIn } from "./fake-trade-site";

type Setting = ComponentPublicInstance & {
  toggleExample(): Promise<void>;
  toggle(): Promise<void>;
};

const TOP =
  "Share price checks to improve estimates Takes no action in the game or on your Path of Exile account, and makes no extra searches.";
const DAYS = "Count the days on which I share, for a role on Discord";
let plugin: Awaited<ReturnType<typeof init>>;
let main: FakePriceSharing;

beforeAll(async () => {
  setupTests();
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});
afterEach(() => {
  Host.account.value = SIGNED_OUT;
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** Returns the setting once main has answered and `use` changed it, its text and the number of its disabled parts. */
async function render(
  changes: Partial<PriceSharing> = {},
  use = async (setting: Setting) => {
    await Promise.resolve(setting);
  },
) {
  main = new FakePriceSharing();
  main.state = { ...main.state, ...changes };
  vi.stubGlobal("window", { fetch: main.fetch });
  let setting: Setting | undefined;
  const app = createSSRApp(SharingSetting);
  app.use(plugin).mixin({
    async serverPrefetch(this: ComponentPublicInstance) {
      if (!("toggleExample" in this)) return;
      setting = this as Setting;
      await settle();
      await use(setting);
    },
  });
  const html = await renderToString(app);
  present(setting);
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return { html, text, disabled: html.match(/ disabled/g)?.length ?? 0 };
}

it("is two grayed out checkboxes with their texts without a sign-in", async () => {
  const { html, text, disabled } = await render();
  expect(text).toMatch(
    new RegExp(
      `^${TOP} Share the market data .* You can stop at any time\\. Show example ${DAYS} At certain milestones, .* up to 10 minutes\\.$`,
    ),
  );
  expect(disabled).toBe(2);
  expect(html).toContain("opacity-50");
});

it.each([
  [
    "en",
    "At certain milestones, you get a role on Kalandra's Discord server.",
    "An update of the role can take up to 10 minutes.",
  ],
  [
    "de",
    "Bei bestimmten Meilensteinen bekommst du eine Rolle auf dem Discord-Server von Kalandra.",
    "Bis die Rolle aktualisiert ist, kann es bis zu 10 Minuten dauern.",
  ],
] as const)(
  "says in %s without a sign-in that milestones give a role, and not after how many days",
  async (language, first, last) => {
    await loadLang(language);
    const { text } = await render();
    await loadLang("en");
    const days = text.slice(text.indexOf(first));
    expect(days.startsWith(first)).toBe(true);
    expect(days.endsWith(last)).toBe(true);
    expect(days.match(/\d+/g)).toEqual(["10"]);
  },
);

it("shows and hides the example, also without a sign-in", async () => {
  const shown = await render({}, async (setting) => {
    await setting.toggleExample();
  });
  expect(shown.text).toContain("Hide example");
  const [json] = shown.text.slice(shown.text.indexOf("{")).split(DAYS);
  expect(JSON.parse(json)).toEqual(example);
  const hidden = await render({}, async (setting) => {
    await setting.toggleExample();
    await setting.toggleExample();
  });
  expect(hidden.text).toContain(`Show example ${DAYS}`);
});

it("is a checkbox with the website's text and the privacy policy", async () => {
  signIn(Host, false);
  const { html, text, disabled } = await render();
  expect(text).toBe(
    `${TOP} I agree that Kalandra stores them. Privacy policy Show example`,
  );
  expect(html).toContain('href="https://site.example/privacy"');
  expect(html.match(/<button/g)).toHaveLength(2);
  expect(disabled).toBe(0);
  expect(html).not.toContain("opacity-50");
  expect(html).toContain("fa-square");
});

it("counts the days with the website's text, and no number before the tick", async () => {
  signIn();
  const { html, text, disabled } = await render({
    isOn: true,
    days: sharedDays({ isOn: false, shared: 0 }),
  });
  expect(text).toMatch(new RegExp(`Show example ${DAYS} Count my days\\.$`));
  expect(html.match(/fa-check-square/g)).toHaveLength(1);
  expect(disabled).toBe(0);
});

it.each([
  ["en", 0, "You shared on 0 days."],
  ["en", 1, "You shared on 1 day."],
  ["en", 12, "You shared on 12 days."],
  ["de", 0, "Du hast an 0 Tagen geteilt."],
  ["de", 1, "Du hast an 1 Tag geteilt."],
  ["de", 12, "Du hast an 12 Tagen geteilt."],
] as const)(
  "says in %s that the user shared on %i days, and nothing after it",
  async (language, shared, line) => {
    signIn();
    await loadLang(language);
    const { html, text } = await render({
      isOn: true,
      days: sharedDays({ shared }),
    });
    await loadLang("en");
    expect(text.endsWith(`Count my days. ${line}`)).toBe(true);
    expect(html).toContain(`>${line}</div>`);
    expect(html.match(/fa-check-square/g)).toHaveLength(2);
  },
);

it.each([
  [false, 0],
  [true, 1],
])(
  "lets the user change both boxes while the sharing is off and the count is %s",
  async (isOn, ticked) => {
    signIn(Host, false);
    const { html, text, disabled } = await render({
      days: sharedDays({ isOn }),
    });
    expect(disabled).toBe(0);
    expect(html).not.toContain("opacity-50");
    expect(html.match(/fa-check-square/g) ?? []).toHaveLength(ticked);
    expect(text.includes("You shared on 12 days.")).toBe(isOn);
  },
);

it("is ticked while the account shares, with the same text", async () => {
  signIn();
  const { html, text } = await render({ isOn: true });
  expect(html).toContain("fa-check-square");
  expect(text).toBe(
    `${TOP} I agree that Kalandra stores them. Privacy policy Show example`,
  );
});

it.each([
  ["both", false, false, 2],
  ["only the sharing", false, true, 1],
  ["only the count", true, false, 1],
])(
  "says once why the user can tick no box, and grays out each one that is off: %s",
  async (_, isSharing, isCounting, grayed) => {
    signIn(Host, isSharing);
    const { html, text, disabled } = await render({
      isOn: isSharing,
      blocked: "closed",
      days: sharedDays({ isOn: isCounting }),
    });
    expect(
      text.match(/Kalandra takes no price checks at the moment\./g),
    ).toHaveLength(1);
    expect(disabled).toBe(grayed);
    expect(html.match(/<button[^>]*opacity-50/g)).toHaveLength(grayed);
  },
);

it("says when the website did not accept the tick", async () => {
  signIn(Host, false);
  const { text } = await render({}, async (setting) => {
    main.refusal = 429;
    await setting.toggle();
  });
  expect(text).toContain(
    "Kalandra's website did not accept this. Try again later.",
  );
});
