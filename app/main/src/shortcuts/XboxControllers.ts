import type { PadState } from "../../../ipc/hotkeys";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import { errorText } from "../uncaught-errors";
import { openXInput, type ReadPad } from "./xinput";

/** How often the buttons are read. A quick press of a button lasts about 50 ms. */
export const POLL_MS = 16;
/** How often the empty places are read, since Windows looks for a new controller at each of these. */
export const SEARCH_MS = 2000;
const PLACES = [0, 1, 2, 3];

/**
 * Sends the page the buttons of Xbox controllers, at each change. Chromium reads these controllers with
 * Windows.Gaming.Input, which gives a program nothing while another one, such as the game, has the focus.
 */
export class XboxControllers {
  private isOn = false;
  private timer?: ReturnType<typeof setInterval>;
  private readPad: ReadPad | null = null;
  private connected: number[] = [];
  private searchedAt = -Infinity;
  private sent = "[]";

  constructor(
    private readonly server: Pick<ServerEvents, "sendEventTo">,
    private readonly logger: Pick<Logger, "write">,
    private readonly open: () => Promise<ReadPad> = openXInput,
  ) {}

  /** Reads the controllers while `isOn` is true, on Windows. */
  update(isOn: boolean): void {
    if (process.platform !== "win32" || isOn === this.isOn) return;
    this.isOn = isOn;
    if (isOn) {
      void this.start(); // logs its own failure
    } else {
      clearInterval(this.timer);
      this.send([]);
    }
  }

  private async start(): Promise<void> {
    try {
      this.readPad ??= await this.open();
    } catch (error) {
      this.logger.write(
        `error [XboxControllers] Cannot read Xbox controllers: ${errorText(error)}`,
      );
      return;
    }
    clearInterval(this.timer);
    if (!this.isOn) return;
    const { readPad } = this;
    this.searchedAt = -Infinity;
    this.timer = setInterval(() => {
      this.read(readPad);
    }, POLL_MS);
  }

  private read(readPad: ReadPad): void {
    const isSearch = Date.now() - this.searchedAt >= SEARCH_MS;
    if (isSearch) this.searchedAt = Date.now();
    const found = (isSearch ? PLACES : this.connected).flatMap((place) => {
      const pad = readPad(place);
      return pad ? [{ place, pad }] : [];
    });
    this.connected = found.map(({ place }) => place);
    this.send(found.map(({ pad }) => pad));
  }

  private send(pads: PadState[]): void {
    const text = JSON.stringify(pads);
    if (text === this.sent) return;
    this.sent = text;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::controller-state",
      payload: { pads },
    });
  }
}
