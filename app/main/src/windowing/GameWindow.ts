import type { BrowserWindow } from "electron";
import { EventEmitter } from "events";
import type { AttachEvent } from "electron-overlay-window";
import { electronOverlayHost, type OverlayHost } from "./overlay-host";

export class GameWindow extends EventEmitter<{
  "active-change": [isActive: boolean];
  /** Each focus of the game, also when `isActive` was true before it. */
  "focus": [];
}> {
  private _isActive = false;
  private _title: string | undefined;

  constructor(private readonly host: OverlayHost = electronOverlayHost()) {
    super();
  }

  get bounds() {
    return this.host.targetBounds;
  }

  /** The title of the window that the overlay follows, which stays the same until Kalandra restarts. */
  get title() {
    return this._title;
  }

  get isActive() {
    return this._isActive;
  }

  set isActive(active: boolean) {
    if (this.isActive !== active) {
      this._isActive = active;
      this.emit("active-change", this._isActive);
    }
  }

  get uiSidebarWidth() {
    // sidebar is 370px at 800x600
    const ratio = 370 / 600;
    return Math.round(this.bounds.height * ratio);
  }

  attach(window: BrowserWindow | undefined, title: string) {
    if (this._title === undefined) {
      this.host.events.on("focus", () => {
        this.isActive = true;
        this.emit("focus");
      });
      this.host.events.on("blur", () => {
        this.isActive = false;
      });
      this.host.attachByTitle(window, title, {
        hasTitleBarOnMac: true,
      });
      this._title = title;
    }
  }

  onAttach(cb: (hasAccess: boolean | undefined) => void) {
    this.host.events.on("attach", (e: AttachEvent) => {
      cb(e.hasAccess);
    });
  }
}
