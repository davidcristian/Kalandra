import type { Stat } from "@/assets/data";
import type { StatFilter } from "./interfaces";

/** Returns the option of a stat filter, with every option of the same text when the trade site searches it by value. */
export function statOption(stat: Stat, value: number): StatFilter["option"] {
  if (!stat.trade.byValue) return { value };

  const text = stat.matchers.find((m) => m.value === value)?.string;
  return {
    value,
    searchedValues: stat.matchers.flatMap((m) =>
      m.string === text && m.value !== undefined ? [m.value] : [],
    ),
  };
}

/** Returns a query for each value the option is searched by, or undefined for a stat that is not searched by option value. */
export function optionValueQueries(stat: StatFilter) {
  return stat.option?.searchedValues?.map((value) => ({
    id: stat.tradeId[0],
    value: { min: value, max: value },
    disabled: stat.disabled,
  }));
}
