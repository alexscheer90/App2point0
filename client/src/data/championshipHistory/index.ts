import type { ChampionList } from "./types";
import { ballSportsChampions } from "./ballSports";
import { fallSportsChampions } from "./fallSports";
import { winterSportsChampions } from "./winterSports";
import { springSportsChampions } from "./springSports";

export type { ChampionKind, ChampionList, ChampionYear } from "./types";

/** All MAC championship lists, grouped by sport on the Championship History page. */
export const CHAMPIONSHIP_HISTORY: ChampionList[] = [
  ...ballSportsChampions,
  ...fallSportsChampions,
  ...winterSportsChampions,
  ...springSportsChampions,
];

export function getChampionLists(sportId: string): ChampionList[] {
  return CHAMPIONSHIP_HISTORY.filter((list) => list.sportId === sportId);
}
