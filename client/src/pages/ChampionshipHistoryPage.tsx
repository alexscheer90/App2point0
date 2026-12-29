import PageHero from "../components/PageHero";
import ChampionshipHistorySection from "../components/ChampionshipHistorySection";
import { SportStories } from "./ConferenceHistoryPage";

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

        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Last updated December 2026. Champion lists use the MAC record books and MAC and school
          releases. Sport summaries use the same verified sources as Conference History.
        </p>
      </div>
    </div>
  );
}
