import axios from 'axios';
import * as cheerio from 'cheerio';
import { StandingsEntry } from '@shared/schema';
import { isMacMemberForSport, standingsMembershipDate } from '@shared/conferenceMembership';

/**
 * Service for fetching and processing data from Google Sheets or directly from MAC website
 */
export class GoogleSheetsService {
  // Known school name to ID mapping
  private readonly schoolNameToId: Record<string, string> = {
    'akron': 'akron',
    'zips': 'akron',
    'ball state': 'ballstate',
    'cardinals': 'ballstate',
    'bowling green': 'bowlinggreen',
    'bgsu': 'bowlinggreen',
    'falcons': 'bowlinggreen',
    'buffalo': 'buffalo',
    'bulls': 'buffalo',
    'central michigan': 'centralmichigan',
    'cmu': 'centralmichigan',
    'chippewas': 'centralmichigan',
    'eastern michigan': 'easternmichigan',
    'emu': 'easternmichigan',
    'eagles': 'easternmichigan',
    'kent state': 'kentstate',
    'ksu': 'kentstate',
    'golden flashes': 'kentstate',
    'massachusetts': 'massachusetts',
    'umass': 'massachusetts',
    'minutemen': 'massachusetts',
    'miami': 'miamioh',
    'miami (oh)': 'miamioh',
    'miami (ohio)': 'miamioh',
    'redhawks': 'miamioh',
    'sacramento state': 'sacramentostate',
    'sacramento st': 'sacramentostate',
    'ohio': 'ohio',
    'bobcats': 'ohio',
    'toledo': 'toledo',
    'rockets': 'toledo',
    'western michigan': 'westernmichigan',
    'wmu': 'westernmichigan',
    'broncos': 'westernmichigan',
    'northern illinois': 'northernillinois',
    'northern illinois university': 'northernillinois',
    'niu': 'northernillinois',
    // Add affiliate schools
    'james madison': 'jmu',
    'jamesmadison': 'jmu', // Make sure we use 'jmu' as the ID for James Madison
    'jmu': 'jmu',
    'dukes': 'jmu',
    'app state': 'appstate',
    'appalachian state': 'appstate',
    'appalachian': 'appstate',
    'mountaineers': 'appstate',
    'longwood': 'longwood',
    'lancers': 'longwood',
    'bellarmine': 'bellarmine',
    'knights': 'bellarmine',
    'chicago state': 'chicagostate',
    'chicago state university': 'chicagostate',
    'siu edwardsville': 'siuedwardsville',
    'siue': 'siuedwardsville',
    'lock haven': 'lockhaven',
    'george mason': 'georgemason',
    'gmu': 'georgemason',
    'rider': 'rider',
    'edinboro': 'edinboro',
    'cleveland state': 'clevelandstate',
    'csu': 'clevelandstate',
    'clarion': 'clarion',
    'bloomsburg': 'bloomsburg',
    'youngstown state': 'youngstownstate',
    'youngstown': 'youngstownstate',
    'detroit mercy': 'detroitmercy',
    'detroit': 'detroitmercy',
    'robert morris': 'robertmorris',
    'drake': 'drake',
    'omaha': 'omaha',
    'nebraska omaha': 'omaha',
    'nebraska-omaha': 'omaha',
    'temple': 'temple',
    'high point': 'highpoint',
    'uic': 'uic',
    'illinois chicago': 'uic',
  };

  /**
   * Fetches standings data for a specific sport directly from the MAC website.
   * Throws when the page cannot be read or holds no standings table, so a failed
   * request is never mistaken for an empty but successful table.
   *
   * @param sportId The sport ID used in the URL path
   * @returns Array of standings entries
   */
  // Only a few standings DOMs are parsed at once. The HTML pages are small,
  // but building 14 DOM trees at the same time used hundreds of megabytes.
  private parseSlots = 2;
  private parseWaiters: Array<() => void> = [];

  private async acquireParseSlot(): Promise<() => void> {
    if (this.parseSlots > 0) {
      this.parseSlots -= 1;
      return () => this.releaseParseSlot();
    }
    await new Promise<void>((resolve) => this.parseWaiters.push(resolve));
    return () => this.releaseParseSlot();
  }

  private releaseParseSlot(): void {
    const next = this.parseWaiters.shift();
    if (next) next();
    else this.parseSlots += 1;
  }

  async fetchStandings(sportId: string): Promise<StandingsEntry[]> {
    // Construct the URL to the MAC standings page
    const url = `https://getsomemaction.com/standings.aspx?path=${sportId}`;

    let response;
    try {
      response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        },
        timeout: 12000
      });
    } catch (error) {
      console.error(`Error fetching ${sportId} standings from MAC website:`, error);
      throw new Error(`${sportId} standings request failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    // Process the HTML data into standings entries. Parsing problems also throw.
    const release = await this.acquireParseSlot();
    let standings: StandingsEntry[];
    try {
      standings = this.parseStandingsHtml(response.data, sportId);
    } finally {
      release();
    }
    if (standings.length === 0) {
      throw new Error(`${sportId} standings page had no MAC member rows.`);
    }
    return standings;
  }

  /**
   * Processes MAC standings HTML into StandingsEntry objects. Only schools that
   * are MAC members in this sport for the page's season are kept. A missing
   * table, column or record is an error: zeroes are never substituted for
   * information the page does not show. Throws when the page cannot be parsed.
   *
   * @param htmlData The raw HTML data from MAC website
   * @param sportId The sport ID for these standings
   * @param date Membership date used to check active affiliates
   * @returns Array of standings entries
   */
  parseStandingsHtml(htmlData: string, sportId: string, date: Date = new Date()): StandingsEntry[] {
    const standings: StandingsEntry[] = [];
    // Cheerio parses the page with a small, single-threaded DOM and without a
    // browser window. This keeps memory far below the old jsdom parser.
    const $ = cheerio.load(htmlData);
    const table = $('.sidearm-standings-table, .sidearm-table').first();
    if (table.length === 0) {
      throw new Error(`No standings table found for ${sportId}`);
    }

    const pageTitle = $('title').text().replace(/\s+/g, ' ').trim();
    const seasonMatch = /^(20\d{2}(?:-\d{2})?)\b/.exec(pageTitle);
    const season = seasonMatch?.[1];
    const membershipDate = standingsMembershipDate(sportId, season, date);

    const rows = table.find('tbody tr').toArray();
    // Map columns once by (aria-hidden-filtered) header text so we pull the
    // conference and overall records from the right cells.
    const headers = table
      .find('thead th')
      .toArray()
      .filter((cell) => $(cell).attr('aria-hidden') !== 'true')
      .map((cell) => $(cell).text().trim().toLowerCase());
    const findCol = (pred: (h: string) => boolean) => headers.findIndex(pred);
    const confIdx = findCol((h) => h === 'conf' || h === 'conf.' || h.startsWith('conf'));
    const overallIdx = findCol((h) => h === 'overall' || h === 'overall.' || h.startsWith('overall'));
    if (confIdx < 0 || overallIdx < 0) {
      throw new Error(`${sportId} standings table is missing a conference or overall column.`);
    }

    const parseRecord = (text: string, label: string) => {
      // Official cells hold exactly W-L or W-L-T. Anything else (a blank cell,
      // "-", a dash placeholder or a header mismatch) is unavailable data.
      const compact = (text || '').replace(/\s+/g, '');
      const m = /^(\d+)-(\d+)(?:-(\d+))?$/.exec(compact);
      if (!m) {
        throw new Error(`${sportId} standings row has an unreadable ${label} record "${text.trim()}".`);
      }
      return {
        wins: parseInt(m[1], 10),
        losses: parseInt(m[2], 10),
        ties: m[3] ? parseInt(m[3], 10) : 0,
      };
    };

    rows.forEach((row, index) => {
      // Ignore responsive duplicate cells (aria-hidden="true").
      const cells = $(row)
        .find('td')
        .toArray()
        .filter((cell) => $(cell).attr('aria-hidden') !== 'true');
      const teamNameCell = cells[0];
      if (!teamNameCell) return;

      const teamNameElement = $(teamNameCell).find('.sidearm-table-team-name').first();
      let teamName = (teamNameElement.length ? teamNameElement.text() : $(teamNameCell).text()).trim();
      teamName = teamName.replace(/["\u201c\u201d]/g, '').trim();
      if (!teamName) {
        throw new Error(`${sportId} standings row ${index} has no team name.`);
      }
      const schoolId = this.getSchoolId(teamName);

      // Keep only schools that are MAC members in this sport for the season
      // the page shows (historical members included, current-only otherwise).
      if (!isMacMemberForSport(schoolId, sportId, membershipDate)) return;

      const confRec = parseRecord($(cells[confIdx]).text(), 'conference');
      const overallRec = parseRecord($(cells[overallIdx]).text(), 'overall');

      const confWins = confRec.wins;
      const confLosses = confRec.losses;
      const overallWins = overallRec.wins;
      const overallLosses = overallRec.losses;
      const tempConfTies = confRec.ties;
      const tempOverallTies = overallRec.ties;

      // In sports with ties, the formula is (W + T/2) / (W + L + T)
      const confTotal = confWins + confLosses + tempConfTies;
      const overallTotal = overallWins + overallLosses + tempOverallTies;
      const confWinPct = confTotal > 0 ? (confWins + tempConfTies * 0.5) / confTotal : 0;
      const overallWinPct = overallTotal > 0 ? (overallWins + tempOverallTies * 0.5) / overallTotal : 0;

      const entryId = `${sportId}-${schoolId}-${Date.now()}-${index}`;
      standings.push({
        id: entryId,
        schoolId,
        sportId,
        ...(season ? { season } : {}),
        conference: {
          wins: confWins,
          losses: confLosses,
          ties: tempConfTies > 0 ? tempConfTies : undefined,
          winningPercentage: confWinPct
        },
        overall: {
          wins: overallWins,
          losses: overallLosses,
          ties: tempOverallTies > 0 ? tempOverallTies : undefined,
          winningPercentage: overallWinPct
        }
      });
    });

    // Stable sort keeps the official order for teams with the same percentage.
    standings.sort((a, b) =>
      b.conference.winningPercentage - a.conference.winningPercentage
    );
    return standings;
  }

  /**
   * Helper to determine school ID from name
   */
  private getSchoolId(name: string): string {
    const lowercaseName = name.toLowerCase().trim();

    // First check exact matches in our mapping
    if (this.schoolNameToId[lowercaseName]) {
      return this.schoolNameToId[lowercaseName];
    }

    // Check for partial matches
    for (const [key, id] of Object.entries(this.schoolNameToId)) {
      if (lowercaseName.includes(key)) {
        return id;
      }
    }

    // Last resort: clean up the name and use it as ID
    return lowercaseName.replace(/[^a-z0-9]/g, '');
  }
}

// Export a singleton instance
export const googleSheetsService = new GoogleSheetsService();
