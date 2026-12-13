interface PeriodGame {
  sportId?: string;
  sport?: string;
  period?: number | string;
  periodDetail?: string;
}

function ordinal(value: number): string {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return `${value}st`;
  if (mod10 === 2 && mod100 !== 12) return `${value}nd`;
  if (mod10 === 3 && mod100 !== 13) return `${value}rd`;
  return `${value}th`;
}

/**
 * The label for a game's current period, in the words that sport uses.
 * Baseball and softball have innings; basketball and soccer have halves;
 * football and lacrosse have quarters; volleyball and tennis have sets.
 */
function periodNoun(sport: string): string {
  if (sport.includes("baseball") || sport.includes("softball")) return "Inning";
  // Women's college basketball plays four quarters; the men play two halves.
  if (sport.includes("wbball")) return "Quarter";
  if (sport.includes("bball") || sport.includes("basketball") || sport.includes("soccer")) return "Half";
  if (
    sport.includes("football") ||
    sport.includes("lacrosse") ||
    sport.includes("field hockey") ||
    sport.includes("fhockey")
  )
    return "Quarter";
  if (sport.includes("volleyball") || sport.includes("tennis")) return "Set";
  return "Period";
}

export function formatGamePeriod(game: PeriodGame): string {
  if (game.period === undefined || game.period === null || game.period === "") return "";

  const sport = `${game.sportId ?? ""} ${game.sport ?? ""}`.toLowerCase();
  const detail = (game.periodDetail ?? "").toLowerCase();
  const noun = periodNoun(sport);

  if (typeof game.period === "string") {
    // ESPN sometimes sends a ready-made label such as "2nd Period". Keep the
    // words correct for the sport instead of passing "inning" to a half.
    const text = game.period;
    if (noun !== "Inning" && /inning/i.test(text)) {
      return text.replace(/inning/i, noun);
    }
    if (noun !== "Period" && /period/i.test(text)) {
      return text.replace(/period/i, noun);
    }
    return text;
  }

  const number = game.period;

  if (noun === "Inning") {
    // ESPN writes "Top 7th" and "Bot 7th", so "bot" covers the bottom half.
    const half = detail.includes("top") ? "Top " : detail.includes("bot") ? "Bottom " : "";
    return half ? `${half}${ordinal(number)}` : `${ordinal(number)} Inning`;
  }

  return `${ordinal(number)} ${noun}`;
}
