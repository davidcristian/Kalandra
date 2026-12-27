import { createGlobalState } from "@vueuse/core";
import { readonly, shallowRef } from "vue";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import { ClientLogEvent } from "@ipc/types";
import { ClientLogInfoType, parseClientLogText } from "./client-log-parser";

const LogRegex =
  /^(?<datetime>\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}) (?<millis>\d+) (?<source>[a-f0-9]+) \[\S+ \S+ \S+\] (?<text>.*)$/;

/** Returns whether a `Client.txt` area id, in lowercase, is a hideout. A map to claim one, such as `maphideoutshrine_claimable`, is not. */
export function isHideout(area: string): boolean {
  return area.includes("hideout") && !area.startsWith("map");
}

/** Returns whether a `Client.txt` area id, in lowercase, is a town or a hideout, the areas with a stash. */
export function isTownOrHideout(area: string): boolean {
  return area.includes("town") || isHideout(area);
}

/** Returns whether a `Client.txt` area id, in lowercase, is the area that an Expedition logbook opens. */
export function isLogbook(area: string): boolean {
  return area.startsWith("expeditionlogbook");
}

/** Builds a client log state; the app shares one through `useClientLog()`. */
export function createClientLog() {
  const areaLevel = shallowRef<number>(1);
  const playerLevel = shallowRef<number>(1);
  /** The id of the area the player entered last, in lowercase, or null when the log did not name one yet. */
  const area = shallowRef<string | null>(null);
  let gameStartMillis = 0;

  let currentDateTime = 0;
  const lineQueue: string[] = [];
  let processing = false;
  let sentFailure = false;

  /** Handles the lines in order, and logs and skips a line that fails, so the lines after it are still handled. */
  function handleLines(lines: readonly string[]) {
    lineQueue.push(...lines);
    if (processing) return;
    processing = true;
    let line = lineQueue.shift();
    while (line !== undefined) {
      try {
        handleLine(line);
      } catch (error) {
        console.error("Skipped a Client.txt line that failed:", line, error);
        reportFailure(error);
      }
      line = lineQueue.shift();
    }
    processing = false;
  }

  // A failure can repeat on every line of one kind, and a line can hold chat text, so main gets only the first error
  function reportFailure(error: unknown) {
    if (sentFailure) return;
    sentFailure = true;
    const reason = error instanceof Error ? error.message : String(error);
    logToMain(
      "error",
      `Skipped a Client.txt line that failed: ${reason}. Later failures go only to the renderer's console`,
    );
  }

  function handleLine(line: string) {
    const groups = line.match(LogRegex)?.groups;
    if (!groups) return;
    const { text, datetime, millis } = groups;
    const millisNum = Number.parseInt(millis, 10);

    const data = parseClientLogText(text, datetime, millisNum);
    updateRefsFromData(data);
    if (data.ts < currentDateTime) {
      console.warn(`time just went backwards: ${data.ts} < ${currentDateTime}`);
    }
    currentDateTime = data.ts;

    if (data.type !== ClientLogInfoType.Log) {
      Host.sendEvent({
        name: "CLIENT->MAIN::write-data",
        payload: {
          action: "client-log-event",
          data,
        },
      });
    }
  }

  function updateRefsFromData(data: ClientLogEvent) {
    if (data.type === ClientLogInfoType.GameStart) {
      gameStartMillis = data.ms;
      area.value = null;
    } else if (data.type === ClientLogInfoType.LoadZone) {
      area.value = data.zone;
      // ignore town/hideout for purpose of level tracking
      if (!isTownOrHideout(data.zone)) {
        if (data.zone === "g1_1") {
          // can only be on riverbank if new character
          playerLevel.value = 1;
        }

        areaLevel.value = data.areaLevel;
      }
    } else if (data.type === ClientLogInfoType.LevelUp) {
      playerLevel.value = data.level;
    }

    if (data.ms < gameStartMillis) {
      console.warn("Millis rolled over");
    }
  }

  /** Takes the area from a line written before the log was followed, unless a newer line named one. */
  function handleLastArea(line: string) {
    const groups = line.match(LogRegex)?.groups;
    if (!groups || area.value !== null) return;
    const data = parseClientLogText(
      groups.text,
      groups.datetime,
      Number.parseInt(groups.millis, 10),
    );
    if (data.type === ClientLogInfoType.LoadZone) updateRefsFromData(data);
  }

  function setPlayerLevel(level: number | "") {
    if (level === "") {
      return;
    }
    playerLevel.value = level;
  }

  return {
    handleLine,
    handleLines,
    handleLastArea,
    playerLevel: readonly(playerLevel),
    areaLevel: readonly(areaLevel),
    area: readonly(area),
    setPlayerLevel,
  };
}

export const useClientLog = createGlobalState(createClientLog);
