/**
 * Official ticket pages for MAC schools. A school has an empty string when no
 * verified ticket page is saved; callers should fall back to the school's
 * official athletics site.
 */
const TICKET_URLS: Record<string, string> = {
  akron: "https://gozips.evenue.net/",
  ballstate: "https://am.ticketmaster.com/bsuathletics/",
  bowlinggreen: "https://bgsufalcons.evenue.net/",
  buffalo: "https://ubbulls.evenue.net/",
  centralmichigan: "https://cmich.evenue.net/",
  easternmichigan: "https://emueagles.evenue.net/",
  kentstate: "https://kentstate.evenue.net/",
  massachusetts: "https://umasstix.evenue.net/",
  miamioh: "https://redhawktix.evenue.net/",
  ohio: "https://ohiobobcats.evenue.net/",
  sacramentostate: "https://hornetsports.com/",
  toledo: "https://utrockets.evenue.net/",
  westernmichigan: "https://wmubroncos.evenue.net/",
};

export function getTicketUrl(schoolId: string): string {
  return TICKET_URLS[schoolId] ?? "";
}
