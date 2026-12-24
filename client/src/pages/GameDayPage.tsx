import type { ReactNode } from "react";
import SafeImage from "@/components/SafeImage";
import { Link } from "wouter";
import {
  ChevronRight,
  ExternalLink,
  MapPin,
  Radio,
  Ticket,
  Utensils,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useMacSchools } from "../hooks/useSchool";
import { getTicketUrl } from "../lib/ticketLinks";
import { readableText } from "../lib/colorContrast";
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

const gameDayCards: HubCardProps[] = [
  {
    href: "/eats",
    icon: <Utensils className="h-5 w-5" />,
    title: "Local Eats",
    text: "Places to eat near every MAC campus, from quick stops to game-day favorites.",
  },
  {
    href: "/live",
    icon: <Radio className="h-5 w-5" />,
    title: "Radio & Broadcast",
    text: "Live radio calls and watch links. Open any game for its broadcast options.",
  },
];

export default function GameDayPage() {
  const { data: schools, isLoading } = useMacSchools();

  const fullMembers = (schools ?? [])
    .filter((school) => !school.affiliate)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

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
          <span className="italic">MACtion</span>{" "}
          <span className="not-italic" style={{ color: MAC_GREEN }}>
            GameDay
          </span>
        </h1>
        <p className="mt-2 text-sm font-medium text-white/85">
          Everything fans need when attending a game.
        </p>
      </section>

      <div className="mt-5 grid gap-3">
        {gameDayCards.map((card) => (
          <HubCard key={card.title} {...card} />
        ))}
      </div>

      <section className="mt-7" aria-labelledby="visit-heading">
        <h2
          id="visit-heading"
          className="flex items-center gap-2 text-lg font-bold"
          style={{ color: MAC_NAVY }}
        >
          <MapPin className="h-5 w-5" style={{ color: MAC_GREEN }} aria-hidden="true" />
          Tickets, venue, parking and campus
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Link to each school's ticket page or official athletics site. The
          school site has venue, parking, and campus information for game day.
        </p>

        {isLoading || !schools ? (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : fullMembers.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-gray-200 bg-white p-5 text-center text-sm text-muted-foreground shadow-sm">
            School links are unavailable right now.
          </div>
        ) : (
          <div className="mt-3 divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            {fullMembers.map((school) => {
              const ticketUrl = getTicketUrl(school.id);
              return (
                <div
                  key={school.id}
                  className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center"
                >
                  <Link
                    href={`/schools/${school.id}`}
                    className="flex min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    {school.logoUrl ? (
                      <SafeImage
                        src={school.logoUrl}
                        teamName={school.name}
                        alt=""
                        className="h-8 w-8 shrink-0 object-contain"
                      />
                    ) : (
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                        style={{
                          backgroundColor: school.primaryColor,
                          color: readableText(school.primaryColor, "#FFFFFF"),
                        }}
                        aria-hidden="true"
                      >
                        {school.shortName.charAt(0)}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span
                        className="block truncate text-sm font-semibold"
                        style={{ color: MAC_NAVY }}
                      >
                        {school.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {school.city}, {school.state}
                      </span>
                    </span>
                  </Link>

                  <span className="flex shrink-0 flex-wrap items-center gap-2 pl-[2.625rem] sm:pl-0">
                    {ticketUrl && (
                      <a
                        href={ticketUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-macnavy transition-colors hover:border-macgreen hover:bg-green-50"
                      >
                        <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                        Tickets
                      </a>
                    )}
                    {school.sidearmUrl && (
                      <a
                        href={school.sidearmUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-macnavy transition-colors hover:border-macgreen hover:bg-green-50"
                      >
                        GameDay info
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        Ticket links and athletics sites come from each school's official pages.
        The app does not list parking or venue details that a school has not
        published.
      </p>
    </div>
  );
}
