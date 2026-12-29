import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import BackLink from "../components/BackLink";
import ChampionshipHistorySection from "../components/ChampionshipHistorySection";
import { SportStories } from "./ConferenceHistoryPage";

/** Championship history by sport, kept separate from the league timeline. */
export default function ChampionshipHistoryPage() {
  return (
    <div className="p-4">
      <BackLink fallback="/legacy" label="MAC Legacy" />
      <h1 className="mb-1 text-2xl font-bold">
        <span style={{ color: MAC_GREEN }}>Championship</span>{" "}
        <span style={{ color: MAC_NAVY }}>History</span>
      </h1>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        Every MAC champion by year, plus the powers and big moments in every
        sport, past and present.
      </p>

      <ChampionshipHistorySection />
      <SportStories />

      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Last updated December 2026. Champion lists use the MAC record books and
        MAC and school releases. Sport summaries use the same verified sources
        as Conference History.
      </p>
    </div>
  );
}
