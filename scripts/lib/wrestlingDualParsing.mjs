/**
 * Official school schedule parser for wrestling dual-meet results and
 * tournament appearances.
 *
 * FloWrestling and Trackwrestling do not provide an authorized public API for
 * automatic match-level ingestion (Trackwrestling returns HTTP 406 and points
 * users to FloWrestling; neither offers public API credentials here). This
 * parser therefore reads only the official school schedule pages. Individual
 * records, weight classes and method-of-victory counts come from the schools'
 * published wrestling statistics PDFs via wrestlingStatsParsing.mjs.
 *
 * The Sidearm schedule page renders each contest as text such as:
 *   "Wrestling Fri, Dec 11 , Final 24 Win 13 Recap"
 *   "Wrestling Fri, Dec 18 , Final 6 Loss 31 Recap"
 *   "Wrestling Fri, Jan 8 , All Day vs David H. Lehman F&M Open"
 */

function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function stripScheduleHtml(html) {
  return decodeEntities(
    String(html ?? "")
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

const ITEM_START = /Wrestling\s+((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat),\s+[A-Z][a-z]{2}\s+\d{1,2})\s*,?\s*/g;

/**
 * Parse wrestling schedule HTML into dual results and tournament entries.
 * Nothing is invented: an item without a Final score or a tournament name is
 * treated as an upcoming/unknown event and kept only for its text.
 */
export function parseWrestlingSchedulePage(html) {
  const plain = stripScheduleHtml(html);
  const starts = [...plain.matchAll(ITEM_START)];
  const events = [];
  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const from = start.index + start[0].length;
    const to = index + 1 < starts.length ? starts[index + 1].index : Math.min(plain.length, from + 400);
    let segment = plain.slice(from, to).trim();
    const stop = segment.search(/\b(Composite|Skip Ad|Sports|Men's Sports|Women's Sports)\b/);
    if (stop >= 0) segment = segment.slice(0, stop).trim();
    if (!segment) continue;
    const dateText = start[1];
    const final = segment.match(/\bFinal\b\s*(\d+)\s*(Win|Loss|W|L)\s*(\d+)/i);
    if (final) {
      const outcome = /^w/i.test(final[2]) ? "win" : "loss";
      const teamScore = Number(final[1]);
      const opponentScore = Number(final[3]);
      const opponentMatch = segment.match(/\b(?:vs|at)\s+([^,]+?)(?:\s+(?:Recap|Final|Live|Watch|Box Score)\b|$)/i);
      events.push({
        type: "dual",
        date: dateText,
        outcome,
        teamScore: Number.isFinite(teamScore) ? teamScore : undefined,
        opponentScore: Number.isFinite(opponentScore) ? opponentScore : undefined,
        opponent: opponentMatch ? opponentMatch[1].trim() : undefined,
        raw: segment.slice(0, 160),
      });
      continue;
    }
    if (/\b(Open|Invitational|Invite|Classic|Championship|Championships|Tournament|Duals)\b/i.test(segment)) {
      const nameMatch = segment.match(/(?:vs|at)\s+([^,]+?)(?:\s+(?:Recap|Live|Watch|All Day|TBA)\b|$)/i);
      const placeMatch = segment.match(/\b(\d+)(?:st|nd|rd|th)\b/i);
      events.push({
        type: "tournament",
        date: dateText,
        name: nameMatch ? nameMatch[1].trim() : segment.slice(0, 100),
        ...(placeMatch ? { placement: Number(placeMatch[1]) } : {}),
        raw: segment.slice(0, 160),
      });
    }
  }
  return events;
}

/** Aggregate dual results and tournament finishes into team stat keys. */
export function summarizeWrestlingSchedule(events) {
  const list = Array.isArray(events) ? events : [];
  const duals = list.filter((event) => event.type === "dual");
  const tournaments = list.filter((event) => event.type === "tournament");
  const stats = {};
  if (duals.length > 0) {
    const wins = duals.filter((event) => event.outcome === "win").length;
    const losses = duals.filter((event) => event.outcome === "loss").length;
    stats.wrestlingDualWins = wins;
    stats.wrestlingDualLosses = losses;
    stats.wrestlingDualMeets = wins + losses;
  }
  if (tournaments.length > 0) {
    stats.wrestlingTournaments = tournaments.length;
    const placements = tournaments
      .map((event) => event.placement)
      .filter((value) => Number.isFinite(value) && value > 0);
    if (placements.length > 0) {
      stats.wrestlingTournamentPlacements = placements.length;
      stats.wrestlingBestTournamentFinish = Math.min(...placements);
    }
  }
  return stats;
}
