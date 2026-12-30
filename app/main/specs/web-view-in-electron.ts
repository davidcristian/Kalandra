/**
 * Runs in Electron for `web-view-electron.test.ts`: opens made-up pages in the web view of a hidden window and writes
 * what became of them to the file `results.json` in the folder that the last argument names.
 */

import {
  app,
  BrowserWindow,
  session,
  type WebContents,
  type WebFrameMain,
} from "electron";
import { EventEmitter, once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { SIGNED_OUT } from "../../ipc/account";
import { NO_LINK } from "../../ipc/browser-link";
import { loopbackUrl } from "../src/listen-option";
import { Logger } from "../src/RemoteLogger";
import { eventPipe, runKey, server, startServer } from "../src/server";
import { isOverlayUserAgent, nameOverlayWindow } from "../src/user-agent";
import { loadOwnPage } from "../src/windowing/own-page";
import { limitWebViews } from "../src/windowing/web-view";

const TRADE_SITE = "https://www.pathofexile.com/trade2";
const SIGN_IN_FRAME = "https://sign-in.test/frame";
const TEXT_PAGE =
  'URL.createObjectURL(new Blob(["text"], { type: "text/html" }))';

/** Stands in for the trade site and a site that it signs in through. Every other `https:` address gets a 404. */
function answer({ url, method }: Request): Response {
  const headers = { "content-type": "text/html" };
  if (url === "https://sign-in.test/check" && method === "POST") {
    const location = "https://www.pathofexile.com/signed-in";
    return new Response(null, { status: 303, headers: { location } });
  }
  if (url === TRADE_SITE) {
    const body = `<iframe src="${SIGN_IN_FRAME}"></iframe>`;
    return new Response(body, { headers });
  }
  const isPage =
    url === SIGN_IN_FRAME || url === "https://www.pathofexile.com/signed-in";
  return new Response("text", { status: isPage ? 200 : 404, headers });
}

/** Runs in a page, and returns what it is and what it gets from Kalandra's server. */
async function readRights(server: string) {
  const config = await fetch(`${server}/config`).then(
    (response) => response.status,
    () => "failed",
  );
  const events = await new Promise<string>((resolve) => {
    const socket = new WebSocket(`${server.replace("http", "ws")}/events`);
    socket.onopen = () => {
      resolve("open");
    };
    socket.onerror = () => {
      resolve("failed");
    };
  });
  return { origin: self.origin, config, events };
}

/** Runs in a page, and returns what a worker and three frames without a request of their own show. */
async function readParts() {
  const page = (type: string, text: string) =>
    URL.createObjectURL(new Blob([text], { type }));
  const worker = new Worker(page("text/javascript", 'postMessage("worker")'));
  const fromWorker = await new Promise((resolve) => {
    worker.onmessage = ({ data }) => {
      resolve(data);
    };
    worker.onerror = () => {
      resolve("failed");
    };
  });
  const textOf = async (attributes: Record<string, string>) => {
    const frame = Object.assign(document.createElement("iframe"), attributes);
    const loaded = new Promise((resolve) => {
      frame.onload = resolve;
      setTimeout(resolve, 5000);
    });
    document.body.append(frame);
    await loaded;
    return frame.contentDocument?.body;
  };
  const blank = await textOf({ src: "about:blank" });
  blank?.append("blank");
  const blob = await textOf({ src: page("text/html", "blob") });
  const srcdoc = await textOf({ srcdoc: "srcdoc" });
  const frames = [blank, blob, srcdoc].map((body) => body?.textContent);
  return [fromWorker, ...frames];
}

async function main(folder: string) {
  const logger = new Logger(eventPipe);
  const address = await startServer(
    { info: { state: "checking-for-update" } },
    logger,
    { focus: { game: false, overlay: false } },
    { state: NO_LINK },
    { state: SIGNED_OUT },
  );
  const ownPage = loopbackUrl(address);
  const received: string[] = [];
  server.on("request", (req, res) => {
    if (req.url !== "/config") return;
    const name = isOverlayUserAgent(req.headers["user-agent"]);
    res.on("finish", () => {
      received.push(`${req.url} ${res.statusCode} overlay: ${name}`);
    });
  });
  server.on("upgrade", (req) => {
    const name = isOverlayUserAgent(req.headers["user-agent"]);
    received.push(`${req.url} overlay: ${name}`);
  });
  session.defaultSession.protocol.handle("https", answer);

  const window = new BrowserWindow({
    show: false,
    webPreferences: { webviewTag: true },
  });
  const element = window.webContents;
  const stops = new EventEmitter();
  nameOverlayWindow(element);
  const log = {
    write: (line: string) => {
      stops.emit("line", line);
    },
  };
  let now = 0;
  // Each stop comes a minute after the last one, so the log names every one
  limitWebViews(element, log, () => (now += 60_000));
  fs.writeFileSync(path.join(folder, "index.html"), "<body></body>");
  await loadOwnPage(window, runKey, `${ownPage}/index.html`);

  /** Opens the trade site in a new web view. */
  async function openTradeSite(): Promise<WebContents> {
    const attached = once(element, "did-attach-webview");
    await element.executeJavaScript(`
      document.body.replaceChildren();
      view = document.createElement("webview");
      view.src = "${TRADE_SITE}";
      document.body.append(view);
      null`);
    const page = (await attached)[1] as WebContents;
    await once(page, "did-finish-load");
    return page;
  }

  /** Runs `code` in a new web view's element, page or frame, and returns the address that the web view then shows. */
  async function addressAfter(by: "element" | "page" | "frame", code: string) {
    const page = await openTradeSite();
    const frames: Record<typeof by, WebContents | WebFrameMain | undefined> = {
      element,
      page: page.mainFrame,
      frame: page.mainFrame.frames.find(({ url }) => url === SIGN_IN_FRAME),
    };
    const ended = Promise.race([
      once(stops, "line"),
      once(page, "did-navigate"),
    ]);
    await frames[by]?.executeJavaScript(`${code}; null`, true);
    await ended;
    // The line is written while the load that it names starts
    if (page.isLoadingMainFrame()) await once(page, "did-stop-loading");
    return { address: page.getURL(), page };
  }

  const kept: Record<string, string> = {};
  for (const [name, by, code] of [
    ["element: src about:blank", "element", 'view.src = "about:blank"'],
    ["element: src blob:", "element", `view.src = ${TEXT_PAGE}`],
    [
      "element: loadURL about:blank",
      "element",
      'view.loadURL("about:blank").catch(() => {})',
    ],
    ["page: blob:", "page", `location.href = ${TEXT_PAGE}`],
    ["page: blob: by window.open", "page", `open(${TEXT_PAGE}, "_self")`],
    ["frame: blob: as the top page", "frame", `top.location = ${TEXT_PAGE}`],
  ] as const) {
    kept[name] = (await addressAfter(by, code)).address;
  }

  const signIn = `document.body.innerHTML =
      '<form method="post" action="https://sign-in.test/check"></form>';
    document.forms[0].submit()`;
  const signedIn = (await addressAfter("page", signIn)).address;

  const run = `(${readRights.toString()})("${ownPage}")`;
  const blank = 'location.href = "about:blank"';
  const byPage = await addressAfter("page", blank);
  const blankByPage = await byPage.page.executeJavaScript(run);
  const byFrame = await addressAfter("frame", `top.${blank}`);
  const blankByFrame = await byFrame.page.executeJavaScript(run);
  const tradeSite = await openTradeSite();

  return {
    kept,
    signedIn,
    parts: await tradeSite.executeJavaScript(`(${readParts.toString()})()`),
    blankPages: [byPage.address, byFrame.address],
    rights: {
      blankByPage,
      blankByFrame,
      tradeSite: await tradeSite.executeJavaScript(run),
      overlay: await element.executeJavaScript(run),
    },
    received,
  };
}

const folder = process.argv.at(-1) ?? "";
app.setPath("userData", path.join(folder, "user-data"));
app.commandLine.appendSwitch(
  "host-resolver-rules",
  "MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
);
app.disableHardwareAcceleration();
app.enableSandbox();
void app
  .whenReady()
  .then(async () => await main(folder))
  .catch((error: unknown) => ({ error: String(error) }))
  .then((results) => {
    fs.writeFileSync(
      path.join(folder, "results.json"),
      JSON.stringify(results),
    );
    app.exit();
  });
