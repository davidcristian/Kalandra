/** Passes each finished price check to main as a sample, while the user shares them. It asks the trade site for nothing. */

import { toRaw } from "vue";
import type { SampleOrigin } from "@ipc/price-sample";
import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { isPrivateLeague } from "@/web/background/Leagues";
import { logToMain } from "@/web/background/log-to-main";
import { tradeApi } from "../trade/search-site";
import type { TradeRequest } from "../trade/trade-request";
import {
  buildSample,
  type SampleSource,
  type SearchAnswers,
  type StartedSearch,
} from "./build-sample";
import { sampleItem } from "./sample-item";

/** The searches that main got. The same answer comes again when the user repeats a price check within 5 minutes. */
const shared = new WeakSet<object>();
const checks = new WeakMap<ParsedItem, { check: string; search: number }>();

/** Returns whether a price check in `league` becomes a sample: the user agreed to it, and the league is not private. */
function sharesSearches(league: string): boolean {
  const { value: state } = Host.account;
  const isOn = state.status === "signed-in" && state.account?.sharing === true;
  return isOn && !isPrivateLeague(league);
}

/** Counts the searches with each item, which the window keeps as one object while the user changes the filters. */
function countSearch(item: ParsedItem): { check: string; search: number } {
  const key = toRaw(item);
  const { check, search } = checks.get(key) ?? {
    check: crypto.randomUUID(),
    search: 0,
  };
  const counted = { check, search: search + 1 };
  checks.set(key, counted);
  return counted;
}

function sourceOf(item: ParsedItem, source: SampleOrigin): SampleSource {
  const { language, realm } = AppConfig();
  return {
    id: crypto.randomUUID(),
    ...countSearch(item),
    app: Host.version.value,
    source,
    site: tradeApi().host,
    language,
    realm,
  };
}

/** Runs `task`, and only logs its error, so that a fault here cannot end a price check. */
function orLog<T>(task: () => T): T | undefined {
  try {
    return task();
  } catch (error) {
    logToMain("error", `Cannot share a price check: ${String(error)}`);
    return undefined;
  }
}

/**
 * Reads the item of a search that starts. Returns the function that sends the sample once every answer is there, or
 * undefined when the search does not become one.
 */
export function startSample(
  item: ParsedItem,
  request: TradeRequest,
  league: string,
  origin: SampleOrigin,
): ((answers: SearchAnswers) => void) | undefined {
  return orLog((): ((answers: SearchAnswers) => void) | undefined => {
    if (!sharesSearches(league)) return undefined;
    const started = { item: sampleItem(item), request, league };
    const source = sourceOf(item, origin);
    return (answers) => {
      if (shared.has(answers.answer)) return;
      shared.add(answers.answer);
      orLog(() => {
        send(started, answers, source);
      });
    };
  });
}

/** Returns what makes a sample of a finished `searchPrice()`, during which nobody can change `item`. */
export function shareFinished(
  item: ParsedItem,
  league: string,
  origin: SampleOrigin,
) {
  return (request: TradeRequest, answers: SearchAnswers): void => {
    startSample(item, request, league, origin)?.(answers);
  };
}

function send(
  started: StartedSearch,
  answers: SearchAnswers,
  source: SampleSource,
): void {
  const now = Date.now();
  Host.sendEvent({
    name: "CLIENT->MAIN::price-sample",
    payload: buildSample(started, answers, source, now),
  });
}
