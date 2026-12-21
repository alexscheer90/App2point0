import type { ReactNode } from "react";
import { Link } from "wouter";
import {
  ChevronRight,
  Headphones,
  Mic,
  Newspaper,
  PlayCircle,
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

const mediaCards: HubCardProps[] = [
  {
    href: "/news",
    icon: <Newspaper className="h-5 w-5" />,
    title: "News",
    text: "Stories from every MAC school and the conference.",
  },
  {
    href: "/highlights",
    icon: <PlayCircle className="h-5 w-5" />,
    title: "Highlights",
    text: "The newest videos from the conference's YouTube channel.",
  },
  {
    href: "/podcast",
    icon: <Headphones className="h-5 w-5" />,
    title: "Podcasts",
    text: "MAC Sports Connection episodes and where to subscribe.",
  },
];

export default function MediaPage() {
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
            Media
          </span>
        </h1>
        <p className="mt-2 text-sm font-medium text-white/85">
          Everything fans want to read, watch, and listen to.
        </p>
      </section>

      <div className="mt-5 grid gap-3">
        {mediaCards.map((card) => (
          <HubCard key={card.title} {...card} />
        ))}
      </div>

      <div className="mt-6 flex items-start gap-3 rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-4">
        <Mic
          className="mt-0.5 h-5 w-5 shrink-0"
          style={{ color: MAC_GREEN }}
          aria-hidden="true"
        />
        <div>
          <h2 className="text-sm font-bold" style={{ color: MAC_NAVY }}>
            Interviews and press conferences
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            These are not in the app yet. When a verified feed is added, they
            will appear here.
          </p>
        </div>
      </div>
    </div>
  );
}
