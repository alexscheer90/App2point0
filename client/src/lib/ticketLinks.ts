/**
 * Official ticket pages for MAC schools. A school has an empty string when no
 * verified ticket page is saved; callers should fall back to the school's
 * official athletics site.
 */
const TICKET_URLS: Record<string, string> = {
  akron: "https://gozips.evenue.net/list/GS",
  ballstate: "https://ballstatesports.com/sports/2015/2/23/GEN_0223151523.aspx",
  bowlinggreen: "https://bgsufalcons.com/sports/2018/7/27/tickets.aspx",
  buffalo: "https://ubbulls.com/sports/2018/7/24/tickets.aspx",
  centralmichigan:
    "https://cmuchippewas.com/sports/2018/6/8/tickets-centmic-tickets-html.aspx",
  easternmichigan: "https://emueagles.com/sports/2018/7/26/tickets.aspx",
  kentstate:
    "https://kentstatesports.com/sports/2018/7/24/tickets-kenst-tickets-html.aspx",
  miamioh:
    "https://miamiredhawks.com/sports/2018/7/24/tickets-miami-tickets-html.aspx",
  ohio: "https://ohiobobcats.com/sports/2018/7/25/tickets.aspx",
  sacramentostate: "https://hornetsports.com/",
  toledo: "https://utrockets.com/sports/2018/7/26/tickets.aspx",
  westernmichigan: "https://wmubroncos.com/sports/2018/7/26/tickets.aspx",
};

export function getTicketUrl(schoolId: string): string {
  return TICKET_URLS[schoolId] ?? "";
}
