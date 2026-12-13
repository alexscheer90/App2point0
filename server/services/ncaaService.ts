import axios from "axios";

const NCAA_GAME_BASE = "https://data.ncaa.com/casablanca/game";

export async function fetchNcaaBoxscore(gameId: string) {
  const url = `${NCAA_GAME_BASE}/${gameId}/boxscore.json`;
  const response = await axios.get(url, {
    headers: {
      "User-Agent": "App2point0 NCAA proxy",
    },
  });
  return response.data;
}
