import type { ReactNode } from "react";
import { Link } from "wouter";
import { ChevronRight, ExternalLink, MapPin, Radio, Ticket, Utensils } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import LogoPlate from "@/components/LogoPlate";
import PageHero from "../components/PageHero";
import { useMacSchools } from "../hooks/useSchool";
import { getTicketUrl } from "../lib/ticketLinks";

interface HubCardProps {
  href: string;
  icon: ReactNode;
  title: string;
  text: string;
}

function HubCard({ href, icon, title, text }: HubCardProps) {
  return (
    <Link href={href} className="gd-hub-row">
      <span className="gd-hub-row-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="gd-hub-row-title">{title}</span>
        <span className="gd-hub-row-text">{text}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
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
    <div className="pb-6 page-enter">
      <PageHero
        kicker="Mobile MACtion · Make it yours"
        title={
          <>
            MACtion <span className="not-italic">GameDay</span>
          </>
        }
        subtitle="Everything fans need when attending a game: local eats, radio, tickets and official school links."
        watermark="GAMEDAY"
      />

      <div className="gd-section grid gap-2.5">
        {gameDayCards.map((card) => (
          <HubCard key={card.title} {...card} />
        ))}
      </div>

      <section className="gd-section" aria-labelledby="visit-heading">
        <h2
          id="visit-heading"
          className="flex items-center gap-2 text-xl font-black italic text-macnavy"
        >
          <MapPin className="h-5 w-5 shrink-0 text-macgreenDark" aria-hidden="true" />
          Tickets, venue, parking and campus
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Link to each school's ticket page or official athletics site. The school site has venue,
          parking, and campus information for game day.
        </p>

        {isLoading || !schools ? (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : fullMembers.length === 0 ? (
          <div className="gd-plain-card mt-3 p-5 text-center text-sm text-muted-foreground">
            School links are unavailable right now.
          </div>
        ) : (
          <div className="gd-plain-card mt-3">
            {fullMembers.map((school) => {
              const ticketUrl = getTicketUrl(school.id);
              return (
                <div key={school.id} className="gd-list-row">
                  <Link
                    href={`/schools/${school.id}`}
                    className="flex min-w-0 items-center gap-2.5"
                  >
                    <LogoPlate
                      size="sm"
                      src={school.logoUrl}
                      teamName={school.name}
                      alt={`${school.name} logo`}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-extrabold text-macnavy">
                        {school.name}
                      </span>
                      <span className="block text-[10.5px] text-muted-foreground">
                        {school.city}, {school.state}
                      </span>
                    </span>
                  </Link>

                  {(ticketUrl || school.sidearmUrl) && (
                    <div className="flex flex-wrap items-center gap-1.5 pl-[2.65rem]">
                      {ticketUrl && (
                        <a
                          href={ticketUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="gd-mini-btn"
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
                          className="gd-mini-btn"
                        >
                          GameDay info
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="gd-section text-xs leading-relaxed text-muted-foreground">
        Ticket links and athletics sites come from each school's official pages. The app does not
        list parking or venue details that a school has not published.
      </p>
    </div>
  );
}
