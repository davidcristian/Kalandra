import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameCapture, PRESS_MS, REPEAT_MS } from "../src/windowing/GameCapture";
import { passControllerPress } from "../src/windowing/controller-press";
import { FakeServer } from "./fake-server";

let server: FakeServer;
let game: { isActive: boolean };

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  game = { isActive: true };
  const capture = new GameCapture(
    { write: () => {} },
    { pageFrame: undefined },
    { getSources: async () => [] },
  );
  passControllerPress(server, game, capture);
  return () => vi.useRealTimers();
});

const press = async () => {
  await server.emit("OVERLAY->MAIN::controller-press", undefined);
  return server.sent.splice(0);
};
const READ = [
  { name: "MAIN->CLIENT::widget-action", payload: { target: "read-screen" } },
];

describe("passControllerPress", () => {
  it("passes a press as one of the hotkey", async () => {
    expect(await press()).toEqual(READ);
  });

  it("passes one press for messages that follow each other at once", async () => {
    expect(await press()).toEqual(READ);
    vi.advanceTimersByTime(REPEAT_MS - 1);
    expect(await press()).toEqual([]);
    vi.advanceTimersByTime(PRESS_MS);
    expect(await press()).toEqual(READ);
  });

  it("passes no press while the game is not active", async () => {
    game.isActive = false;
    expect(await press()).toEqual([]);
    game.isActive = true;
    expect(await press()).toEqual(READ);
  });
});
