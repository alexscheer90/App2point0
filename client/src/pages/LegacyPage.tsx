import type { ReactNode } from "react";
import { Link } from "wouter";
import {
  BookOpen,
  ChevronRight,
  Medal,
  Music,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

interface HubCardProps {
  href: string;
  icon: ReactNode;
  title: string;
  text: string;
}

function HubCard({ href, icon, title, text }: HubCardProps) {
  return (
    <Link
      href={href}
      className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-macgreen hover:bg-green-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-macgreenDark"
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold leading-snug" style={{ color: MAC_NAVY }}>
          {title}
        </span>
        <span className="mt-0.5 block text-sm leading-snug text-gray-600">{text}</span>
      </span>
      <ChevronRight
        className="mt-2.5 h-4 w-4 shrink-0 text-gray-400"
        aria-hidden="true"
      />
    </Link>
  );
}

const legacyCards: HubCardProps[] = [
  {
    href: "/history",
    icon: <BookOpen className="h-5 w-5" />,
    title: "Conference History",
    text: "How the MAC began in 1946, where it has lived, and how it grew.",
  },
  {
    href: "/rivalries",
    icon: <Trophy className="h-5 w-5" />,
    title: "Historic Rivalries",
    text: "Trophies, streaks, and the games that split the conference.",
  },
  {
    href: "/beyond",
    icon: <Medal className="h-5 w-5" />,
    title: "Beyond the MAC",
    text: "Where MAC schools compete in sports the conference does not sponsor.",
  },
  {
    href: "/history?section=championships",
    icon: <Trophy className="h-5 w-5" />,
    title: "Championship Archives",
    text: "MAC titles and championship history in every sport.",
  },
  {
    href: "/sounds",
    icon: <Music className="h-5 w-5" />,
    title: "School Traditions",
    text: "Fight songs and alma maters from every MAC school.",
  },
  {
    href: "/history?section=moments",
    icon: <Sparkles className="h-5 w-5" />,
    title: "Legendary Moments",
    text: "The upsets, streaks, and big days fans still talk about.",
  },
];

const notableAlumni = [
  {
    name: "Bob Schul",
    school: "Miami (Ohio)",
    note: "Won Olympic gold in the 5,000 meters in Tokyo in 1964.",
  },
  {
    name: "Mike Schmidt",
    school: "Ohio",
    note: "Future Baseball Hall of Famer who played in the 1970 College World Series.",
  },
  {
    name: "Ben Roethlisberger",
    school: "Miami (Ohio)",
    note: "Quarterback for the 2003 MAC champion and GMAC Bowl winner.",
  },
  {
    name: "Jordan Lynch",
    school: "Northern Illinois",
    note: "Finished third in the 2013 Heisman Trophy vote, the best finish by a MAC player.",
  },
  {
    name: "Wally Szczerbiak",
    school: "Miami (Ohio)",
    note: "Scored 43 points in the 1999 NCAA Tournament win over Washington.",
  },
];

export default function LegacyPage() {
  return (
    <div className="p-4 page-enter">
      <section className="rounded-2xl bg-macnavy px-4 py-5 text-white shadow-md">
        <p
          className="text-[11px] font-black italic uppercase tracking-[0.2em]"
          style={{ color: MAC_GREEN }}
        >
          MACTION
        </p>
        <h1 className="mt-1 text-3xl font-black leading-none tracking-tight">
          <span className="italic">MAC</span> Legacy
        </h1>
        <p className="mt-2 text-sm font-medium text-white/85">
          Everything that celebrates the conference's identity and history.
        </p>
      </section>

      <div className="mt-5 grid gap-3">
        {legacyCards.map((card) => (
          <HubCard key={card.title} {...card} />
        ))}
      </div>

      <section className="mt-7" aria-labelledby="alumni-heading">
        <h2
          id="alumni-heading"
          className="flex items-center gap-2 text-lg font-bold"
          style={{ color: MAC_NAVY }}
        >
          <Users className="h-5 w-5" style={{ color: MAC_GREEN }} aria-hidden="true" />
          Notable Alumni
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          A few MAC names from the conference's history.
        </p>
        <div className="mt-3 divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          {notableAlumni.map((person) => (
            <div key={person.name} className="p-3.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p className="text-sm font-bold" style={{ color: MAC_NAVY }}>
                  {person.name}
                </p>
                <p className="text-xs font-semibold" style={{ color: MAC_GREEN }}>
                  {person.school}
                </p>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-gray-700">{person.note}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        These facts come from the conference history already in the app. More
        alumni and school traditions will be added only with verified sources.
      </p>
    </div>
  );
}
