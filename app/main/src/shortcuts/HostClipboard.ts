import type { Logger } from "../RemoteLogger";
import {
  type ClipboardBackend,
  electronClipboardBackend,
} from "./input-backend";

const POLL_DELAY = 48;
const POLL_LIMIT = 500;

// A chat command or a stash search that comes within this time of the last one is dropped
const THROTTLE_TIME = 120;

/** The error of a `readItemText()` call that finds no item text, which it has already logged. */
export class NoItemTextError extends Error {
  constructor() {
    super("Reading clipboard timed out");
    this.name = "NoItemTextError";
  }
}

export class HostClipboard {
  private pollPromise?: Promise<string>;
  private elapsed = 0;
  private shouldRestore = false;
  private initialDelay = POLL_DELAY;

  private idle = true;

  constructor(
    private logger: Logger,
    private readonly backend: ClipboardBackend = electronClipboardBackend,
  ) {}

  updateOptions(restoreClipboard: boolean) {
    this.shouldRestore = restoreClipboard;
  }

  /** Clears item text from the clipboard, calls `pressCopyKeys` and resolves with the item text the game copies. */
  async readItemText(pressCopyKeys: () => void): Promise<string> {
    this.elapsed = 0;
    if (this.pollPromise) {
      pressCopyKeys();
      return await this.pollPromise;
    }

    this.pollPromise = this.pollItemText(pressCopyKeys).finally(() => {
      this.pollPromise = undefined;
    });
    return await this.pollPromise;
  }

  private async pollItemText(pressCopyKeys: () => void): Promise<string> {
    let textBefore = await this.backend.readText();
    let marker: string | null = null;
    if (isPoeItem(textBefore)) {
      textBefore = "";
      if (process.platform !== "linux") {
        await this.backend.writeText("");
      } else {
        // workaround KDE's "Prevent empty clipboard" feature
        // see https://github.com/SnosMe/awakened-poe-trade/issues/1790#issuecomment-4062830614 (please don't comment on, add issue in Kalandra if discussion is requested)
        marker = await writeMarker(this.backend);
      }
    } else if (process.platform === "linux") {
      // workaround bug in Proton 10+ https://github.com/SnosMe/awakened-poe-trade/issues/1846 (please don't comment on, add issue in Kalandra if discussion is requested)
      marker = await writeMarker(this.backend);
    }

    // Only after the write above ends, since a write that ends after the game copies replaces the item text
    pressCopyKeys();

    let textAfter = await readTextAfter(this.backend, this.initialDelay);
    while (!isPoeItem(textAfter)) {
      this.elapsed += POLL_DELAY;
      if (this.elapsed >= POLL_LIMIT) {
        // On Linux the marker replaced the copied text, which goes back even with Restore clipboard off.
        // No empty text is written back, since the KDE workaround above avoids an empty clipboard.
        const markerReplacedText = textAfter === marker && textBefore !== "";
        if (this.shouldRestore || markerReplacedText) {
          await this.backend.writeText(textBefore);
        }
        this.logger.write("warn [ClipboardPoller] No item text found.");
        throw new NoItemTextError();
      }
      textAfter = await readTextAfter(this.backend, POLL_DELAY);
    }

    if (this.shouldRestore) {
      await this.backend.writeText(textBefore);
    }
    return textAfter;
  }

  /** Runs `cb` unless the last call has not ended, ends 120 ms after `cb`, and leaves the text of `cb` on the clipboard. */
  async throttle(cb: (clipboard: ClipboardBackend) => Promise<void>) {
    // Dropping the call, rather than queueing it, helps against disconnects from "Too many actions"
    if (!this.idle) {
      return;
    }

    this.idle = false;
    try {
      await cb(this.backend);
      await wait(THROTTLE_TIME);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.write(`error [Clipboard] ${message}`);
    } finally {
      this.idle = true;
    }
  }

  updateDelay(delay: number) {
    this.initialDelay = delay;
  }
}

export async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function readTextAfter(backend: ClipboardBackend, ms: number) {
  await wait(ms);
  return await backend.readText();
}

async function writeMarker(backend: ClipboardBackend) {
  const marker = `__EE2_FORCE_EMPTY_${Date.now()}`;
  await backend.writeText(marker);
  return marker;
}

function isPoeItem(text: string) {
  return LANGUAGE_DETECTOR.find(
    ({ firstLine, uncutSkillGemLine }) =>
      text.startsWith(firstLine) || text.startsWith(uncutSkillGemLine),
  );
}

// Literals, not game data: this must also match item text in languages that have no game data (ADR-0007)
const LANGUAGE_DETECTOR = [
  {
    lang: "en",
    firstLine: "Item Class: ",
    uncutSkillGemLine: "Rarity: ",
  },
  {
    lang: "ru",
    firstLine: "Класс предмета: ",
    uncutSkillGemLine: "Редкость: ",
  },
  {
    lang: "fr",
    firstLine: "Classe d'objet: ",
    uncutSkillGemLine: "Rareté: ",
  },
  {
    lang: "de",
    firstLine: "Gegenstandsklasse: ",
    uncutSkillGemLine: "Seltenheit: ",
  },
  {
    lang: "pt",
    firstLine: "Classe do Item: ",
    uncutSkillGemLine: "Raridade: ",
  },
  {
    lang: "es",
    firstLine: "Clase de objeto: ",
    uncutSkillGemLine: "Rareza: ",
  },
  {
    lang: "th",
    firstLine: "ชนิดไอเทม: ",
    uncutSkillGemLine: "Rarity: ",
  },
  {
    lang: "ko",
    firstLine: "아이템 종류: ",
    uncutSkillGemLine: "아이템 희귀도: ",
  },
  {
    lang: "cmn-Hant",
    firstLine: "物品種類: ",
    uncutSkillGemLine: "稀有度: ",
  },
  {
    lang: "cmn-Hans",
    firstLine: "物品类别: ",
    uncutSkillGemLine: "Rarity: ",
  },
  {
    lang: "ja",
    firstLine: "アイテムクラス: ",
    uncutSkillGemLine: "レアリティ: ",
  },
];
