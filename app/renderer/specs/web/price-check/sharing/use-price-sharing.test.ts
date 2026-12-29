import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EffectScope, effectScope, shallowRef } from "vue";
import { SIGNED_OUT } from "@ipc/account";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { usePriceSharing } from "@/web/price-check/sharing/use-price-sharing";
import { settle } from "../../held-requests";
import { FakePriceSharing } from "./fake-price-sharing";
import { signIn } from "./fake-trade-site";

let main: FakePriceSharing;
let scope: EffectScope;

async function open() {
  const setting = scope.run(() => usePriceSharing());
  await settle();
  return present(setting);
}

beforeEach(() => {
  setupTests();
  main = new FakePriceSharing();
  vi.stubGlobal("window", { fetch: main.fetch });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  Object.assign(Host, { account: shallowRef(SIGNED_OUT) });
  scope = effectScope();
});
afterEach(() => {
  scope.stop();
  Object.assign(Host, { account: { value: SIGNED_OUT } });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("usePriceSharing", () => {
  it("asks for nothing and can change nothing without a sign-in", async () => {
    const { state, canChange, isSignedIn, problem, toggle } = await open();
    await toggle();
    expect([state.value, canChange.value, isSignedIn.value]).toEqual([
      null,
      false,
      false,
    ]);
    expect(problem.value).toBeNull();
  });

  it("shows the text first, and shares only after the yes to it", async () => {
    signIn(Host, false);
    const setting = await open();
    expect(setting.canChange.value).toBe(true);
    await setting.toggle();
    expect(setting.isAsking.value).toBe(true);
    expect(main.asked).toEqual(["GET /price-sharing?language=en"]);

    await setting.agree();
    expect(main.asked[1]).toBe("PUT /price-sharing?version=5");
    expect([setting.isAsking.value, setting.state.value?.isOn]).toEqual([
      false,
      true,
    ]);
  });

  it("shows the new text when it changed since, and shares nothing", async () => {
    signIn(Host, false);
    const setting = await open();
    await setting.toggle();
    main.state = { ...main.state, agreement: { version: 6, text: "New" } };
    await setting.agree();
    expect(setting.state.value).toMatchObject({
      isOn: false,
      agreement: { text: "New" },
    });
    expect([setting.isAsking.value, setting.problem.value]).toEqual([
      true,
      null,
    ]);
    await setting.agree();
    expect(setting.state.value?.isOn).toBe(true);
  });

  it("stops with one click, and deletes the stored ones", async () => {
    signIn();
    main.state = { ...main.state, isOn: true, stored: 3 };
    const setting = await open();
    await setting.toggle();
    expect(setting.state.value).toMatchObject({ isOn: false, stored: 3 });
    expect(setting.isAsking.value).toBe(false);
    await setting.deleteStored();
    expect(setting.state.value?.stored).toBe(0);
  });

  it("asks again when the state of the account changes", async () => {
    const setting = await open();
    signIn(Host, false);
    await settle();
    expect(setting.state.value?.isOn).toBe(false);
    main.state = { ...main.state, isOn: true };
    signIn();
    await settle();
    expect(setting.state.value?.isOn).toBe(true);
    Host.account.value = SIGNED_OUT;
    await settle();
    expect(setting.state.value).toBeNull();
  });

  it("leaves out an answer that comes after the sign-out", async () => {
    const answer = Promise.withResolvers<void>();
    main.hold = answer.promise;
    signIn();
    const setting = await open();
    Host.account.value = SIGNED_OUT;
    await settle();
    answer.resolve();
    await settle();
    expect(setting.state.value).toBeNull();
  });

  it("says when the website does not answer, and tries it again with a click", async () => {
    signIn();
    main.failure = 502;
    const setting = await open();
    expect([setting.problem.value, setting.canChange.value]).toEqual([
      "failed",
      true,
    ]);
    main.failure = null;
    await setting.toggle();
    expect([setting.problem.value, setting.state.value?.isOn]).toEqual([
      null,
      false,
    ]);
    main.failure = 502;
    await setting.deleteStored();
    expect(setting.problem.value).toBe("failed");
  });

  it("survives when main cannot be reached", async () => {
    vi.stubGlobal("window", {
      fetch: async () => await Promise.reject(new Error("Failed to fetch")),
    });
    signIn();
    const setting = await open();
    expect(setting.problem.value).toBe("failed");
  });

  it.each([
    ["closed", "Regular", "closed"],
    ["role", "Unverified", "new-account"],
    ["role", "Banned", "role"],
  ] as const)(
    "cannot start when the website says %s to the role %s, but can stop",
    async (blocked, role, problem) => {
      const account = {
        number: 1,
        role,
        mustAnswer: false,
        sharing: false,
      };
      Host.account.value = { status: "signed-in", account };
      main.state = { ...main.state, blocked };
      const setting = await open();
      expect([setting.canChange.value, setting.problem.value]).toEqual([
        false,
        problem,
      ]);
      main.state = { ...main.state, isOn: true };
      Host.account.value = SIGNED_OUT;
      await settle();
      Host.account.value = { status: "signed-in", account };
      await settle();
      expect(setting.canChange.value).toBe(true);
    },
  );

  it("cannot start before the user read a changed legal text", async () => {
    const account = {
      number: 1,
      role: "Regular",
      mustAnswer: true,
      sharing: false,
    };
    Host.account.value = { status: "signed-in", account };
    const setting = await open();
    expect(setting.canChange.value).toBe(false);
  });
});
