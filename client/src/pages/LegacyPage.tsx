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
import BackLink from "../components/BackLink";
import PageHero from "../components/PageHero";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

interface HubCardProps {
  href: string;
  icon: ReactNode;
  title: string;
  text: string;
}

function HubCard({ href, icon, title, text }: HubCardProps) {
  return (
    <Link href={href} className="gd-hub-card">
      <span className="gd-hub-top">
        <span className="gd-hub-icon" aria-hidden="true">
          {icon}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
      </span>
      <span className="gd-hub-copy">
        <span className="gd-hub-tag">MAC Legacy</span>
        <span className="gd-hub-title">{title}</span>
        <span className="gd-hub-text">{text}</span>
      </span>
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
    href: "/championship-history",
    icon: <Trophy className="h-5 w-5" />,
    title: "Championship History",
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
    <div className="pb-6 page-enter">
      <div className="px-4 pt-3">
        <BackLink fallback="/" label="Today" />
      </div>
      <PageHero
        kicker="MACTION"
        title="MAC Legacy"
        subtitle="Everything that celebrates the conference's identity and history."
        watermark="LEGACY"
      />

      <div className="p-4">
        <div className="gd-panel gd-hub-grid">
          {legacyCards.map((card) => (
            <HubCard key={card.title} {...card} />
          ))}
        </div>

        <section className="mt-6" aria-labelledby="alumni-heading">
          <span className="gd-kicker-text">MAC Legacy</span>
          <h2
            id="alumni-heading"
            className="flex items-center gap-2 text-xl"
            style={{ color: MAC_NAVY }}
          >
            <Users className="h-5 w-5" style={{ color: MAC_GREEN }} aria-hidden="true" />
            Notable Alumni
          </h2>
          <p className="mb-2 mt-1 text-xs font-medium text-gray-600">
            A few MAC names from the conference's history.
          </p>
          <div className="gd-plain-card">
            {notableAlumni.map((person) => (
              <div
                key={person.name}
                className="border-t-2 border-[var(--line)] p-3.5 first:border-t-0"
              >
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <p className="text-sm font-extrabold" style={{ color: MAC_NAVY }}>
                    {person.name}
                  </p>
                  <p
                    className="text-[11px] font-extrabold italic uppercase tracking-wide"
                    style={{ color: MAC_GREEN }}
                  >
                    {person.school}
                  </p>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-gray-700">{person.note}</p>
              </div>
            ))}
          </div>
        </section>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          These facts come from the conference history already in the app. More
          alumni and school traditions will be added only with verified sources.
        </p>
      </div>
    </div>
  );
}
