import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EffectScope, effectScope, shallowRef } from "vue";
import { SIGNED_OUT } from "@ipc/account";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { usePriceSharing } from "@/web/price-check/sharing/use-price-sharing";
import { settle } from "../../held-requests";
import { FakePriceSharing, sharedDays } from "./fake-price-sharing";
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

  it("agrees to the shown text with one click, and stops with the next", async () => {
    signIn(Host, false);
    const setting = await open();
    expect(setting.canChange.value).toBe(true);
    expect(main.asked).toEqual(["GET /price-sharing?language=en"]);
    await setting.toggle();
    expect(main.asked[1]).toBe("PUT /price-sharing?version=5");
    expect(setting.state.value?.isOn).toBe(true);
    await setting.toggle();
    expect(main.asked[3]).toBe("DELETE /price-sharing");
    expect(setting.state.value?.isOn).toBe(false);
  });

  it("shows the new text when it changed since, and shares nothing", async () => {
    signIn(Host, false);
    const setting = await open();
    main.state = { ...main.state, agreement: { version: 6, text: "New" } };
    await setting.toggle();
    expect(setting.state.value).toMatchObject({
      isOn: false,
      agreement: { text: "New" },
    });
    expect(setting.problem.value).toBeNull();
    await setting.toggle();
    expect(setting.state.value?.isOn).toBe(true);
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

  it("loads again after a sign-out and a sign-in while the first answer is on its way", async () => {
    const answer = Promise.withResolvers<void>();
    main.hold = answer.promise;
    signIn(Host, false);
    const setting = await open();
    Host.account.value = SIGNED_OUT;
    await settle();
    signIn(Host, false);
    await settle();
    expect(main.asked).toHaveLength(1);
    answer.resolve();
    await settle();
    expect(main.asked).toHaveLength(2);
    expect(setting.state.value?.isOn).toBe(false);
    expect(setting.canChange.value).toBe(true);
  });

  it("shows no problem after a sign-out while a tick is on its way", async () => {
    signIn(Host, false);
    const setting = await open();
    const answer = Promise.withResolvers<void>();
    main.hold = answer.promise;
    const ticked = setting.toggle();
    Host.account.value = SIGNED_OUT;
    await settle();
    answer.resolve();
    await ticked;
    await settle();
    expect([
      setting.state.value,
      setting.problem.value,
      setting.canChange.value,
    ]).toEqual([null, null, false]);
  });

  it("asks once after a tick, also when main reports the account before it answers", async () => {
    signIn(Host, false);
    const setting = await open();
    const answer = Promise.withResolvers<void>();
    main.hold = answer.promise;
    const ticked = setting.toggle();
    signIn();
    await settle();
    answer.resolve();
    await ticked;
    await settle();
    expect(main.asked).toEqual([
      "GET /price-sharing?language=en",
      "PUT /price-sharing?version=5",
      "GET /price-sharing?language=en",
    ]);
    expect(setting.state.value?.isOn).toBe(true);
  });

  it("takes a click while it loads again, as when the click also gives the window the focus", async () => {
    signIn(Host, false);
    const setting = await open();
    const answer = Promise.withResolvers<void>();
    main.hold = answer.promise;
    const loaded = setting.reload();
    const ticked = setting.toggle();
    answer.resolve();
    await Promise.all([loaded, ticked]);
    await settle();
    expect(main.asked.slice(1)).toEqual([
      "GET /price-sharing?language=en",
      "PUT /price-sharing?version=5",
      "GET /price-sharing?language=en",
    ]);
    expect(setting.state.value?.isOn).toBe(true);
  });

  it("does not load again during a tick, or for a second focus during the first load", async () => {
    signIn(Host, false);
    const setting = await open();
    const answer = Promise.withResolvers<void>();
    main.hold = answer.promise;
    const ticked = setting.toggle();
    await setting.reload();
    expect(main.asked).toHaveLength(2);
    answer.resolve();
    await ticked;
    main.asked.length = 0;
    await Promise.all([setting.reload(), setting.reload()]);
    expect(main.asked).toHaveLength(1);
  });

  it("loads again after a sign-out and a sign-in during the load of a tick", async () => {
    signIn(Host, false);
    const setting = await open();
    const answer = Promise.withResolvers<void>();
    const ticked = setting.toggle();
    // Only for the load, since main got the tick already
    main.hold = answer.promise;
    await settle();
    Host.account.value = SIGNED_OUT;
    await settle();
    signIn();
    await settle();
    expect(setting.state.value).toBeNull();
    answer.resolve();
    await ticked;
    await settle();
    expect(main.asked).toHaveLength(4);
    expect(setting.state.value?.isOn).toBe(true);
  });

  it("takes no second click during a tick", async () => {
    signIn(Host, false);
    const setting = await open();
    await Promise.all([setting.toggle(), setting.toggle()]);
    expect(main.asked.slice(1)).toEqual([
      "PUT /price-sharing?version=5",
      "GET /price-sharing?language=en",
    ]);
  });

  it.each([
    ["the sharing and then the count", ["toggle", "toggleDays"]],
    ["the count and then the sharing", ["toggleDays", "toggle"]],
  ] as const)("takes a tick of %s at once", async (_, clicks) => {
    signIn(Host, false);
    main.state = { ...main.state, days: sharedDays({ isOn: false }) };
    const setting = await open();
    await Promise.all(clicks.map(async (click) => setting[click]()));
    expect([
      setting.state.value?.isOn,
      setting.state.value?.days?.isOn,
      setting.problem.value,
    ]).toEqual([true, true, null]);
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
    await setting.toggle();
    expect(setting.problem.value).toBe("failed");
  });

  it.each([
    [403, "refused"],
    [429, "refused"],
    [500, "failed"],
  ])(
    "says what a %i of the website means for a change, and tries it again with a click",
    async (status, problem) => {
      signIn(Host, false);
      const setting = await open();
      main.refusal = status;
      await setting.toggle();
      expect([setting.problem.value, setting.canChange.value]).toEqual([
        problem,
        true,
      ]);
      expect(setting.state.value?.isOn).toBe(false);
      main.refusal = null;
      await setting.toggle();
      expect([setting.problem.value, setting.state.value?.isOn]).toEqual([
        null,
        true,
      ]);
    },
  );

  it("says why the website refused when it names the reason", async () => {
    signIn(Host, false);
    const setting = await open();
    main.refusal = 403;
    main.state = { ...main.state, blocked: "closed" };
    await setting.toggle();
    expect(setting.problem.value).toBe("closed");
  });

  it("can be tried again when the website refused and then does not answer", async () => {
    signIn(Host, false);
    const setting = await open();
    main.failure = 429;
    await setting.toggle();
    expect([setting.problem.value, setting.canChange.value]).toEqual([
      "failed",
      true,
    ]);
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

  it.each([
    ["Regular", true],
    ["Banned", false],
  ])(
    "asks once when main reports the same closed account after each answer (%s)",
    async (role, mustAnswer) => {
      /** Reports the account as a new object, as main does when it has asked the website again. */
      const report = () => {
        const account = { number: 1, role, mustAnswer, sharing: false };
        Host.account.value = { status: "signed-in", account };
      };
      vi.stubGlobal("window", {
        fetch: async (...request: Parameters<typeof main.fetch>) => {
          const answer = await main.fetch(...request);
          setTimeout(report);
          return answer;
        },
      });
      report();
      await open();
      for (let turn = 0; turn < 5; turn += 1) await settle();
      expect(main.asked).toEqual(["GET /price-sharing?language=en"]);
    },
  );

  it.each([
    ["the role", { role: "Unverified" }],
    ["the changed legal text", { mustAnswer: true }],
  ])("asks again when %s changes", async (_, change) => {
    const account = {
      number: 1,
      role: "Regular",
      mustAnswer: false,
      sharing: false,
    };
    Host.account.value = { status: "signed-in", account };
    await open();
    Host.account.value = {
      status: "signed-in",
      account: { ...account, ...change },
    };
    await settle();
    expect(main.asked).toHaveLength(2);
  });

  describe("the count of the days", () => {
    it("starts with the version of its own text, and stops with the next click", async () => {
      signIn();
      main.state = {
        ...main.state,
        isOn: true,
        days: sharedDays({ isOn: false }),
      };
      const setting = await open();
      await setting.toggleDays();
      expect(setting.state.value).toMatchObject({
        isOn: true,
        days: { isOn: true },
      });
      await setting.toggleDays();
      expect(setting.state.value).toMatchObject({
        isOn: true,
        days: { isOn: false },
      });
      expect(main.asked.filter((asked) => !asked.startsWith("GET"))).toEqual([
        "PUT /price-sharing/days?version=9",
        "DELETE /price-sharing/days",
      ]);
    });

    it("stays as it is when the user pauses the sharing, and can be stopped and started meanwhile", async () => {
      signIn();
      main.state = { ...main.state, isOn: true, days: sharedDays() };
      const setting = await open();
      await setting.toggle();
      expect(setting.state.value).toMatchObject({
        isOn: false,
        days: { isOn: true, shared: 12 },
      });
      for (const isOn of [false, true]) {
        await setting.toggleDays();
        expect(setting.state.value).toMatchObject({
          isOn: false,
          days: { isOn },
        });
      }
      await setting.toggle();
      expect(setting.state.value).toMatchObject({
        isOn: true,
        days: { isOn: true },
      });
    });

    it.each([
      ["the sharing is on", { isOn: true }, false, true],
      ["the sharing is off", { isOn: false }, false, true],
      [
        "the website takes none",
        { isOn: true, blocked: "closed" },
        false,
        false,
      ],
      [
        "the role is too low, and the sharing is off",
        { isOn: false, blocked: "role" },
        false,
        false,
      ],
      ["the user has to read a changed text", { isOn: true }, true, false],
      [
        "the user has to read a changed text, and the sharing is off",
        { isOn: false },
        true,
        false,
      ],
    ] as const)(
      "can be turned on only if possible, and always off: %s",
      async (_, changes, mustAnswer, canStart) => {
        const account = {
          number: 1,
          role: "Regular",
          mustAnswer,
          sharing: false,
        };
        for (const isOn of [false, true]) {
          Host.account.value = { status: "signed-in", account };
          main.asked.length = 0;
          main.state = {
            ...main.state,
            ...changes,
            days: sharedDays({ isOn }),
          };
          const setting = await open();
          expect(setting.canChangeDays.value).toBe(isOn || canStart);
          await setting.toggleDays();
          expect(setting.state.value?.days?.isOn).toBe(!isOn && canStart);
          Host.account.value = SIGNED_OUT;
          await settle();
          expect(setting.canChangeDays.value).toBe(false);
        }
      },
    );

    it("does not exist on a website that counts none", async () => {
      signIn();
      main.state = { ...main.state, isOn: true };
      const setting = await open();
      expect(setting.canChangeDays.value).toBe(false);
      await setting.toggleDays();
      expect(main.asked).toHaveLength(1);
    });

    it("says when the website does not accept the tick", async () => {
      signIn();
      main.state = {
        ...main.state,
        isOn: true,
        days: sharedDays({ isOn: false }),
      };
      const setting = await open();
      main.refusal = 403;
      await setting.toggleDays();
      expect(setting.problem.value).toBe("refused");
    });
  });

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
