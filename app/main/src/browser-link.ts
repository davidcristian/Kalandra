import { createServer, type IncomingMessage, type Server } from "http";
import type { Duplex } from "stream";
import { type RawData, type WebSocket, WebSocketServer } from "ws";
import {
  type BrowserLinkState,
  EXTENSION_ID,
  isPassedHeader,
  LINK_PATH,
  LINK_PORT,
  type LinkReply,
  type LinkRequest,
  NO_LINK,
  signedInFrom,
} from "../../ipc/browser-link";
import { isText, logText } from "./payload-checks";
import type { Logger } from "./RemoteLogger";
import type { ServerEvents } from "./server";

/** Edge and the other browsers built on Chromium use this scheme too. */
const EXTENSION = `chrome-extension://${EXTENSION_ID}`;
/** How long the trade site has for an answer. */
const ANSWER_MS = 30_000;
const LONGEST_REPLY_BYTES = 16 * 1024 * 1024;
const LONGEST_HEADER = 1000;

/** A browser with the extension. */
interface Browser {
  socket: WebSocket;
  isSignedIn: boolean | null;
  /** What waits for an answer, by the ID of its request. */
  open: Map<number, (reply: LinkReply) => void>;
}

function readReply(data: RawData): LinkReply | null {
  let message: unknown;
  try {
    // eslint-disable-next-line @typescript-eslint/no-base-to-string -- the socket keeps the default nodebuffer binary type, so data is a Buffer
    message = JSON.parse(data.toString("utf-8"));
  } catch {
    return null; // The request then ends without an answer, which is logged
  }
  if (typeof message !== "object" || message === null) return null;
  const { id, error, status, headers, body } = message as Record<
    string,
    unknown
  >;
  if (typeof id !== "number") return null;
  if (typeof error === "string") return { id, error: logText(error, 300) };
  const isStatus =
    typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 200 &&
    status < 600;
  if (!isStatus || typeof body !== "string") return null;
  // The limits end up in the log, and no header of the trade site is as long
  const passed = Object.entries(headers ?? {}).filter(
    (header): header is [string, string] =>
      isPassedHeader(header[0]) && isText(header[1], LONGEST_HEADER),
  );
  return { id, status, headers: Object.fromEntries(passed), body };
}

type AnswerHeaders = Record<string, string | string[] | undefined>;

function limitsIn(headers: AnswerHeaders): string {
  const ip = headers["x-rate-limit-ip"] ?? "?";
  const account = headers["x-rate-limit-account"] ?? "none";
  return logText(`Ip ${String(ip)}, Account ${String(account)}`);
}

/** Waits for the browser extension, and sends trade requests through it, with the browser's sign-in there. */
export class BrowserLink {
  private readonly sockets = new WebSocketServer({
    noServer: true,
    maxPayload: LONGEST_REPLY_BYTES,
  });

  private readonly browsers = new Set<Browser>();
  private http: Server | null = null;
  private published = NO_LINK;
  private isAppSignedIn: boolean | null = null;
  private lastId = 0;

  constructor(
    private readonly server: Pick<ServerEvents, "sendEventTo">,
    private readonly logger: Pick<Logger, "write">,
    private readonly port = LINK_PORT,
  ) {}

  get state(): BrowserLinkState {
    return this.published;
  }

  /** Waits for the extension, or closes its connections. */
  update(isOn: boolean): void {
    if (isOn === (this.http !== null)) return;
    if (isOn) {
      this.listen();
      return;
    }
    this.http?.close();
    this.http = null;
    for (const { socket } of this.browsers) socket.close();
  }

  /** Sends a request through a browser. Resolves null, without sending it, when none is connected. */
  async send(request: Omit<LinkRequest, "id">): Promise<LinkReply | null> {
    const browser = this.pick();
    if (!browser) return null;
    this.lastId += 1;
    const id = this.lastId;
    const reply = await new Promise<LinkReply>((resolve) => {
      const timer = setTimeout(() => {
        resolve({
          id,
          error: `the browser sent no answer in ${ANSWER_MS / 1000} seconds`,
        });
      }, ANSWER_MS);
      browser.open.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      browser.socket.send(JSON.stringify({ ...request, id }));
    });
    browser.open.delete(id);
    if ("headers" in reply) this.noteSignIn(browser, reply);
    return reply;
  }

  /** Notes from the trade site's answer to a request of the app itself whether the app is signed in there. */
  noteAppSignIn(headers: AnswerHeaders): void {
    const isSignedIn = signedInFrom(headers["x-rate-limit-rules"]?.toString());
    if (isSignedIn === null || isSignedIn === this.isAppSignedIn) return;
    this.isAppSignedIn = isSignedIn;
    this.logger.write(
      `info [BrowserLink] Kalandra itself is ${isSignedIn ? "signed in to the trade site, so it does not use the browser" : "not signed in to the trade site"}. The site allows it ${limitsIn(headers)}`,
    );
    this.publish();
  }

  /** Returns the browser that is signed in to the trade site, or else one that has not shown it yet. */
  private pick(): Browser | undefined {
    const all = [...this.browsers];
    return (
      all.find(({ isSignedIn }) => isSignedIn === true) ??
      all.find(({ isSignedIn }) => isSignedIn === null) ??
      all.at(-1)
    );
  }

  private listen(): void {
    const http = createServer((req, res) => {
      const isExtension = this.isExtension(req);
      res.statusCode = isExtension ? 204 : 403;
      if (isExtension) res.setHeader("access-control-allow-origin", EXTENSION);
      res.end();
    });
    http.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (!this.isExtension(req) || this.http !== http) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      this.sockets.handleUpgrade(req, socket, head, (opened) => {
        this.accept(opened);
      });
    });
    http.on("error", (error) => {
      this.logger.write(
        `error [BrowserLink] Cannot wait for the browser extension: ${error.message}`,
      );
      if (this.http === http) this.http = null;
    });
    http.listen(this.port, "127.0.0.1");
    this.http = http;
  }

  // A page of a website sends its own origin, and only the extension has this one
  private isExtension({ headers, url }: IncomingMessage): boolean {
    return headers.origin === EXTENSION && url === LINK_PATH;
  }

  private accept(socket: WebSocket): void {
    const browser: Browser = { socket, isSignedIn: null, open: new Map() };
    this.browsers.add(browser);
    this.logger.write("info [BrowserLink] A browser is connected");
    this.publish();
    socket.on("message", (data) => {
      const reply = readReply(data);
      if (reply) browser.open.get(reply.id)?.(reply);
    });
    socket.on("error", (error) => {
      this.logger.write(`error [BrowserLink] ${error.message}`);
    });
    socket.on("close", () => {
      this.browsers.delete(browser);
      for (const [id, resolve] of browser.open) {
        resolve({ id, error: "the browser closed the connection" });
      }
      this.logger.write("info [BrowserLink] A browser is disconnected");
      this.publish();
    });
  }

  private noteSignIn(
    browser: Browser,
    { status, headers }: Extract<LinkReply, { status: number }>,
  ): void {
    const isSignedIn = signedInFrom(headers["x-rate-limit-rules"]);
    if (isSignedIn === null) {
      this.logger.write(
        `warn [BrowserLink] The trade site answered the browser with ${status} and without its limits`,
      );
      return;
    }
    if (isSignedIn === browser.isSignedIn) return;
    browser.isSignedIn = isSignedIn;
    this.logger.write(
      `info [BrowserLink] The browser is ${isSignedIn ? "" : "not "}signed in to the trade site, which allows ${limitsIn(headers)}`,
    );
    this.publish();
  }

  private publish(): void {
    const browser = this.pick();
    const state: BrowserLinkState = {
      isConnected: browser !== undefined,
      isSignedIn: browser?.isSignedIn ?? null,
      isAppSignedIn: this.isAppSignedIn === true,
    };
    const { isConnected, isSignedIn, isAppSignedIn } = this.published;
    const isSame =
      state.isConnected === isConnected &&
      state.isSignedIn === isSignedIn &&
      state.isAppSignedIn === isAppSignedIn;
    if (isSame) return;
    this.published = state;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::browser-link",
      payload: state,
    });
  }
}
