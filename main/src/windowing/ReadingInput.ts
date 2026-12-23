import { screen, type Rectangle } from "electron";
import {
  uIOhook,
  UiohookKey,
  type UiohookKeyboardEvent,
  type UiohookMouseEvent,
  type UiohookWheelEvent,
} from "uiohook-napi";
import type { ScreenRect, ShownReading } from "../../../ipc/screen-reading";
import type { ServerEvents } from "../server";

const LEFT_BUTTON = 1;

/** The game window, as far as this file uses it. */
interface Game {
  readonly isActive: boolean;
  on: (name: "active-change", listener: () => void) => unknown;
}

/** Keeps the clicks on a part of the screen from the window under it. */
export interface ClickShield {
  /** Covers these parts of the screen, and no other. */
  cover: (areas: Rectangle[]) => void;
}

function rounded({ x, y, width, height }: ScreenRect): Rectangle {
  // Electron's screen methods accept only integer coordinates
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Returns an area in the pixels that the input hook gives for the mouse. */
function inHookPixels(area: ScreenRect): Rectangle {
  const dips = rounded(area);
  return process.platform === "win32"
    ? screen.dipToScreenRect(null, dips)
    : dips;
}

function contains(area: Rectangle, { x, y }: { x: number; y: number }) {
  return (
    x >= area.x &&
    x < area.x + area.width &&
    y >= area.y &&
    y < area.y + area.height
  );
}

/**
 * Follows the mouse and the Escape key while the overlay draws what it read from the game window. The page reads the
 * window once per key press, so it cannot see that the panel closed or scrolled.
 */
export class ReadingInput {
  private shown: ShownReading | null = null;
  private pressed: string | null = null;

  constructor(
    private readonly server: Pick<
      ServerEvents,
      "onEventAnyClient" | "sendEventTo"
    >,
    private readonly game: Game,
    private readonly shield: ClickShield,
    /** Returns whether the page gets this click on a button. */
    private readonly allows: (id: string) => boolean = () => true,
  ) {
    this.server.onEventAnyClient("OVERLAY->MAIN::reading-shown", (shown) => {
      this.follow(shown);
    });
    this.game.on("active-change", () => {
      this.coverButtons();
    });
  }

  private follow(shown: ShownReading | null) {
    const isNew = this.shown === null;
    this.shown = shown;
    this.coverButtons();
    if (shown === null) {
      uIOhook.removeListener("mousedown", this.handleMouseDown);
      uIOhook.removeListener("mouseup", this.handleMouseUp);
      uIOhook.removeListener("wheel", this.handleWheel);
      uIOhook.removeListener("keydown", this.handleKeyDown);
    } else if (isNew) {
      uIOhook.addListener("mousedown", this.handleMouseDown);
      uIOhook.addListener("mouseup", this.handleMouseUp);
      uIOhook.addListener("wheel", this.handleWheel);
      uIOhook.addListener("keydown", this.handleKeyDown);
    }
  }

  private coverButtons() {
    const buttons = this.game.isActive ? (this.shown?.buttons ?? []) : [];
    this.shield.cover(buttons.map(rounded));
  }

  private close(by: "escape" | "mouse") {
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::close-reading",
      payload: { by },
    });
  }

  private buttonAt(e: UiohookMouseEvent): string | null {
    if (e.button !== LEFT_BUTTON) return null;
    const button = this.shown?.buttons.find((rect) =>
      contains(inHookPixels(rect), e),
    );
    return button?.id ?? null;
  }

  private readonly handleMouseDown = (e: UiohookMouseEvent) => {
    if (!this.shown || !this.game.isActive) return;
    this.pressed = this.buttonAt(e);
    if (this.pressed === null && this.shown.closeOnClick) this.close("mouse");
  };

  // The game must not see the button go up either, so the click counts from there
  private readonly handleMouseUp = (e: UiohookMouseEvent) => {
    const id = this.pressed;
    if (e.button !== LEFT_BUTTON) return;
    this.pressed = null;
    if (id === null || !this.game.isActive || this.buttonAt(e) !== id) return;
    if (!this.allows(id)) return;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::reading-button",
      payload: { id },
    });
  };

  private readonly handleWheel = (e: UiohookWheelEvent) => {
    if (!this.shown || !this.game.isActive) return;
    const { closeOnWheel } = this.shown;
    if (closeOnWheel === "any" || (closeOnWheel === "ctrl" && e.ctrlKey)) {
      this.close("mouse");
    }
  };

  private readonly handleKeyDown = (e: UiohookKeyboardEvent) => {
    if (e.keycode === UiohookKey.Escape && this.game.isActive) {
      this.close("escape");
    }
  };
}
