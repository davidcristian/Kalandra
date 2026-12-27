import path from "node:path";
import { utilityProcess } from "electron";
import type { TextReading } from "../../../ipc/text-reading";

/** The running process of `text-process.ts`, which reads one image after another. */
export interface TextProcess {
  readonly ended: boolean;
  /** Returns the reading of a PNG image in base64. It rejects when the process ends, and ends it after `timeout` ms. */
  ask: (image: string, timeout: number) => Promise<TextReading>;
  stop: () => void;
}

/** The process did not answer in time. */
export class ReadingTimeout extends Error {}

/** Starts a process that reads text in the app's `language`. It also ends when Kalandra does. */
export function startTextProcess(language: string): TextProcess {
  const child = utilityProcess.fork(
    path.join(__dirname, "text-process.js"),
    [language],
    { serviceName: "Kalandra text recognition", stdio: "ignore" },
  );
  let ended = false;
  let waiting: {
    resolve: (reading: TextReading) => void;
    reject: (error: Error) => void;
  } | null = null;

  function end(error: Error) {
    ended = true;
    waiting?.reject(error);
    waiting = null;
    child.kill();
  }

  // kill() does nothing before the process has started
  child.on("spawn", () => {
    if (ended) child.kill();
  });
  child.on("exit", (code) => {
    end(new Error(`the process ended with ${code}`));
  });
  child.on("message", (reading: TextReading) => {
    waiting?.resolve(reading);
    waiting = null;
  });

  return {
    get ended() {
      return ended;
    },
    async ask(image, timeout) {
      if (ended) throw new Error("the process ended");
      const answer = new Promise<TextReading>((resolve, reject) => {
        waiting = { resolve, reject };
      });
      const timer = setTimeout(() => {
        end(new ReadingTimeout("the process did not answer"));
      }, timeout);
      child.postMessage(image);
      try {
        return await answer;
      } finally {
        clearTimeout(timer);
      }
    },
    stop() {
      end(new Error("the process was stopped"));
    },
  };
}
