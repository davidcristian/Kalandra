/**
 * The extension's service worker. The browser starts it for a stash page and for each look for the app, and stops it 30
 * seconds after the last message.
 */

import { connectToApp, lookForApp } from "./app-link.ts";
import { loadGame } from "./game.ts";
import { serve } from "./session.ts";

const STASH_PAGE = "https://kalandra.ashoal.com/stash";

chrome.runtime.onConnect.addListener((port) => {
  serve(port);
  loadGame().catch((error: unknown) => {
    console.error("Cannot load the game data:", error);
  });
});

/** The shortest time that the browser allows. Each alarm starts the extension again, or keeps it running until the next. */
const ALARM_MINUTES = 0.5;

chrome.alarms.onAlarm.addListener(() => {
  void connectToApp(); // It never rejects
});
void chrome.alarms.create("app", { periodInMinutes: ALARM_MINUTES });
lookForApp();

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: STASH_PAGE });
});
