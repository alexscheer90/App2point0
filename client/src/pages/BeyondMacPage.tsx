import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import { Sparkles } from "lucide-react";

/**
 * Sports that current MAC full members play outside the conference.
 * The MAC does not sponsor these sports, so the schools compete in other
 * leagues. Facts checked against the NCAA directory and school sites,
 * December 2026.
 */
interface OutsideSport {
  id: string;
  name: string;
  icon: string;
  summary: string;
  schools: Array<{
    name: string;
    conference: string;
    note?: string;
  }>;
}

const outsideSports: OutsideSport[] = [
  {
    id: "hockey",
    name: "Ice Hockey",
    icon: "🏒",
    summary:
      "Four MAC full members play varsity hockey. The MAC does not sponsor the sport, so each team plays in a hockey conference.",
    schools: [
      { name: "Bowling Green", conference: "CCHA", note: "NCAA champion 1984" },
      { name: "Miami (Ohio)", conference: "NCHC", note: "NCAA runner-up 2009 and 2010" },
      { name: "Massachusetts", conference: "Hockey East", note: "NCAA champion 2021" },
      { name: "Western Michigan", conference: "NCHC", note: "NCAA champion 2025" },
    ],
  },
  {
    id: "msoccer",
    name: "Men's Soccer",
    icon: "⚽",
    summary:
      "The MAC sponsored men's soccer until 2022. Four full members still play the sport in other leagues.",
    schools: [
      { name: "Akron", conference: "Big East", note: "NCAA champion 2010; runner-up 2009" },
      { name: "Bowling Green", conference: "Missouri Valley" },
      { name: "Massachusetts", conference: "Summit League", note: "College Cup semifinal 2007" },
      { name: "Western Michigan", conference: "Missouri Valley" },
    ],
  },
  {
    id: "mswim",
    name: "Men's Swimming & Diving",
    icon: "🏊",
    summary:
      "The MAC no longer sponsors men's swimming and diving. Three full members now compete in the Missouri Valley Conference.",
    schools: [
      { name: "Ball State", conference: "Missouri Valley" },
      { name: "Miami (Ohio)", conference: "Missouri Valley", note: "MVC champion 2025" },
      { name: "Massachusetts", conference: "Missouri Valley" },
    ],
  },
  {
    id: "mvolley",
    name: "Men's Volleyball",
    icon: "🏐",
    summary:
      "Ball State plays varsity men's volleyball. The MAC does not sponsor the sport, so the Cardinals compete in the MIVA.",
    schools: [{ name: "Ball State", conference: "MIVA" }],
  },
  {
    id: "mlax",
    name: "Men's Lacrosse",
    icon: "🥍",
    summary:
      "Massachusetts plays varsity men's lacrosse. The MAC does not sponsor the sport, so the Minutemen compete in the Atlantic 10.",
    schools: [{ name: "Massachusetts", conference: "Atlantic 10" }],
  },
];

export default function BeyondMacPage() {
  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold mb-1">
        <span style={{ color: MAC_GREEN }}>Beyond</span>{" "}
        <span style={{ color: MAC_NAVY }}>the MAC</span>
      </h1>
      <p className="text-sm text-muted-foreground mb-2 leading-relaxed">
        Some MAC full members also play varsity sports that the conference does not sponsor.
        Those teams compete in other leagues. These are their current homes.
      </p>
      <p className="mb-6 text-xs font-semibold uppercase tracking-wide" style={{ color: MAC_GREEN }}>
        Varsity sports only. Club and intramural teams are not included.
      </p>

      <div className="space-y-4">
        {outsideSports.map((sport) => (
          <section
            key={sport.id}
            className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden"
          >
            <div className="p-3.5 border-b border-gray-100">
              <h2 className="flex items-center gap-2 font-semibold text-sm" style={{ color: MAC_NAVY }}>
                <span className="text-xl leading-none" aria-hidden="true">
                  {sport.icon}
                </span>
                {sport.name}
              </h2>
              <p className="mt-1.5 text-sm text-gray-700 leading-relaxed">{sport.summary}</p>
            </div>
            <ul className="divide-y divide-gray-100">
              {sport.schools.map((school) => (
                <li key={school.name} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium" style={{ color: MAC_NAVY }}>
                      {school.name}
                    </p>
                    {school.note && (
                      <p className="text-xs text-muted-foreground leading-snug">{school.note}</p>
                    )}
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
                  >
                    {school.conference}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-6 flex gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-md">
        <Sparkles className="h-5 w-5 shrink-0 mt-0.5" style={{ color: MAC_GREEN }} />
        <p className="text-sm text-gray-700 leading-relaxed">
          A conference championship counts only in sports the MAC sponsors. A national
          title won in another league still belongs to the school and its fans.
        </p>
      </div>

      <p className="text-xs text-muted-foreground mt-6 leading-relaxed">
        Sources: the NCAA school directory, conference sites, and school athletics sites.
      </p>
    </div>
  );
}
