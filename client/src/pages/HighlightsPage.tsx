import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import PageHero from "../components/PageHero";
import SafeImage from "@/components/SafeImage";
import LogoPlate from "@/components/LogoPlate";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Play, ExternalLink, ChevronDown, Search } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useHighlights } from "../hooks/useHighlights";
import { useMacSchools } from "../hooks/useSchool";
import {
  macConferenceSocial,
  schoolSocialHandles,
  MAC_YOUTUBE_URL,
} from "../data/macSocial";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";


function hostLabel(url: string): string {
  if (url.includes("youtube.com")) return "YouTube";
  if (url.includes("instagram.com")) return "Instagram";
  if (url.includes("facebook.com")) return "Facebook";
  if (url.includes("tiktok.com")) return "TikTok";
  if (url.includes("x.com") || url.includes("twitter.com")) return "X";
  return "Web";
}

export default function HighlightsPage() {
  const {
    data: videos,
    isLoading,
    isError,
    isFetching,
    stale,
    unavailable,
    refreshing,
    lastSuccessAt,
    refetch,
  } = useHighlights();
  const { data: schools } = useMacSchools();
  const [searchTerm, setSearchTerm] = useState("");
  const [openSchoolId, setOpenSchoolId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const list = videos ?? [];
    const term = searchTerm.trim().toLowerCase();
    if (!term) return list;
    return list.filter((video) => video.title.toLowerCase().includes(term));
  }, [videos, searchTerm]);

  const schoolsWithHandles = useMemo(
    () =>
      (schools ?? []).filter(
        (school) => !school.affiliate && schoolSocialHandles[school.id],
      ),
    [schools],
  );

  return (
    <div className="pb-6">
      <PageHero
        kicker="Get Some MACtion"
        title="MAC Highlights"
        watermark="HIGHLIGHTS"
      />
      <div className="p-4">

      <div className="relative mb-5">
        <Search className="absolute top-2.5 left-3 h-4 w-4 text-gray-400" />
        <Input
          type="text"
          placeholder="Search highlights, for example “Toledo”"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          className="pl-9"
        />
      </div>

      {!isLoading && (stale || refreshing) && filtered.length > 0 && (
        <div
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
          role="status"
        >
          <span>
            {refreshing && !unavailable
              ? "Showing saved highlights while checking the YouTube feed for updates."
              : "The highlight feed did not answer. Showing the last verified videos"}
            {!refreshing && lastSuccessAt ? ` from ${formatDate(lastSuccessAt)}` : ""}.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Trying again…" : "Try again"}
          </Button>
        </div>
      )}

      {isLoading ? (
        <>
          <Skeleton className="h-52 w-full mb-4" />
          <Skeleton className="h-52 w-full mb-4" />
          <Skeleton className="h-52 w-full" />
        </>
      ) : isError && filtered.length === 0 ? (
        <div
          className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200 mb-6"
          role="alert"
        >
          <p className="text-muted-foreground mb-3">
            The highlight videos could not be loaded right now. This is a feed problem, not an
            empty channel.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching ? "Trying again…" : "Try again"}
            </Button>
            <a
              href={MAC_YOUTUBE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium"
              style={{ color: MAC_GREEN }}
            >
              Watch on the MAC YouTube channel <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200 mb-6">
          <p className="text-muted-foreground">
            {searchTerm ? `No videos match “${searchTerm}.”` : "No highlight videos are listed right now. Check the MAC YouTube channel for the newest ones."}
          </p>
          {searchTerm === "" && (
            <a
              href={MAC_YOUTUBE_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium"
              style={{ color: MAC_GREEN }}
            >
              Open the MAC YouTube channel <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      ) : (
        <div className="space-y-4 mb-8">
          {filtered.map((video) => (
            <Link
              key={video.videoId}
              href={`/highlights/${video.videoId}`}
              className="block bg-white rounded-lg shadow-md border border-gray-200 overflow-hidden"
            >
              <div className="relative">
                <SafeImage
                  src={video.thumbnailUrl}
                  alt={video.title}
                  fallbackKind="brand"
                  className="w-full aspect-video object-cover bg-gray-100"
                  loading="lazy"
                />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: "rgb(var(--mac-green-rgb) / 0.9)" }}
                  >
                    <Play className="h-6 w-6 fill-current" />
                  </span>
                </span>
              </div>
              <div className="p-3.5">
                <p className="text-sm font-medium leading-snug" style={{ color: MAC_NAVY }}>
                  {video.title}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {[formatDate(video.publishedAt), "Get Some MACtion on YouTube"]
                    .filter(Boolean)
                    .join(META_SEPARATOR)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <h2 className="font-semibold text-lg mb-3" style={{ color: MAC_NAVY }}>
        Follow the conference
      </h2>
      <div className="bg-white rounded-lg shadow-md border border-gray-200 divide-y divide-gray-100 mb-6">
        {macConferenceSocial.map((account) => (
          <a
            key={account.platform}
            href={account.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between p-3.5"
          >
            <span className="text-sm">
              <span className="font-semibold" style={{ color: MAC_NAVY }}>{account.platform}</span>{" "}
              <span className="text-muted-foreground">{account.handle}</span>
            </span>
            <ExternalLink className="h-4 w-4 text-gray-400" />
          </a>
        ))}
      </div>

      <h2 className="font-semibold text-lg mb-3" style={{ color: MAC_NAVY }}>
        Follow each school
      </h2>
      <p className="text-sm text-muted-foreground mb-3">
        The official athletics accounts for each MAC school. Open one to see its posts.
      </p>
      <div className="bg-white rounded-lg shadow-md border border-gray-200 divide-y divide-gray-100">
        {schoolsWithHandles.map((school) => {
          const accounts = schoolSocialHandles[school.id] ?? [];
          const isOpen = openSchoolId === school.id;
          return (
            <div key={school.id}>
              <button
                type="button"
                onClick={() => setOpenSchoolId(isOpen ? null : school.id)}
                className="flex w-full items-center gap-2.5 p-3.5 text-left"
                aria-expanded={isOpen}
              >
                {school.logoUrl && (
                  <LogoPlate size="sm" src={school.logoUrl} teamName={school.name} alt="" />
                )}
                <span className="flex-1 text-sm font-medium" style={{ color: MAC_NAVY }}>
                  {school.name} {school.mascot}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                />
              </button>
              {isOpen && (
                <div className="px-3.5 pb-3.5 pl-[3.25rem]">
                  {accounts.map((account) => (
                    <a
                      key={account.platform}
                      href={account.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between py-1.5 text-sm"
                    >
                      <span>
                        <span className="font-medium" style={{ color: MAC_NAVY }}>{account.platform}</span>{" "}
                        <span className="text-muted-foreground">{account.handle}</span>
                      </span>
                      <span className="text-xs text-gray-400">{hostLabel(account.url)}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground mt-6 leading-relaxed">
        Videos come from the MAC's “Get Some MACtion” YouTube channel. Social links go to the official conference and
        school accounts listed on their athletics sites.
      </p>
      </div>
    </div>
  );
}
