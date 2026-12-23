import { shallowRef } from "vue";
import { logToMain } from "@/web/background/log-to-main";

/** Why a page did not load, whose text is `browser.reason_<reason>` in `app_i18n.json`. */
export type LoadFailure =
  | "offline"
  | "dns"
  | "timeout"
  | "certificate"
  | "connection"
  | "other";

export type PageLoad =
  | { state: "loading"; url: string }
  | { state: "loaded" }
  | { state: "failed"; url: string; reason: LoadFailure; error: string }
  | { state: "error-status"; url: string; status: number };

/** The fields that Kalandra reads of Electron's `<webview>` events. */
export interface StartNavigationEvent {
  url: string;
  isMainFrame: boolean;
  isInPlace: boolean;
}
export interface NavigateEvent {
  url: string;
  httpResponseCode: number;
}
export interface FailLoadEvent {
  errorCode: number;
  errorDescription: string;
  validatedURL: string;
  isMainFrame: boolean;
}

// Chromium's error codes: https://source.chromium.org/chromium/chromium/src/+/main:net/base/net_error_list.h
const ABORTED = -3;
const REASONS = new Map<number, LoadFailure>([
  [-7, "timeout"],
  [-10, "connection"],
  [-20, "connection"],
  [-21, "connection"],
  [-105, "dns"],
  [-106, "offline"],
  [-107, "certificate"],
  [-109, "connection"],
  [-111, "connection"],
  [-118, "timeout"],
  [-130, "connection"],
  [-137, "dns"],
  [-138, "connection"],
  [-324, "connection"],
]);

/** Returns the reason that a Chromium error code stands for. */
export function loadFailure(errorCode: number): LoadFailure {
  const reason = REASONS.get(errorCode);
  if (reason) return reason;
  if (errorCode <= -100 && errorCode >= -104) return "connection";
  if (errorCode <= -200 && errorCode > -300) return "certificate";
  if (errorCode <= -800 && errorCode > -900) return "dns";
  return "other";
}

export function pageHost(url: string): string {
  return URL.parse(url)?.host ?? "";
}

/** Follows the page of a `<webview>` through its events, so the built-in browser can say why it is empty. */
export function usePageLoad() {
  const page = shallowRef<PageLoad>({ state: "loaded" });

  function start(url: string) {
    page.value = { state: "loading", url };
  }

  return {
    page,
    start,
    onStartNavigation(event: StartNavigationEvent) {
      if (event.isMainFrame && !event.isInPlace) start(event.url);
    },
    onNavigate({ url, httpResponseCode: status }: NavigateEvent) {
      if (status < 400) {
        page.value = { state: "loaded" };
        return;
      }
      page.value = { state: "error-status", url, status };
      log(url, `status ${status}`);
    },
    onFailLoad(event: FailLoadEvent) {
      const { errorCode, validatedURL: url } = event;
      // A new page or a download aborts the load before it
      if (!event.isMainFrame || errorCode === ABORTED) return;
      const error = `${event.errorDescription || "ERR_UNKNOWN"} (${errorCode})`;
      const reason = loadFailure(errorCode);
      page.value = { state: "failed", url, reason, error };
      log(url, error);
    },
    // Electron sends did-finish-load after a failed load too, so only a load without a result ends here
    onStopLoading() {
      if (page.value.state === "loading") page.value = { state: "loaded" };
    },
  };
}

// The rest of the address can hold a search, which the log does not need
function log(url: string, problem: string) {
  logToMain(
    "warn",
    `The built-in browser got ${problem} from ${pageHost(url)}`,
  );
}
