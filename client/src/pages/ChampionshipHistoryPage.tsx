import { Link } from "wouter";
import { Award, ChevronRight } from "lucide-react";
import PageHero from "../components/PageHero";
import ChampionshipHistorySection from "../components/ChampionshipHistorySection";
import { SportStories } from "./ConferenceHistoryPage";
import { MAC_NAVY } from "../theme/brand";

/** Championship history by sport, kept separate from the league timeline. */
export default function ChampionshipHistoryPage() {
  return (
    <div className="pb-6">
      <PageHero
        kicker="MAC Legacy"
        title="Championship History"
        watermark="CHAMPIONS"
      />
      <div className="px-4 pt-4">
        <ChampionshipHistorySection />
        <SportStories />

        <Link
          href="/hall-of-fame"
          className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
        >
          <span className="flex min-w-0 items-center gap-3">
            <Award className="h-5 w-5 shrink-0" style={{ color: "#0f7a3d" }} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold" style={{ color: MAC_NAVY }}>
                MAC Hall of Fame
              </span>
              <span className="block text-xs text-muted-foreground">
                Browse every inductee by name, sport and induction class.
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
        </Link>

        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Last updated December 2026. Champion lists use the MAC record books and MAC and school
          releases. Sport summaries use the same verified sources as Conference History.
        </p>
      </div>
    </div>
  );
}
