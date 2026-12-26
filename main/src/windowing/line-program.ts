import { spawn } from "node:child_process";

/** A running program that writes one line for each line it is given. */
export interface LineProgram {
  readonly ended: boolean;
  /** Returns the line that the program writes for `input`. It rejects when the program ends, and ends it after `timeout` ms. */
  ask: (input: string, timeout: number) => Promise<string>;
  stop: () => void;
}

/** The program did not write a line in time. */
export class ProgramTimeout extends Error {}

function startHidden(program: string, args: readonly string[]) {
  return spawn(program, args, {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
}

function neverStarted(reason: unknown): LineProgram {
  return {
    ended: true,
    ask: async () => await Promise.reject(reason),
    stop: () => undefined,
  };
}

/** Starts a program, which also ends when Kalandra does, since its input then closes. */
export function startLineProgram(
  program: string,
  args: readonly string[],
): LineProgram {
  let child: ReturnType<typeof startHidden>;
  try {
    child = startHidden(program, args);
  } catch (error) {
    // Node reports most failures later, but throws at once for one it does not know, such as a program that Windows blocks
    return neverStarted(error);
  }
  let ended = false;
  let written = "";
  let waiting: {
    resolve: (line: string) => void;
    reject: (error: Error) => void;
  } | null = null;

  function end(error: Error) {
    ended = true;
    child.kill();
    waiting?.reject(error);
    waiting = null;
  }

  child.on("error", end);
  child.on("exit", (code) => {
    end(new Error(`the program ended with ${code}`));
  });
  // A program that ends before it reads its input closes the pipe, and the exit event reports it
  child.stdin.on("error", () => undefined);
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (text: string) => {
    written += text;
    const line = written.indexOf("\n");
    if (line === -1) return;
    waiting?.resolve(written.slice(0, line).trim());
    waiting = null;
    written = written.slice(line + 1);
  });

  return {
    get ended() {
      return ended;
    },
    async ask(input, timeout) {
      if (ended) throw new Error("the program ended");
      const answer = new Promise<string>((resolve, reject) => {
        waiting = { resolve, reject };
      });
      const timer = setTimeout(() => {
        end(new ProgramTimeout("the program did not answer"));
      }, timeout);
      child.stdin.write(`${input}\n`);
      try {
        return await answer;
      } finally {
        clearTimeout(timer);
      }
    },
    stop() {
      end(new Error("the program was stopped"));
    },
  };
}
