import type { Game } from "@shared/schema";

export type PossessionSide = "home" | "away";

export function isFootballGame(game: Pick<Game, "sportId" | "sport">): boolean {
  return `${game.sportId ?? ""} ${game.sport ?? ""}`.toLowerCase().includes("football");
}

/**
 * Football team with the ball while the game is live. Returns null when the
 * feed has no clear possession (pregame, final, or between drives), so the UI
 * never has to guess.
 */
export function getPossessionSide(
  game: Pick<Game, "status" | "sportId" | "sport" | "possession">,
): PossessionSide | null {
  if (game.status !== "live" || !isFootballGame(game)) return null;
  return game.possession === "home" || game.possession === "away" ? game.possession : null;
}
