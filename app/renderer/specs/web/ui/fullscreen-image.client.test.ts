import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { h, nextTick, shallowRef } from "vue";
import { FakeBrowser, FakeMain } from "@specs/fake-browser";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { takeKey } from "@/web/background/own-server";
import FullscreenImage from "@/web/ui/FullscreenImage.vue";

const UPLOADED = "0123456789abcdef0123456789abcdef.png";
const LATER = "fedcba9876543210fedcba9876543210.png";

let main: FakeMain;

/** Shows an image in a tab that opened this address. Returns the image's current address, and how to change its name. */
async function show(address: string, name: string) {
  const tab = new FakeBrowser(main).openTab(address);
  vi.stubGlobal("window", tab);
  await takeKey();
  const src = shallowRef(name);
  const body = fakeNode("body");
  createApp(() => h(FullscreenImage, { src: src.value })).mount(body);
  const shown = () =>
    descendants(body).find(({ tag }) => tag === "img")?.props.src;
  return { src, shown };
}

beforeEach(() => {
  main = new FakeMain("key");
  main.codes.add("code-1");
  let made = 0;
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: () => `blob:${(made += 1)}`,
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("shows an uploaded image in a browser as a copy, which main sent for the key", async () => {
  const { src, shown } = await show("/#code=code-1", UPLOADED);
  await vi.waitFor(() => {
    expect(shown()).toBe("blob:1");
  });

  src.value = LATER;
  await vi.waitFor(() => {
    expect(shown()).toBe("blob:2");
  });
  expect(main.answered).toEqual([
    `GET /uploads/${UPLOADED}`,
    `GET /uploads/${LATER}`,
  ]);
  expect(main.refused).toEqual([]);
});

it("shows an uploaded image in one of main's windows at its address, whose request has the cookie", async () => {
  const { shown } = await show("/index.html", UPLOADED);
  await vi.waitFor(() => {
    expect(shown()).toBe(`/uploads/${UPLOADED}`);
  });
  expect([...main.answered, ...main.refused]).toEqual([]);
});

it("shows an image of the page and of another site at its own address", async () => {
  const { src, shown } = await show("/#code=code-1", "map.png");
  await vi.waitFor(() => {
    expect(shown()).toBe("/images/map.png");
  });

  src.value = "https://web.poecdn.com/a.png";
  await vi.waitFor(() => {
    expect(shown()).toBe("https://web.poecdn.com/a.png");
  });
  expect(main.answered).toEqual([]);
});

it("shows the last image when the one before it arrives later", async () => {
  const { src, shown } = await show("/#code=code-1", "map.png");
  const { answer } = main;
  let arrive = () => {};
  main.answer = async (path, init) => {
    await new Promise<void>((resolve) => {
      arrive = resolve;
    });
    return await answer(path, init);
  };
  // No other test shows this one, whose copy the page would have already
  src.value = "00000000000000000000000000000000.png";
  await nextTick();
  src.value = "other.png";
  await vi.waitFor(() => {
    expect(shown()).toBe("/images/other.png");
  });

  arrive();
  await vi.waitFor(() => {
    expect(main.answered).toHaveLength(1);
  });
  await new Promise((resolve) => setImmediate(resolve));
  expect(shown()).toBe("/images/other.png");
});
