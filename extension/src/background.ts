/** The extension's service worker. The browser starts it for a stash page, and stops it 30 seconds after the last message. */

import { loadGame } from "./game.ts";
import { serve } from "./session.ts";

const STASH_PAGE = "https://kalandra.ashoal.com/stash";

chrome.runtime.onConnect.addListener((port) => {
  serve(port);
  loadGame().catch((error: unknown) => {
    console.error("Cannot load the game data:", error);
  });
});

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: STASH_PAGE });
});
