/**
 * The extension's service worker. The browser starts it for a stash page and for each look for the app, and stops it 30
 * seconds after the last message.
 */

import { connectToApp } from "./app-link.ts";
import { loadGame } from "./game.ts";
import { serve } from "./session.ts";

const STASH_PAGE = "https://kalandra.ashoal.com/stash";

chrome.runtime.onConnect.addListener((port) => {
  serve(port);
  loadGame().catch((error: unknown) => {
    console.error("Cannot load the game data:", error);
  });
});

/** The time between two looks for the app, the shortest that the browser allows. */
const LOOK_MINUTES = 0.5;

chrome.alarms.onAlarm.addListener(() => {
  void connectToApp(); // It never rejects
});
void chrome.alarms.create("app", { periodInMinutes: LOOK_MINUTES });
void connectToApp();

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: STASH_PAGE });
});
