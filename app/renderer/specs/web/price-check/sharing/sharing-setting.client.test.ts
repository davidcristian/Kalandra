import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { shallowRef } from "vue";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { SIGNED_OUT } from "@ipc/account";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import SharingSetting from "@/web/price-check/sharing/SharingSetting.vue";
import { settle } from "../../held-requests";
import { FakePriceSharing, sharedDays } from "./fake-price-sharing";
import { signIn } from "./fake-trade-site";

beforeAll(() => {
  setupTests();
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  Object.assign(Host, { account: shallowRef(SIGNED_OUT) });
});
afterAll(() => {
  Object.assign(Host, { account: { value: SIGNED_OUT } });
  vi.unstubAllGlobals();
});

it("shows what changed on the website when the window gets the focus, with one request each time", async () => {
  const main = new FakePriceSharing();
  main.state = { ...main.state, isOn: true, days: sharedDays({ isOn: false }) };
  const page = Object.assign(new EventTarget(), { fetch: main.fetch });
  vi.stubGlobal("window", page);
  const focus = async () => {
    page.dispatchEvent(new Event("focus"));
    await settle();
  };
  const body = fakeNode("body");
  const texts = () => descendants(body).map(({ text }) => text);
  signIn();
  const app = createApp(SharingSetting).use(await init("en"));
  app.mount(body);
  await settle();
  expect(main.asked).toHaveLength(1);

  main.state = { ...main.state, days: sharedDays({ shared: 13 }) };
  await focus();
  expect(texts()).toContain("You shared on 13 days.");
  expect(main.asked).toHaveLength(2);

  Host.account.value = SIGNED_OUT;
  await focus();
  expect(main.asked).toHaveLength(2);

  signIn();
  await settle();
  app.unmount();
  await focus();
  expect(main.asked).toHaveLength(3);
});
