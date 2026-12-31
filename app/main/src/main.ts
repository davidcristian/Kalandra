"use strict";

import {
  app,
  desktopCapturer,
  dialog,
  session,
  systemPreferences,
} from "electron";
import { uIOhook } from "uiohook-napi";
import os from "node:os";
import path from "node:path";
import { startServer, eventPipe, httpRoutes, runKey } from "./server";
import { type ListenAddress, loopbackUrl, pageUrl } from "./listen-option";
import { pageAddresses, printNetworkLink } from "./network-link";
import { Logger } from "./RemoteLogger";
import { logRendererEntries } from "./renderer-log";
import { passHostConfig } from "./host-config";
import { GameCapture } from "./windowing/GameCapture";
import { TextReader } from "./windowing/TextReader";
import { reportAdministrator } from "./windowing/administrator";
import { ButtonShield } from "./windowing/ButtonShield";
import { CursorMover } from "./windowing/CursorMover";
import { ItemCopier } from "./windowing/ItemCopier";
import { ReadingInput } from "./windowing/ReadingInput";
import { GameWindow } from "./windowing/GameWindow";
import { OverlayWindow } from "./windowing/OverlayWindow";
import { limitPermissions } from "./windowing/page-permissions";
import { SettingsWindow } from "./windowing/SettingsWindow";
import { Shortcuts } from "./shortcuts/Shortcuts";
import { XboxControllers } from "./shortcuts/XboxControllers";
import { AccountLink } from "./account/AccountLink";
import {
  addPriceSharingRoutes,
  sendPriceChecks,
} from "./account/price-sharing";
import { addSavedPriceRoutes } from "./account/saved-prices";
import { AppUpdater } from "./AppUpdater";
import { AppTray } from "./AppTray";
import { BrowserLink } from "./browser-link";
import { BuiltInBrowserData } from "./built-in-browser-data";
import { CookieRequests } from "./cookie-requests";
import { OverlayVisibility } from "./windowing/OverlayVisibility";
import { GameLogWatcher } from "./host-files/GameLogWatcher";
import { HttpProxy } from "./proxy";
import { addFileUploadRoutes } from "./host-files/file-uploads";
import { FileWriter } from "./host-files/FileWriter";
import { runInputHook, startWhenReady } from "./startup";
import { nameUserAgent } from "./user-agent";
import { errorText, logUncaughtErrors } from "./uncaught-errors";
import { linuxDisplayBackend } from "./wayland/session";
import { resolveDesktopBackend } from "./wayland/wayland-backend";

if (!app.requestSingleInstanceLock()) {
  app.exit();
}

if (process.platform === "linux") {
  app.setDesktopName("io.github.davidcristian.kalandra.desktop");
}

if (process.platform !== "darwin") {
  app.disableHardwareAcceleration();
}
app.enableSandbox();
nameUserAgent(app);
let tray: AppTray;

async function ensureAccessibilityPermission(): Promise<boolean> {
  if (systemPreferences.isTrustedAccessibilityClient(false)) return true;

  // Trigger the system prompt
  systemPreferences.isTrustedAccessibilityClient(true);

  const maxWaitTime = 15000;
  const startTime = Date.now();

  return await new Promise((resolve) => {
    const interval = setInterval(() => {
      if (systemPreferences.isTrustedAccessibilityClient(false)) {
        clearInterval(interval);
        resolve(true);
      }

      if (Date.now() - startTime > maxWaitTime) {
        clearInterval(interval);
        resolve(false);
      }
    }, 1000);
  });
}

// A start fails only before logUncaughtErrors() runs, so the process's default handling reports it
void startWhenReady(
  app,
  process.platform,
  ensureAccessibilityPermission,
  async () => {
    const logger = new Logger(eventPipe);
    const settingsWindow = new SettingsWindow(
      eventPipe,
      logger,
      runKey,
      linuxDisplayBackend() === "wayland",
    );
    tray = new AppTray(eventPipe, logger, runKey, () => {
      settingsWindow.open();
    });
    logRendererEntries(eventPipe, logger);
    const desktop = await resolveDesktopBackend(
      logger,
      path.join(app.getPath("userData"), "apt-data"),
      { server: eventPipe },
    );
    settingsWindow.onFocus = desktop.shortcutsDeps.registrar?.syncBindings;
    if (desktop.dispose) {
      const disposeDesktop = desktop.dispose;
      let quitting = false;
      app.on("before-quit", (event) => {
        if (quitting) return;
        quitting = true;
        event.preventDefault();
        const timeout = new Promise<void>((resolve) => {
          setTimeout(resolve, 1500).unref();
        });
        void Promise.race([
          disposeDesktop().catch((error: unknown) => {
            logger.write(`warn [main] Cleanup failed: ${errorText(error)}`);
          }),
          timeout,
        ]).finally(() => {
          app.quit();
        });
      });
    }
    const poeWindow = new GameWindow(desktop.overlayHost);
    const appUpdater = new AppUpdater(eventPipe, logger);
    const browserLink = new BrowserLink(eventPipe, logger);
    const account = new AccountLink(eventPipe, logger);
    void account.start(); // It logs its own failure
    addSavedPriceRoutes(httpRoutes, account, logger);
    addPriceSharingRoutes(httpRoutes, account, logger);
    sendPriceChecks(eventPipe, account, logger);
    const cookieRequests = new CookieRequests();
    // eslint-disable-next-line no-new -- the proxy adds its route to the emitter it receives
    new HttpProxy(httpRoutes, logger, browserLink, cookieRequests);
    const builtInBrowser = new BuiltInBrowserData(
      eventPipe,
      logger,
      browserLink,
      cookieRequests,
      session.defaultSession,
    );
    addFileUploadRoutes(httpRoutes, logger);
    const fileWriter = new FileWriter(eventPipe, logger);
    const gameLogWatcher = new GameLogWatcher(eventPipe, logger);

    if (process.env.VITE_DEV_SERVER_URL) {
      try {
        // The production build defines VITE_DEV_SERVER_URL as null, so esbuild leaves this import out of its bundle
        const { installExtension, VUEJS_DEVTOOLS } = await import(
          "electron-devtools-installer"
        );
        await installExtension(VUEJS_DEVTOOLS);
        logger.write("info Vue Devtools installed");
      } catch (error) {
        logger.write(`error installing Vue Devtools: ${error}`);
      }
    }
    logUncaughtErrors(process, logger);

    const startOverlay = async () => {
      const overlay = new OverlayWindow(
        eventPipe,
        logger,
        poeWindow,
        desktop.overlayHost,
      );
      if (desktop.useGlobalHook) {
        // eslint-disable-next-line no-new -- the instance listens to key events from its constructor
        new OverlayVisibility(eventPipe, overlay);
      }
      const shortcuts = new Shortcuts(
        logger,
        overlay,
        poeWindow,
        eventPipe,
        desktop.shortcutsDeps,
      );
      const gameCapture = new GameCapture(
        logger,
        overlay,
        poeWindow,
        desktopCapturer,
      );
      session.defaultSession.setDisplayMediaRequestHandler(
        gameCapture.handleRequest,
      );
      shortcuts.onTrigger = gameCapture.takeTrigger;
      // eslint-disable-next-line no-new -- the instance listens to the page's messages from its constructor
      new ReadingInput(
        eventPipe,
        poeWindow,
        new ButtonShield(logger),
        gameCapture.takeClick,
      );
      // eslint-disable-next-line no-new -- as above
      new ItemCopier(
        eventPipe,
        overlay,
        shortcuts.copyItemText,
        new CursorMover(logger),
        logger,
      );
      reportAdministrator(eventPipe, logger);
      passHostConfig(eventPipe, {
        overlay,
        shortcuts,
        gameLogWatcher,
        fileWriter,
        gameCapture,
        textReader: new TextReader(eventPipe, logger),
        xboxControllers: new XboxControllers(eventPipe, logger),
        browserLink,
        builtInBrowser,
        logger,
      });
      if (desktop.useGlobalHook) runInputHook(app, uIOhook);
      let address: ListenAddress;
      try {
        address = await startServer(
          appUpdater,
          logger,
          overlay,
          browserLink,
          account,
          builtInBrowser,
          desktop.desktopShortcutsConfig,
        );
      } catch (error) {
        dialog.showErrorBox(
          "Kalandra cannot start",
          `Kalandra cannot start the local web server that serves its page.\n\n${String(error)}`,
        );
        app.quit();
        return;
      }
      logger.write(`info ${os.type()} ${os.release} / v${app.getVersion()}`);
      tray.setAddresses(() => pageAddresses(address));
      settingsWindow.pageUrl =
        process.env.VITE_DEV_SERVER_URL || `${pageUrl(address)}/index.html`;
      const ownPages = [settingsWindow.pageUrl, loopbackUrl(address)];
      builtInBrowser.ownOrigins = ownPages.map((page) => new URL(page).origin);
      // Before the first page loads, so the built-in browser never opens a site without it
      limitPermissions(session.defaultSession, ownPages);
      overlay.loadAppPage(address, runKey);
      printNetworkLink(address, runKey);
    };
    setTimeout(
      () => {
        startOverlay().catch((error: unknown) => {
          logger.write(
            `error [main] Cannot start the overlay: ${errorText(error)}`,
          );
        });
      },
      // fixes(linux): window is black instead of transparent
      process.platform === "linux" ? 1000 : 0,
    );
  },
);
