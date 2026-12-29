import { createHash, randomBytes } from "crypto";
import { createServer, type IncomingMessage, type Server } from "http";
import type { AddressInfo } from "net";

/** How long the user has to sign in and confirm in the browser. */
const WAIT_MS = 10 * 60_000;

/** What the browser brings back: the one-time code, and the text that belongs to it. */
export interface BrowserCode {
  code: string;
  verifier: string;
}

const randomText = () => randomBytes(32).toString("base64url");

/**
 * Waits on a port of this computer for the browser, which the website sends there with a one-time code. Only a request with
 * the same `state` counts, so no other page can connect Kalandra to an account of its own.
 */
export class BrowserAnswer {
  private readonly state = randomText();
  private readonly verifier = randomText();
  private readonly server: Server;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** `onCode` returns the address that the browser goes to next. `onTimeout` runs when nobody confirms in time. */
  constructor(
    private readonly onCode: (code: BrowserCode) => Promise<string>,
    private readonly onTimeout: () => void,
  ) {
    this.server = createServer((req, res) => {
      const code = this.codeIn(req);
      res.setHeader("connection", "close");
      if (code === null) {
        res.statusCode = 404;
        res.end();
        return;
      }
      this.close();
      void this.onCode({ code, verifier: this.verifier }).then((address) => {
        res.writeHead(302, { location: address }).end();
      }); // onCode() turns every failure into an address
    });
  }

  /** Starts to wait, and returns the text that the website needs to send the browser back here. */
  async listen(): Promise<string> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", resolve);
    });
    this.timer = setTimeout(() => {
      this.close();
      this.onTimeout();
    }, WAIT_MS);
    const { port } = this.server.address() as AddressInfo;
    const challenge = createHash("sha256")
      .update(this.verifier)
      .digest("base64url");
    return [port, this.state, challenge].join(".");
  }

  /** Accepts no more requests. An open one still gets its answer. */
  close(): void {
    clearTimeout(this.timer);
    this.server.close();
  }

  private codeIn({ method, url = "" }: IncomingMessage): string | null {
    const address = URL.parse(url, "http://127.0.0.1"); // Null for "//"
    const isAnswer = method === "GET" && address?.pathname === "/signed-in";
    if (!isAnswer || address.searchParams.get("state") !== this.state) {
      return null;
    }
    return address.searchParams.get("code") || null;
  }
}
