import { computed, shallowRef, readonly } from "vue";
import { createGlobalState } from "@vueuse/core";
import { AppConfig, poeWebApi } from "@/web/Config";
import { Host } from "./IPC";
import { logToMain } from "./log-to-main";
import { readTradeData } from "@/web/price-check/trade/trade-response";

interface TradeLeague {
  id: string;
  text: string;
}

const PERMANENT_LEAGUES = ["Standard", "Hardcore"];

/** Returns the newest league, which the site lists before its Hardcore one, or the first league while there is none. */
function currentLeague(leagues: TradeLeague[]): TradeLeague {
  const isCurrent = ({ id }: TradeLeague) =>
    !PERMANENT_LEAGUES.includes(id) && !isPrivateLeague(id);
  return leagues.find(isCurrent) ?? leagues[0];
}

export const useLeagues = createGlobalState(() => {
  const isLoading = shallowRef(false);
  const error = shallowRef<string | null>(null);
  const tradeLeagues = shallowRef<TradeLeague[]>([]);

  const selectedId = computed<string | undefined>({
    get() {
      return tradeLeagues.value.length ? AppConfig().leagueId : undefined;
    },
    set(id) {
      AppConfig().leagueId = id;
    },
  });

  const selected = computed(() => {
    const { leagueId } = AppConfig();
    if (!leagueId) return undefined;
    const listed = tradeLeagues.value.some((league) => league.id === leagueId);
    return {
      id: leagueId,
      realm: AppConfig().realm,
      isPopular: listed && !isPrivateLeague(leagueId),
    };
  });

  async function load() {
    if (isLoading.value) return;
    isLoading.value = true;
    error.value = null;

    try {
      const response = await Host.proxy(
        `${poeWebApi()}/api/trade2/data/leagues`,
      );
      const leagues = await readTradeData<{ result: TradeLeague[] }>(response);
      tradeLeagues.value = leagues.result.map(({ id, text }) => ({ id, text }));

      const leagueIsAlive = tradeLeagues.value.some(
        (league) => league.id === selectedId.value,
      );
      if (!leagueIsAlive && !isPrivateLeague(selectedId.value ?? "")) {
        selectedId.value = currentLeague(tradeLeagues.value).id;
      }
    } catch (e) {
      console.warn("Cannot load the trade leagues:", e);
      error.value = (e as Error).message;
      logToMain("warn", `Cannot load the trade leagues: ${error.value}`);
    } finally {
      isLoading.value = false;
    }
  }

  return {
    isLoading,
    error,
    selectedId,
    selected,
    list: readonly(tradeLeagues),
    load,
  };
});

export function isPrivateLeague(id: string) {
  return /\(PL\d+\)$/.test(id);
}
