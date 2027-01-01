import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';
import * as cheerio from 'cheerio';
import { Game, NewsItem, StandingsEntry, Player, TeamStat } from '@shared/schema';
import { dedupeGames } from '@shared/gameMatching';
import { JSDOM } from 'jsdom';
import RssParser from 'rss-parser';
import { calendarStatusFromText } from '../lib/gameStatus';
import { isAllowedImportUrl } from '../lib/urlAllowlist';

/** Stop an import redirect before it can leave the allowed hosts. */
function guardImportRedirect(options: { href?: string; protocol?: string; hostname?: string; host?: string; path?: string; pathname?: string }): void {
  const target =
    typeof options?.href === 'string'
      ? options.href
      : `${options?.protocol ?? 'https:'}//${options?.hostname ?? options?.host ?? ''}${options?.path ?? options?.pathname ?? ''}`;
  if (!isAllowedImportUrl(target)) {
    throw new Error('Import redirect left the allowlist.');
  }
}

const IMPORT_REDIRECT_CHECK = { beforeRedirect: guardImportRedirect };

/**
 * A broadcast link that the MAC calendar writes in the game description, for
 * example "Streaming Video: https://www.espn.com/watch/player/_/id/123".
 * The feed has no separate field for these, so they are read from the text.
 */
function descriptionLink(description: string, label: string): string {
  if (!description) return '';
  const match = description.match(new RegExp(`${label}\\s*:\\s*(https?:\\/\\/[^\\s<>]+)`, 'i'));
  return match ? match[1].trim() : '';
}

/**
 * Data Importer Service
 * 
 * Provides functionality similar to Google Sheets/Excel's data import capabilities
 * to fetch, parse and structure data from external websites.
 */
export class DataImporter {
  /**
   * Fetches and parses an RSS feed from a given URL
   * 
   * @param url The URL of the RSS feed
   * @returns Array of structured news items
   */
  async importRssFeed(url: string): Promise<NewsItem[]> {
    try {
      console.log(`Fetching RSS feed from: ${url}`);
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mobile-MACtion-App/1.0',
          'Accept': 'application/xml, text/xml, */*'
        },
        timeout: 20000,
        ...IMPORT_REDIRECT_CHECK,
      });
      
      const xmlData = response.data;
      console.log(`RSS response type: ${typeof xmlData}`);
      console.log(`RSS starts with: ${xmlData.substring(0, 100)}`);
      
      const options = {
        ignoreAttributes: false,
        attributeNamePrefix: "_",
        parseAttributeValue: true
      };
      
      const parser = new XMLParser(options);
      const result = parser.parse(xmlData);
      
      if (!result || !result.rss || !result.rss.channel || !result.rss.channel.item) {
        console.warn('RSS feed format not recognized:', result);
        return [];
      }
      
      // Make sure items is an array even if there's only one item
      const items = Array.isArray(result.rss.channel.item) 
        ? result.rss.channel.item 
        : [result.rss.channel.item];
      
      console.log(`Number of items in RSS feed: ${items.length}`);
      
      return items.map((item: any, index: number): NewsItem => {
        // Extract the first image from the description if available
        let imageUrl = '';
        if (item.description) {
          const dom = new JSDOM(`<div>${item.description}</div>`);
          const imgElement = dom.window.document.querySelector('img');
          if (imgElement && imgElement.src) {
            imageUrl = imgElement.src;
          }
        }
        
        // Clean description - remove HTML tags
        let description = item.description || '';
        description = description.replace(/<[^>]*>/g, ' ').trim();
        description = description.replace(/\\s+/g, ' ');
        
        // Use pubDate if available
        const pubDate = item.pubDate || new Date().toISOString();
        const date = new Date(pubDate);
        
        return {
          id: `imported-${Date.now()}-${index}`,
          title: item.title || 'Untitled',
          summary: description.substring(0, 150) + (description.length > 150 ? '...' : ''),
          content: description,
          publishedAt: date.toISOString(),
          imageUrl: imageUrl,
          url: item.link || '',
          schoolId: 'auto-detect', // Will be set by the caller
        };
      });
    } catch (error) {
      console.error('Error importing RSS feed:', error);
      return [];
    }
  }
  
  /**
   * Scrapes HTML tables from a webpage and converts them to structured data
   * 
   * @param url The URL of the webpage containing the table
   * @param tableSelector CSS selector to find the table
   * @param headerMapping Maps table headers to data fields
   * @returns Array of structured objects based on the table data
   */
  async importHtmlTable<T>(
    url: string, 
    tableSelector: string, 
    headerMapping: Record<string, keyof T>
  ): Promise<T[]> {
    try {
      console.log(`Fetching HTML table from: ${url} with selector: ${tableSelector}`);
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mobile-MACtion-App/1.0'
        },
        timeout: 20000,
        ...IMPORT_REDIRECT_CHECK,
      });
      
      const $ = cheerio.load(response.data);
      const results: T[] = [];
      
      // Find all tables matching the selector
      const tables = $(tableSelector);
      if (tables.length === 0) {
        console.warn(`No table found at selector: ${tableSelector}`);
        return [];
      }
      
      console.log(`Found ${tables.length} tables matching selector`);
      
      // Process each table that matches our selector
      tables.each((tableIndex, tableElement) => {
        const table = $(tableElement);
        
        // For MAC website, we need to handle complex tables
        // First, let's check if we have a section header row (like CONFERENCE and OVERALL headers)
        const theadRows = table.find('thead tr');
        const sectionHeaderRow = theadRows.first();
        const hasTheadSections = theadRows.length > 1;
        
        // Determine columns and their meanings based on table structure
        let columnMapping: { [index: number]: keyof T } = {};
        
        if (hasTheadSections) {
          // Complex MAC-style table with multiple header rows
          console.log(`Processing complex table with multiple header rows`);
          
          // First, process the section headers (CONFERENCE, OVERALL)
          const sectionHeaders: { [index: number]: string } = {};
          let currentColIndex = 0;
          
          sectionHeaderRow.find('th').each((_, cell) => {
            const colspan = parseInt($(cell).attr('colspan') || '1');
            const sectionText = $(cell).text().trim().toUpperCase();
            
            // Map this section to multiple columns based on colspan
            for (let i = 0; i < colspan; i++) {
              sectionHeaders[currentColIndex + i] = sectionText;
            }
            
            currentColIndex += colspan;
          });
          
          // Now process the actual column headers from the next row
          const columnHeaderRow = theadRows.eq(1);
          currentColIndex = 0;
          
          columnHeaderRow.find('th').each((_, cell) => {
            const colspan = parseInt($(cell).attr('colspan') || '1');
            const headerText = $(cell).text().trim();
            const section = sectionHeaders[currentColIndex] || '';
            
            let mappedKey: keyof T | undefined;
            
            // Special handling for MAC website
            if (section === 'CONFERENCE' || section === 'CONF') {
              // These are conference columns
              if (headerText === 'W') {
                mappedKey = headerMapping['Conf W'];
              } else if (headerText === 'L') {
                mappedKey = headerMapping['Conf L'];
              } else if (headerText === 'PCT' || headerText === 'PCT.') {
                mappedKey = headerMapping['Win %'];
              } else {
                mappedKey = headerMapping[headerText];
              }
            } else if (section === 'OVERALL') {
              // These are overall columns
              if (headerText === 'W') {
                mappedKey = headerMapping['W'];
              } else if (headerText === 'L') {
                mappedKey = headerMapping['L'];
              } else if (headerText === 'PCT' || headerText === 'PCT.') {
                mappedKey = headerMapping['Win %'];
              } else {
                mappedKey = headerMapping[headerText];
              }
            } else {
              // Regular column header
              mappedKey = headerMapping[headerText];
            }
            
            if (mappedKey) {
              for (let i = 0; i < colspan; i++) {
                columnMapping[currentColIndex + i] = mappedKey;
              }
            }
            
            currentColIndex += colspan;
          });
        } else {
          // Simple table with a single header row
          console.log(`Processing simple table with single header row`);
          
          // Find all headers in the first row
          const headerRow = table.find('tr').first();
          const headers: string[] = [];
          
          headerRow.find('th').each((_, cell) => {
            headers.push($(cell).text().trim());
          });
          
          console.log(`Table headers found: ${headers.join(', ')}`);
          
          // Map each column to the appropriate property
          headers.forEach((header, index) => {
            const mappedKey = headerMapping[header];
            if (mappedKey) {
              columnMapping[index] = mappedKey;
            }
          });
        }
        
        // Find all data rows - skip header rows
        let dataRows = table.find('tbody tr');
        if (dataRows.length === 0) {
          // If no tbody, just get all rows except the header row(s)
          dataRows = table.find('tr').slice(theadRows.length || 1);
        }
        
        // Process each data row
        dataRows.each((_, row) => {
          const rowData = {} as any;
          
          // Special handling for MAC website - check for team name in a nested div
          const cells = $(row).find('td');
          const firstCell = cells.first();
          const teamNameElement = firstCell.find('.sidearm-table-team-name');
          
          if (teamNameElement.length > 0) {
            // Found a team name in a special element
            const teamName = teamNameElement.text().trim();
            const teamLogo = firstCell.find('img').attr('src');
            const schoolIdKey = columnMapping[0] as keyof T;
            
            if (schoolIdKey) {
              rowData[schoolIdKey] = teamName;
            }
          }
          
          // Process all cells in the row
          cells.each((colIndex, cell) => {
            // Skip the first cell if we already processed it for a team name
            if (colIndex === 0 && teamNameElement.length > 0) return;
            
            const mappedKey = columnMapping[colIndex];
            if (mappedKey) {
              rowData[mappedKey] = $(cell).text().trim();
            }
          });
          
          // Only add non-empty rows
          if (Object.keys(rowData).length > 0) {
            results.push(rowData as T);
          }
        });
      });
      
      console.log(`Imported ${results.length} total rows from all tables`);
      return results;
    } catch (error) {
      console.error('Error importing HTML table:', error);
      return [];
    }
  }
  
  /**
   * Imports standings data from a website
   * 
   * @param url The URL of the standings page
   * @param sportId The sport these standings are for
   * @returns Array of standings entries
   */
  async importStandings(url: string, sportId: string): Promise<StandingsEntry[]> {
    // We need to use a custom type that matches the HTML table columns
    // and then transform it to match the StandingsEntry schema
    type HtmlStandingsRow = {
      schoolId: string;
      teamName: string;
      wins: number;
      losses: number;
      conferenceWins: number;
      conferenceLosses: number;
      winPercentage: number;
      homeRecord: string;
      awayRecord: string;
      streak: string;
      pointsFor: number;
      pointsAgainst: number;
    };
    
    // Header mapping for HTML table columns to our intermediate type
    const headerMapping: Record<string, keyof HtmlStandingsRow> = {
      'School': 'schoolId',
      'Team': 'teamName',
      'TEAM': 'schoolId', // MAC website uses uppercase
      // Conference columns
      'W': 'conferenceWins', // In the Conference section this is conf wins
      'L': 'conferenceLosses', // In the Conference section this is conf losses
      'PCT': 'winPercentage',
      'Pct': 'winPercentage',
      'Win %': 'winPercentage',
      'Conf': 'conferenceWins', // Some tables use this for conference record
      'CONF': 'conferenceWins', // MAC website uses uppercase
      // Overall columns
      'Overall': 'wins', // Some tables use this for overall record
      'OVERALL': 'wins', // MAC website uses uppercase
      'Home': 'homeRecord',
      'Away': 'awayRecord',
      'Streak': 'streak',
      'PF': 'pointsFor',
      'PA': 'pointsAgainst'
    };
    
    const results = await this.importHtmlTable<HtmlStandingsRow>(
      url,
      'table.sidearm-standings-table, table.sidearm-table, table.standings, table.conference-standings, .table-standings', // Updated MAC website selectors
      headerMapping
    );
    
    return results.map((entry, index) => {
      // Extract conference and overall records based on schema structure
      const conferenceWins = parseInt(String(entry.conferenceWins || 0));
      const conferenceLosses = parseInt(String(entry.conferenceLosses || 0));
      const overallWins = parseInt(String(entry.wins || 0));
      const overallLosses = parseInt(String(entry.losses || 0));
      
      return {
        id: `imported-${sportId}-${Date.now()}-${index}`,
        schoolId: entry.schoolId || 'unknown',
        sportId: sportId,
        conference: {
          wins: conferenceWins,
          losses: conferenceLosses,
          winningPercentage: conferenceWins + conferenceLosses > 0 
            ? conferenceWins / (conferenceWins + conferenceLosses) 
            : 0
        },
        overall: {
          wins: overallWins,
          losses: overallLosses,
          winningPercentage: overallWins + overallLosses > 0 
            ? overallWins / (overallWins + overallLosses) 
            : 0
        }
      };
    });
  }
  
  /**
   * Imports team statistics from a website
   * 
   * @param url The URL of the team stats page
   * @param schoolId The school ID these stats belong to
   * @param sportId The sport these stats are for
   * @returns Team statistics object
   */
  async importTeamStats(url: string, schoolId: string, sportId: string): Promise<Partial<TeamStat>> {
    try {
      console.log(`Fetching team stats from: ${url}`);
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mobile-MACtion-App/1.0'
        },
        timeout: 20000,
        ...IMPORT_REDIRECT_CHECK,
      });
      
      const $ = cheerio.load(response.data);
      
      // This implementation is simplified - in a real app you would need
      // custom logic for each different team stats page format
      const statsText: Record<string, string> = {};
      const stats: Record<string, number> = {};
      
      // Look for stat tables
      $('.team-stats, .statistics-table, .stats-table').each((_, table) => {
        $(table).find('tr').each((_, row) => {
          const cells = $(row).find('td, th');
          if (cells.length >= 2) {
            const statName = $(cells[0]).text().trim();
            const statValue = $(cells[1]).text().trim();
            if (statName && statValue) {
              statsText[statName] = statValue;
              // Try to convert to number if possible
              const numValue = parseFloat(statValue.replace(/[^0-9.]/g, ''));
              if (!isNaN(numValue)) {
                stats[statName] = numValue;
              }
            }
          }
        });
      });
      
      // Look for individual stats in various layouts
      $('.stat-item, .team-stat, .stat-block').each((_, item) => {
        const label = $(item).find('.stat-label, .label').text().trim();
        const value = $(item).find('.stat-value, .value').text().trim();
        if (label && value) {
          statsText[label] = value;
          // Try to convert to number if possible
          const numValue = parseFloat(value.replace(/[^0-9.]/g, ''));
          if (!isNaN(numValue)) {
            stats[label] = numValue;
          }
        }
      });
      
      console.log(`Imported ${Object.keys(stats).length} team stats`);
      
      // Map the stats to our schema format
      // This is a simplified example - actual implementation depends on the specific stats we need
      const result: Partial<TeamStat> = {
        id: `imported-${schoolId}-${sportId}-${Date.now()}`,
        schoolId: schoolId,
        sportId: sportId,
        season: new Date().getFullYear().toString(),
        stats: stats
      };
      
      return result;
    } catch (error) {
      console.error('Error importing team stats:', error);
      return {
        id: `error-${schoolId}-${sportId}-${Date.now()}`,
        schoolId: schoolId,
        sportId: sportId,
        season: new Date().getFullYear().toString(),
        stats: {}
      };
    }
  }
  
  /**
   * Imports player data from a roster page
   * 
   * @param url The URL of the team roster page
   * @param schoolId The school ID these players belong to
   * @param sportId The sport these players play
   * @returns Array of player objects
   */
  async importRoster(url: string, schoolId: string, sportId: string): Promise<Partial<Player>[]> {
    // We need a custom type that matches HTML table structure
    type RosterTableRow = {
      name: string;
      number: string;
      position: string;
      year: string;
      height: string;
      weight: string;
      hometown: string;
      highSchool: string;
      lastSchool: string;
    };
    
    // Example header mapping for a typical roster table
    const headerMapping: Record<string, keyof RosterTableRow> = {
      'Name': 'name',
      'No.': 'number',
      'Number': 'number',
      '#': 'number',
      'Pos.': 'position',
      'Position': 'position',
      'Yr.': 'year',
      'Year': 'year',
      'Class': 'year',
      'Ht.': 'height',
      'Height': 'height',
      'Wt.': 'weight',
      'Weight': 'weight',
      'Hometown': 'hometown',
      'High School': 'highSchool',
      'Last School': 'lastSchool'
    };
    
    const results = await this.importHtmlTable<RosterTableRow>(
      url,
      'table.roster, .roster-table, .player-table', // Common CSS selectors for roster tables
      headerMapping
    );
    
    return results.map((player, index) => {
      // Process year to match the schema's enum
      let yearValue: 'FR' | 'SO' | 'JR' | 'SR' | 'GR' | undefined = undefined;
      if (player.year) {
        const yearStr = player.year.toString().trim().toUpperCase();
        if (['FR', 'SO', 'JR', 'SR', 'GR'].includes(yearStr)) {
          yearValue = yearStr as 'FR' | 'SO' | 'JR' | 'SR' | 'GR';
        } else if (yearStr.includes('FRESH')) yearValue = 'FR';
        else if (yearStr.includes('SOPH')) yearValue = 'SO';
        else if (yearStr.includes('JUNIOR')) yearValue = 'JR';
        else if (yearStr.includes('SENIOR')) yearValue = 'SR';
        else if (yearStr.includes('GRAD')) yearValue = 'GR';
      }
      
      const playerStats: Record<string, number> = {};
      
      return {
        id: `imported-${schoolId}-${sportId}-${Date.now()}-${index}`,
        name: player.name || 'Unknown Player',
        number: player.number?.toString() || '',
        position: player.position || '',
        year: yearValue,
        height: player.height || '',
        weight: player.weight?.toString() || '',
        hometown: player.hometown || '',
        bio: '',
        imageUrl: '', // Would need a more complex scraper to get player images
        schoolId: schoolId,
        sportId: sportId,
        stats: playerStats // Would need separate logic to import player stats
      };
    });
  }
  
  /**
   * Imports schedule/game data from a website
   * 
   * @param url The URL of the schedule page
   * @param schoolId The school ID for this schedule
   * @param sportId The sport these games are for
   * @returns Array of game objects
   */
  async importSchedule(url: string, schoolId: string, sportId: string): Promise<Partial<Game>[]> {
    try {
      console.log(`Fetching schedule from: ${url}`);
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mobile-MACtion-App/1.0'
        },
        timeout: 20000,
        ...IMPORT_REDIRECT_CHECK,
      });
      
      const $ = cheerio.load(response.data);
      const games: Partial<Game>[] = [];
      
      // This is a simplified implementation - different sites will need different selectors
      $('.schedule-table tr, .event-row, .game-row').each((_, row) => {
        // Skip header rows
        if ($(row).find('th').length > 0) return;
        
        const date = $(row).find('.date, [data-field="date"]').text().trim();
        const opponent = $(row).find('.opponent, [data-field="opponent"]').text().trim();
        const location = $(row).find('.location, [data-field="location"]').text().trim();
        const result = $(row).find('.result, [data-field="result"]').text().trim();
        const time = $(row).find('.time, [data-field="time"]').text().trim();
        
        if (date) {
          // Parse the date (might need adjustments based on format)
          let gameDate: Date;
          try {
            gameDate = new Date(date);
            if (isNaN(gameDate.getTime())) {
              // Try different format if the first parse fails
              const currentYear = new Date().getFullYear();
              gameDate = new Date(`${date}, ${currentYear}`);
            }
          } catch (e) {
            console.warn(`Could not parse date: ${date}`);
            gameDate = new Date(); // Fallback to current date
          }
          
          // Determine if this is a home or away game
          const isHome = location.toLowerCase().includes('home') || 
                         !location.toLowerCase().includes('away');
          
          // Determine game status and score only from a real result line.
          let status: 'scheduled' | 'final' = 'scheduled';
          let homeScore: number | undefined;
          let awayScore: number | undefined;
          
          if (result) {
            // Try to parse score from result (W 72-65 or L 65-72 format)
            const scoreMatch = result.match(/([WL])\s*(\d+)[- ](\d+)/);
            if (scoreMatch) {
              status = 'final';
              const isWin = scoreMatch[1] === 'W';
              const score1 = parseInt(scoreMatch[2]);
              const score2 = parseInt(scoreMatch[3]);
              
              if (isWin) {
                homeScore = isHome ? score1 : score2;
                awayScore = isHome ? score2 : score1;
              } else {
                homeScore = isHome ? score2 : score1;
                awayScore = isHome ? score1 : score2;
              }
            }
          }
          
          // Parse opponent to get opponent school ID (simplified)
          let homeTeamId = isHome ? schoolId : 'opponent';
          let awayTeamId = isHome ? 'opponent' : schoolId;
          const opponents = opponent.toLowerCase().match(/(?:vs\.?\s+|@\s+)?([\w\s]+)/i);
          const opponentName = opponents ? opponents[1].trim() : opponent;
          
          // Add the game
          games.push({
            id: `imported-${schoolId}-${sportId}-${games.length}-${Date.now()}`,
            sportId: sportId,
            homeTeamId: homeTeamId,
            awayTeamId: awayTeamId,
            homeTeamScore: homeScore,
            awayTeamScore: awayScore,
            status: status,
            dataSource: 'mac',
            lastUpdated: new Date().toISOString(),
            clock: '',
            venue: location,
            location: location,
            startTime: gameDate.toISOString(),
            scheduledTime: gameDate.toISOString(),
            situation: opponentName, // Use opponent name as situation
            isRivalry: false
          });
        }
      });
      
      console.log(`Imported ${games.length} games from schedule`);
      return games;
    } catch (error) {
      console.error('Error importing schedule:', error);
      return [];
    }
  }
  
  /**
   * Imports the MAC sports calendar from the official RSS feed
   * 
   * @param url The URL of the MAC calendar RSS feed
   * @param filterSportId Optional ID to filter games for a specific sport
   * @param filterSchoolId Optional ID to filter games for a specific school
   * @returns Array of game objects
   */
  async importMacCalendar(
    url: string = "https://getsomemaction.com/services/responsive-calendar-subscription.ashx/calendar.rss?sport_id=0&school_id=0&schedule_id=0",
    filterSportId?: string,
    filterSchoolId?: string
  ): Promise<Partial<Game>[]> {
    try {
      console.log(`Fetching MAC calendar from: ${url}`);
      
      // Add or modify sport_id and school_id parameters in the URL if provided
      const urlObj = new URL(url);
      if (filterSportId) {
        urlObj.searchParams.set('sport_id', filterSportId);
      }
      if (filterSchoolId) {
        urlObj.searchParams.set('school_id', filterSchoolId);
      }
      
      const response = await axios.get(urlObj.toString(), {
        headers: {
          'User-Agent': 'Mobile-MACtion-App/1.0'
        },
        timeout: 10000,
        signal: AbortSignal.timeout(10000),
        ...IMPORT_REDIRECT_CHECK,
      });
      
      const parser = new (RssParser as any)({
        customFields: {
          item: [
            ['ev:location', 'evLocation'],
            ['ev:startdate', 'evStartDate'],
            ['ev:enddate', 'evEndDate'],
            ['s:localstartdate', 'localStartDate'],
            ['s:localenddate', 'localEndDate'],
            ['s:teamlogo', 'teamLogo'],
            ['s:opponentlogo', 'opponentLogo'],
            ['s:gameid', 'gameId'],
            ['s:links', 'links'],
            ['s:links.s:livestats', 'liveStatsUrl']
          ]
        }
      });
      
      const result = await parser.parseString(response.data);
      if (!result.items || result.items.length === 0) {
        console.warn('No items found in MAC calendar RSS feed');
        return [];
      }
      
      console.log(`Found ${result.items.length} events in MAC calendar RSS feed`);
      
      const games: Partial<Game>[] = [];
      
      for (const item of result.items) {
        try {
          // Parse the title to extract date, time, sport, and teams
          // Format: "4/17 3:00 PM Baseball Bowling Green vs Ball State"
          const title: string = item.title || '';
          const titleParts: string[] = title.split(' ');
          
          // Find the sport (usually after date/time)
          let sportId = '';
          let sportIndex = 0;
          
          // Check for women's/men's identifier in the title as a whole
          const titleLower = title.toLowerCase();
          // "women's" contains the substring "men's", so test the women's form first and
          // require a word boundary — otherwise every women's sport is read as men's.
          const isWomensSport = /\bwomen'?s\b/.test(titleLower);
          const isMensSport = !isWomensSport && /\bmen'?s\b/.test(titleLower);
          // Strip the gender words before scanning for the sport, so that
          // "Women's Swimming & Diving Miami at Akron" leaves a clean team list.
          const sportParts = titleParts.filter(
            (part) => !/\b(?:women'?s|men'?s)\b/i.test(part)
          );
          const sportTokens = new Set([
            'baseball', 'basketball', 'football', 'soccer', 'volleyball', 'cross',
            'track', 'swimming', 'softball', 'wrestling', 'lacrosse', 'gymnastics',
            'hockey', 'rowing', 'crew',
          ]);
          
          for (let i = 0; i < sportParts.length; i++) {
            // Check for common sports names
            const part = sportParts[i].toLowerCase();
            
            // Special handling for golf to add gender prefixes
            if (part === 'golf') {
              // Add gender prefix based on title analysis
              if (isMensSport) {
                sportId = 'mgolf';
              } else if (isWomensSport) {
                sportId = 'wgolf';
              } else {
                // Check surrounding context for gender clues
                const prevPart = i > 0 ? sportParts[i-1].toLowerCase() : '';
                const nextPart = i < sportParts.length - 1 ? sportParts[i+1].toLowerCase() : '';
                
                if (prevPart.includes('men') || nextPart.includes('men')) {
                  sportId = 'mgolf';
                } else if (prevPart.includes('women') || nextPart.includes('women')) {
                  sportId = 'wgolf';
                } else {
                  // Default to regular golf ID, gender will be determined later
                  sportId = 'golf';
                }
              }
              sportIndex = i;
              break;
            }
            // Special handling for tennis to add gender prefixes
            else if (part === 'tennis') {
              // Add gender prefix based on title analysis
              if (isMensSport) {
                sportId = 'mtennis';
              } else if (isWomensSport) {
                sportId = 'wtennis';
              } else {
                // Check surrounding context for gender clues
                const prevPart = i > 0 ? sportParts[i-1].toLowerCase() : '';
                const nextPart = i < sportParts.length - 1 ? sportParts[i+1].toLowerCase() : '';
                
                if (prevPart.includes('men') || nextPart.includes('men')) {
                  sportId = 'mtennis';
                } else if (prevPart.includes('women') || nextPart.includes('women')) {
                  sportId = 'wtennis';
                } else {
                  // Default gender based on team names (coming later)
                  sportId = 'tennis';
                }
              }
              sportIndex = i;
              break;
            }
            // For all other sports
            else if (sportTokens.has(part)) {
              sportId = part;
              sportIndex = i;
              break;
            }
          }

          if (sportId === 'cross') sportId = 'crosscountry';

          // The MAC sponsors some sports for both genders only. Give those a gender-
          // qualified id so men's and women's fixtures don't collapse into one bucket.
          if (isWomensSport) {
            if (sportId === 'basketball') sportId = 'wbball';
            else if (sportId === 'soccer') sportId = 'wsoccer';
            else if (sportId === 'swimming') sportId = 'wswim';
          } else if (isMensSport) {
            if (sportId === 'basketball') sportId = 'mbball';
            else if (sportId === 'soccer') sportId = 'msoccer';
            else if (sportId === 'swimming') sportId = 'mswim';
          }
          
          // If a specific sport filter was set and this doesn't match, skip.
          // Compare sport families: the title yields "wgolf" while callers ask for "golf".
          if (filterSportId && this.sportFamily(sportId) !== this.sportFamily(filterSportId)) {
            continue;
          }
          
          // Parse the teams - they come after the sport
          // Team text starts after the sport name, minus any trailing sport descriptor
          // ("Swimming & Diving" would otherwise leave "& Diving" in front of the team).
          const teamsText = sportParts
            .slice(sportIndex + 1)
            .filter((part) => !/^(&|and|diving|country|field|hockey)$/i.test(part))
            .join(' ');

          // "Away at Home" and "Away @ Home" list the away team first; "A vs B" lists
          // the home team first. The old code always treated the first name as home.
          const teamMatch = teamsText.match(/^(.+?)\s+(vs\.?|at|@)\s+(.+)$/i);

          if (!teamMatch) {
            console.warn(`Could not parse teams from: ${teamsText}`);
            continue;
          }

          const firstTeam = teamMatch[1].trim();
          const secondTeam = teamMatch[3].trim();
          const listedHomeFirst = /^vs/i.test(teamMatch[2]);
          const homeTeamName = listedHomeFirst ? firstTeam : secondTeam;
          const awayTeamName = listedHomeFirst ? secondTeam : firstTeam;
          
          // Convert team names to IDs based on our known schools
          // This is simplified and might need more sophisticated matching
          const homeTeamId = this.getSchoolIdFromName(homeTeamName);
          const awayTeamId = this.getSchoolIdFromName(awayTeamName);
          // The MAC calendar repeats the team name on both sides of some team
          // events (golf, swimming, wrestling). A school cannot play itself, so
          // those malformed placeholders are not imported as games.
          if (!homeTeamId || !awayTeamId || homeTeamId === awayTeamId) {
            console.warn(`Skipped self-match placeholder: ${title}`);
            continue;
          }
          
          // If a school filter was set and neither team matches, skip
          if (filterSchoolId && homeTeamId !== filterSchoolId && awayTeamId !== filterSchoolId) {
            continue;
          }
          
          // Parse the start time
          const startTime = item.evStartDate || item.localStartDate || new Date().toISOString();
          
          // Parse date and handle timezone properly
          let gameDate;
          
          // Check if the date has a time component
          if (startTime.includes('T') || startTime.includes(' ')) {
            // It has time info, use it directly
            gameDate = new Date(startTime);
          } else {
            // It's just a date (YYYY-MM-DD), use noon UTC to avoid timezone issues
            // Adding time ensures the date stays the same when viewed in any timezone
            gameDate = new Date(`${startTime}T12:00:00Z`);
          }
          
          // The feed nests the live stats link under <s:links> and the parser keeps
          // the namespace in the key. A single value arrives inside an array.
          const rawLiveStats =
            item.links?.['s:livestats'] ?? item.links?.s_livestats ?? item.liveStatsUrl;
          const liveStatsUrl = String(
            Array.isArray(rawLiveStats) ? rawLiveStats[0] ?? '' : rawLiveStats ?? '',
          );
          
          // This feed carries no scores and no live state. Only explicit words
          // in the title or description change the status; a passed start time
          // never makes a game final. Real scores come from score feeds.
          const description = item.description || '';
          // The feed writes the game text in <description>, which the parser puts
          // in `content`. Some games list a watch and a listen link there.
          const gameText = String(item.content || item.contentSnippet || item.description || '');
          const audioUrl = descriptionLink(gameText, 'Streaming Audio');
          const videoUrl = descriptionLink(gameText, 'Streaming Video');
          const calendarStatus = calendarStatusFromText(`${title} ${description} ${gameText}`);
          const status = calendarStatus.status;
          const statusDetail = calendarStatus.statusDetail;
          
          // Create the game object with all collected information
          // Stable id: the feed's own game id, or a deterministic fallback. A Date.now()
          // suffix made ids unique per request, which broke links and React keys.
          const fallbackId = `${gameDate.toISOString().slice(0, 10)}-${homeTeamId}-${awayTeamId}`;
          games.push({
            id: `mac-${item.gameId || fallbackId}`,
            sportId: this.normalizeSportId(sportId),
            homeTeamId,
            awayTeamId,
            // Add team names for teams that might not be in our database
            homeTeamName: homeTeamName,
            awayTeamName: awayTeamName,
            status,
            ...(statusDetail ? { statusDetail } : {}),
            dataSource: 'mac',
            lastUpdated: new Date().toISOString(),
            stale: false,
            clock: '',
            venue: item.evLocation || '',
            location: item.evLocation || '',
            startTime: gameDate.toISOString(),
            scheduledTime: gameDate.toISOString(),
            // Only real values, so the details page can tell an empty link from
            // a working one.
            links: {
              ...(liveStatsUrl ? { s_livestats: liveStatsUrl } : {}),
              ...(audioUrl ? { s_audio: audioUrl } : {}),
              ...(videoUrl ? { s_video: videoUrl } : {}),
            },
            isRivalry: false // Would need additional logic to determine this
          });
          
        } catch (err) {
          console.warn(`Error parsing MAC calendar item: ${err}`);
          // Continue with next item
        }
      }
      
      const deduped = dedupeGames(
        games.filter((game): game is Partial<Game> & { id: string } => Boolean(game.id)),
      );
      console.log(`Successfully imported ${deduped.length} games from MAC calendar`);
      return deduped;
      
    } catch (error) {
      console.error('Error importing MAC calendar:', error);
      throw error;
    }
  }
  
  /**
   * Helper method to convert a school name to a school ID
   * 
   * @param schoolName The name of the school from the calendar
   * @returns The corresponding school ID in our system
   */
  private getSchoolIdFromName(schoolName: string): string {
    // Normalize the school name
    const normalizedName = schoolName.toLowerCase().trim().replace(/[.'\u2019]/g, '').replace(/\s+/g, ' ');
    
    // Map of common MAC school names to our internal IDs
    const schoolNameMap: Record<string, string> = {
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
      'miami': 'miamioh',
      'miami (oh)': 'miamioh',
      'redhawks': 'miamioh',
      'sacramento state': 'sacramentostate',
      'sacramento st': 'sacramentostate',
      'ohio': 'ohio',
      'ohio bobcats': 'ohio',
      'bobcats': 'ohio',
      'ohio state': 'ohiostate',
      'ohio st': 'ohiostate',
      'buckeyes': 'ohiostate',
      'toledo': 'toledo',
      'rockets': 'toledo',
      'western michigan': 'westernmichigan',
      'wmu': 'westernmichigan',
      'broncos': 'westernmichigan',
      'massachusetts': 'massachusetts',
      'umass': 'massachusetts',
      'minutemen': 'massachusetts',
      'drake': 'drake',
      'omaha': 'omaha',
      'nebraska omaha': 'omaha',
      'temple': 'temple',
      'george mason': 'georgemason',
      'patriots': 'georgemason',
      'cleveland state': 'clevelandstate',
      'vikings': 'clevelandstate',
      // Affiliate schools in wrestling, field hockey, lacrosse and other sports
      'bloomsburg': 'bloomsburg',
      'clarion': 'clarion',
      'edinboro': 'edinboro',
      'lock haven': 'lockhaven',
      'rider': 'rider',
      'robert morris': 'robertmorris',
      'youngstown state': 'youngstownstate',
      'youngstown st': 'youngstownstate',
      'delaware': 'delaware',
      'high point': 'highpoint',
      'detroit mercy': 'detroitmercy',
      'siu edwardsville': 'siuedwardsville',
      'siue': 'siuedwardsville',
      'james madison': 'jmu',
      'jmu': 'jmu',
      'app state': 'appstate',
      'appalachian state': 'appstate',
      'longwood': 'longwood',
      'bellarmine': 'bellarmine',
      'uic': 'uic',
      'illinois-chicago': 'uic',
      'illinois chicago': 'uic'
    };
    
    // Special case for Ohio vs Ohio State (this needs to be checked first)
    if (normalizedName.includes('ohio state') || normalizedName.includes('ohio st') || normalizedName.includes('buckeyes')) {
      return 'ohiostate';
    }
    
    if (normalizedName === 'ohio' || (normalizedName.includes('ohio') && normalizedName.includes('bobcat'))) {
      return 'ohio';
    }
    
    // Exact name or alias first. Several feeds write a shortened school name,
    // so check a punctuation-free spelling and a small alias list too.
    const compactName = normalizedName.replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
    const aliasNameMap: Record<string, string> = {
      'miami oh': 'miamioh',
      'miami ohio': 'miamioh',
      'miami university': 'miamioh',
      'miami university ohio': 'miamioh',
      'umass amherst': 'massachusetts',
      'massachusetts amherst': 'massachusetts',
      'ball st': 'ballstate',
      'kent st': 'kentstate',
      'sacramento st': 'sacramentostate',
      'appalachian st': 'appstate',
      'youngstown st': 'youngstownstate',
      'iu indy': 'iuindy',
      'iu indianapolis': 'iuindy',
      'indiana university indianapolis': 'iuindy',
      'siu edwardsville': 'siuedwardsville',
      'southern illinois edwardsville': 'siuedwardsville',
      'illinois chicago': 'uic',
      'app state': 'appstate',
    };
    const directMatch = schoolNameMap[normalizedName] ?? schoolNameMap[compactName] ?? aliasNameMap[compactName];
    if (directMatch) {
      return directMatch;
    }

    // A tournament or meet name is not a school (for example "Bloomsburg Open").
    const isEventName = /\b(open|invitational|invite|classic|championships?|tournament|meet)\b/.test(normalizedName);
    if (!isEventName) {
      // Check longer names first. Accept a key plus a known mascot only, so a
      // different school is not folded into a MAC name: "UMass Boston" and
      // "Buffalo State" must not become Massachusetts or Buffalo.
      const mascotSuffixes = new Set([
        'zips', 'cardinals', 'falcons', 'bulls', 'chippewas', 'eagles',
        'golden flashes', 'redhawks', 'bobcats', 'rockets', 'broncos',
        'minutemen', 'minutewomen', 'golden eagles', 'bald eagles', 'titans',
        'colonials', 'penguins', 'vikings', 'patriots', 'flames', 'blue hens',
        'panthers', 'huskies', 'lancers', 'knights', 'mountaineers', 'dukes',
      ]);
      const entries = Object.entries(schoolNameMap)
        .filter(([key]) =>
          key !== 'ohio' && key !== 'ohio bobcats' && key !== 'bobcats' &&
          key !== 'ohio state' && key !== 'ohio st' && key !== 'buckeyes'
        )
        .sort(([a], [b]) => b.length - a.length);

      for (const [key, value] of entries) {
        if (!normalizedName.startsWith(`${key} `)) continue;
        const rest = normalizedName.slice(key.length).trim();
        if (mascotSuffixes.has(rest)) return value;
      }
    }
    
    // If no match is found, return a placeholder ID
    console.warn(`Could not map school name to ID: ${schoolName}`);
    return `unknown-${normalizedName.replace(/\s+/g, '-')}`;
  }
  
  /**
   * Gender-insensitive sport family, used when comparing a requested sport filter
   * against a game's sport id ("tennis" should match both "mtennis" and "wtennis").
   */
  private sportFamily(sportId: string): string {
    const families: Record<string, string> = {
      mgolf: 'golf',
      wgolf: 'golf',
      mten: 'tennis',
      wten: 'tennis',
      msoc: 'soccer',
      wsoc: 'soccer',
      mswim: 'swimming',
      wswim: 'swimming',
      mbball: 'basketball',
      wbball: 'basketball',
    };
    const normalized = this.normalizeSportId(sportId);
    return families[normalized] ?? normalized;
  }

  /**
   * Helper method to normalize sport IDs
   * 
   * @param sportName The sport name from the calendar
   * @returns The normalized sport ID
   */
  private normalizeSportId(sportName: string): string {
    // Normalize the sport name
    const normalizedName = sportName.toLowerCase().trim();
    
    // Map of common sport names to our internal IDs
    const sportIdMap: Record<string, string> = {
      'baseball': 'baseball',
      'mens basketball': 'mbball',
      'men basketball': 'mbball',
      'm basketball': 'mbball',
      'womens basketball': 'wbball',
      'women basketball': 'wbball',
      'w basketball': 'wbball',
      'football': 'football',
      'mens soccer': 'msoc',
      'men soccer': 'msoc',
      'm soccer': 'msoc',
      'msoccer': 'msoc',
      'womens soccer': 'wsoc',
      'women soccer': 'wsoc',
      'w soccer': 'wsoc',
      'wsoccer': 'wsoc',
      'soccer': 'wsoc',
      'wsoc': 'wsoc',
      'softball': 'softball',
      'volleyball': 'wvball',
      'wvball': 'wvball',
      'track': 'track',
      'track and field': 'track',
      'wrestling': 'wrestling',
      'tennis': 'tennis',
      'mens tennis': 'mten',
      'men tennis': 'mten',
      'm tennis': 'mten',
      'mtennis': 'mten',
      'mten': 'mten',
      'womens tennis': 'wten',
      'women tennis': 'wten',
      'w tennis': 'wten',
      'wtennis': 'wten',
      'wten': 'wten',
      'golf': 'golf',
      'mbball': 'mbball',
      'wbball': 'wbball',
      'field hockey': 'fhockey',
      'hockey': 'fhockey',
      'fhockey': 'fhockey',
      'lacrosse': 'wlax',
      'wlax': 'wlax',
      'gymnastics': 'gym',
      'gym': 'gym',
      'rowing': 'rowing',
      'wrowing': 'rowing',
      'crew': 'rowing',
      'mens golf': 'mgolf',
      'men golf': 'mgolf',
      'm golf': 'mgolf',
      'mgolf': 'mgolf',
      'womens golf': 'wgolf',
      'women golf': 'wgolf',
      'w golf': 'wgolf',
      'wgolf': 'wgolf',
      'swimming': 'wswim',
      'mens swimming': 'mswim',
      'men swimming': 'mswim',
      'm swimming': 'mswim',
      'mswim': 'mswim',
      'mens swimming & diving': 'mswim',
      'womens swimming': 'wswim',
      'women swimming': 'wswim',
      'w swimming': 'wswim',
      'wswim': 'wswim',
      'womens swimming & diving': 'wswim',
      'cross country': 'xc',
      'crosscountry': 'xc',
      'xc': 'xc'
    };

    // Exact matches first. The substring pass below would otherwise turn "wgolf" into
    // "golf" (and "wtennis" into "tennis"), merging the men's and women's fixtures.
    if (sportIdMap[normalizedName]) {
      return sportIdMap[normalizedName];
    }
    
    // Try to find a match in our map
    for (const [key, value] of Object.entries(sportIdMap)) {
      if (normalizedName.includes(key)) {
        return value;
      }
    }
    
    // If the sport name is just 'basketball', try to determine gender from context
    if (normalizedName === 'basketball') {
      return 'mbball'; // Default to men's basketball if not specified
    }
    
    // If no match found, use the normalized name
    return normalizedName.replace(/\s+/g, '-');
  }
}

// Export a singleton instance
export const dataImporter = new DataImporter();