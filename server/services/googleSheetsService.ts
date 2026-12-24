import axios from 'axios';
import { JSDOM } from 'jsdom';
import { StandingsEntry } from '@shared/schema';
import { isMacMemberForSport } from '@shared/conferenceMembership';

/**
 * Service for fetching and processing data from Google Sheets or directly from MAC website
 */
export class GoogleSheetsService {
  // Temporary storage for ties data while processing
  private tempTies: {
    schoolId: string;
    confTies: number;
    overallTies: number;
  } | null = null;
  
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
    'temple': 'temple'
  };

  /**
   * Fetches standings data for a specific sport directly from the MAC website.
   * Throws when the page cannot be read or holds no standings table, so a failed
   * request is never mistaken for an empty but successful table.
   *
   * @param sportId The sport ID used in the URL path
   * @returns Array of standings entries
   */
  async fetchStandings(sportId: string): Promise<StandingsEntry[]> {
    console.log(`Fetching standings for ${sportId} directly from MAC website`);

    // Construct the URL to the MAC standings page
    const url = `https://getsomemaction.com/standings.aspx?path=${sportId}`;

    console.log(`Fetching data from URL: ${url}`);

    let response;
    try {
      response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        },
        timeout: 20000
      });
    } catch (error) {
      console.error(`Error fetching ${sportId} standings from MAC website:`, error);
      throw new Error(`${sportId} standings request failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    // Process the HTML data into standings entries. Parsing problems also throw.
    const standings = this.parseStandingsHtml(response.data, sportId);
    if (standings.length === 0) {
      throw new Error(`${sportId} standings page had no MAC member rows.`);
    }
    console.log(`Processed ${standings.length} standings entries for ${sportId}`);
    return standings;
  }

  /**
   * Processes MAC standings HTML into StandingsEntry objects. Only schools that
   * are MAC members in this sport are kept, so an affiliate appears only in
   * the sports it actually competes in. Throws when the page has no table.
   *
   * @param htmlData The raw HTML data from MAC website
   * @param sportId The sport ID for these standings
   * @param date Membership date used to check active affiliates
   * @returns Array of standings entries
   */
  parseStandingsHtml(htmlData: string, sportId: string, date: Date = new Date()): StandingsEntry[] {
    const standings: StandingsEntry[] = [];
    
    try {
      // Parse the HTML using jsdom
      const dom = new JSDOM(htmlData);
      const document = dom.window.document;
      
      // Find the standings table - looking for the sidearm-table class
      const table = document.querySelector('.sidearm-standings-table, .sidearm-table');
      
      if (!table) {
        throw new Error(`No standings table found for ${sportId}`);
      }
      
      // Find the rows in the table body
      const rows = table.querySelectorAll('tbody tr');
      console.log(`Found ${rows.length} data rows in the standings table`);
      
      // Process each data row
      rows.forEach((row, index) => {
        try {
          // Find all cells in the row, ignoring the responsive duplicates
          // (cells marked aria-hidden="true" are the mobile-only copies).
          const cells = Array.from(row.querySelectorAll('td')).filter(
            (c) => c.getAttribute('aria-hidden') !== 'true'
          );
          
          // Get team name from first cell - look for the team name span
          const teamNameCell = cells[0];
          let teamName = '';
          
          // Try to find team name in different possible elements
          const teamNameElement = teamNameCell.querySelector('.sidearm-table-team-name');
          if (teamNameElement) {
            teamName = teamNameElement.textContent?.trim() || '';
          } else {
            teamName = teamNameCell.textContent?.trim() || '';
          }
          
          // Clean up team name and determine school ID
          teamName = teamName.replace(/["""]/g, '').trim();
          const schoolId = this.getSchoolId(teamName);
          
          // Skip if we couldn't determine a school ID
          if (!schoolId) {
            console.warn(`Could not determine school ID for: ${teamName}`);
            return; // continue in forEach
          }

          // Keep only schools that are MAC members in this sport. A school that
          // is not a full member or an active affiliate in the sport is skipped.
          if (!isMacMemberForSport(schoolId, sportId, date)) {
            console.warn(`Skipped ${schoolId}: not a MAC member in ${sportId}`);
            return;
          }

          // Map columns by their (aria-hidden-filtered) header text so we pull
          // the conference and overall records from the right cells regardless of
          // how many intermediate W-L columns (home/away/etc.) the sport has.
          const headerCells = Array.from(
            (table as any).querySelectorAll('thead th')
          ).filter((c: any) => c.getAttribute('aria-hidden') !== 'true');
          const headers = headerCells.map((c: any) => c.textContent?.trim().toLowerCase() || '');
          const findCol = (pred: (h: string) => boolean) => headers.findIndex(pred);
          const confIdx = findCol((h) => h === 'conf' || h === 'conf.' || h.startsWith('conf'));
          const overallIdx = findCol((h) => h === 'overall' || h === 'overall.' || h.startsWith('overall'));

          const parseRecord = (text: string) => {
            const m = (text || '').trim().match(/(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?/);
            if (!m) return { wins: 0, losses: 0, ties: 0 };
            return {
              wins: parseInt(m[1]),
              losses: parseInt(m[2]),
              ties: m[3] ? parseInt(m[3]) : 0,
            };
          };

          const confRec = confIdx >= 0 ? parseRecord(cells[confIdx]?.textContent || '') : { wins: 0, losses: 0, ties: 0 };
          const overallRec = overallIdx >= 0 ? parseRecord(cells[overallIdx]?.textContent || '') : { wins: 0, losses: 0, ties: 0 };

          let confWins = confRec.wins;
          let confLosses = confRec.losses;
          let overallWins = overallRec.wins;
          let overallLosses = overallRec.losses;
          const tempConfTies = confRec.ties;
          const tempOverallTies = overallRec.ties;
          
          // Calculate winning percentages (for sports with ties, tie = 0.5 win)
          const confTotal = confWins + confLosses + tempConfTies;
          const overallTotal = overallWins + overallLosses + tempOverallTies;
          
          // In sports with ties, the formula is (W + T/2) / (W + L + T)
          const confWinPct = confTotal > 0 ? (confWins + tempConfTies * 0.5) / confTotal : 0;
          const overallWinPct = overallTotal > 0 ? (overallWins + tempOverallTies * 0.5) / overallTotal : 0;
          
          // Create unique ID for this standing entry
          const entryId = `${sportId}-${schoolId}-${Date.now()}-${index}`;
          
          // Create standings entry with ties if applicable
          standings.push({
            id: entryId,
            schoolId,
            sportId,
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
        } catch (rowError) {
          console.error(`Error processing row ${index}:`, rowError);
        }
      });
      
      // Sort by conference winning percentage (descending)
      standings.sort((a, b) => 
        b.conference.winningPercentage - a.conference.winningPercentage
      );
      
    } catch (error) {
      console.error('Error processing HTML data:', error);
      throw error;
    }
    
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