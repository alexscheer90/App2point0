import http from "node:http";
import https from "node:https";
import type { Game } from "@shared/schema";
import type { GameAudioMedia, GameMedia, GameWatchLink } from "@shared/media";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";

const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";

const REQUEST_TIMEOUT_MS = 8_000;
const PROBE_TIMEOUT_MS = 3_500;
const AUDIO_CACHE_MS = 5 * 60 * 1000;
const AUDIO_FAILURE_CACHE_MS = 90 * 1000;
const MAX_AUDIO_CACHE_ENTRIES = 400;

interface AudioCacheEntry {
  at: number;
  value: GameAudioMedia | null;
  /** Do not start another refresh before this time (after a failed refresh). */
  retryAfter?: number;
}

const audioCache = new Map<string, AudioCacheEntry>();
const audioInFlight = new Map<string, Promise<GameAudioMedia | null>>();

async function fetchText(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<string> {
  const response = await fetchWithTimeout(
    url,
    {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
      },
    },
    timeoutMs,
  );
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}): ${url}`);
  }
  return response.text();
}

async function fetchJson<T>(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const response = await fetchWithTimeout(
    url,
    {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json,text/plain,*/*",
      },
    },
    timeoutMs,
  );
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}): ${url}`);
  }
  return (await response.json()) as T;
}

function parseHttpUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function isHlsUrl(value: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(value) || /\/manifest\//i.test(value);
}

/**
 * Turn a provider URL into a direct stream an HTML5 <audio> element can play.
 * Plain HTTP(S) media URLs pass through. HLS manifests we know how to map to a
 * direct AAC stream (Amperwave and iHeart) are converted; other HLS is left out
 * because Chrome and Firefox cannot play it without a player library.
 */
function toDirectStreamUrl(value: string | undefined): string | undefined {
  const url = parseHttpUrl(value);
  if (!url) return undefined;
  if (!isHlsUrl(value!)) return url.toString();

  if (/(^|\.)amperwave\.net$/i.test(url.hostname) && url.pathname.startsWith("/manifest/")) {
    const path = url.pathname
      .replace(/^\/manifest\//, "/direct/")
      .replace(/-hlsc\d+\.m3u8$/i, "-ibc2");
    if (path !== url.pathname) return `https://live.amperwave.net${path}`;
  }

  if (/(^|\.)ihrhls\.com$/i.test(url.hostname)) {
    const id = url.pathname.match(/^\/zc(\d+)\//i);
    if (id) return `https://stream.revma.ihrhls.com/zc${id[1]}`;
  }

  return undefined;
}

function prettyHost(hostname: string): string {
  const base = hostname.toLowerCase().replace(/^www\./, "").split(".")[0] || hostname;
  return base
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// ---------------------------------------------------------------------------
// Team-name matching for feeds that only link a station/source page
// ---------------------------------------------------------------------------

const TEAM_ALIASES: Record<string, string[]> = {
  "massachusetts": ["massachusetts", "umass"],
  "miami": ["miami", "miami oh", "miami ohio"],
  "miami oh": ["miami oh", "miami"],
  "central michigan": ["central michigan", "cmu"],
  "eastern michigan": ["eastern michigan", "emu"],
  "western michigan": ["western michigan", "wmu"],
  "bowling green": ["bowling green", "bgsu"],
  "ball state": ["ball state", "ball st"],
  "kent state": ["kent state", "kent st"],
  "northern illinois": ["northern illinois", "niu"],
  "umass lowell": ["umass lowell", "massachusetts lowell", "umass-lowell"],
  "saint louis": ["saint louis", "st louis", "slu"],
  "saint thomas": ["saint thomas", "st thomas"],
  "um dearborn": ["um dearborn", "michigan dearborn"],
};

function normalizeTeamName(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[.'\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleHasTeam(title: string, teamName: string): boolean {
  const name = normalizeTeamName(teamName);
  if (!name) return false;
  const paddedTitle = ` ${normalizeTeamName(title)} `;
  if (name === "ohio" && paddedTitle.includes(" ohio state ")) return false;

  const aliases = new Set([name, ...(TEAM_ALIASES[name] ?? [])]);
  for (const alias of Array.from(aliases)) {
    const normalizedAlias = normalizeTeamName(alias);
    if (normalizedAlias && paddedTitle.includes(` ${normalizedAlias} `)) return true;
  }
  return false;
}

function titleMatchesGame(title: string | undefined, game: Game): boolean {
  const home = String(game.homeTeamName || game.homeTeam || "");
  const away = String(game.awayTeamName || game.awayTeam || "");
  if (!title || !home || !away) return false;
  return titleHasTeam(title, home) && titleHasTeam(title, away);
}

function isCentralMichigan(teamName: string | undefined): boolean {
  const name = normalizeTeamName(String(teamName || ""));
  return name === "central michigan" || name === "cmu" || name.includes("central michigan");
}

// ---------------------------------------------------------------------------
// Audio resolution
// ---------------------------------------------------------------------------

interface ResolvedAudio {
  provider: string;
  streamUrl?: string;
  externalUrl: string;
  externalLabel: string;
  note?: string;
}

interface VarsityContent {
  contentUid?: string;
  title?: string;
  type?: string;
  streamType?: string;
  isLive?: boolean;
  publishDate?: string;
  expireDate?: string;
  playbackFormats?: Record<string, string>;
}

interface CmuMediaItem {
  id?: string;
  title?: string;
  description?: string;
  date_utc?: string;
  dateend_utc?: string;
  format?: string;
  sport_shortname?: string;
  global_sport_shortname?: string;
  premium?: boolean;
  auth_only_required?: boolean;
  authorized?: boolean;
  blackedOut?: boolean;
  formats?: Record<string, string>;
}

/**
 * Only relay streams the browser cannot reach itself (HTTP on an HTTPS app, or
 * hosts that refuse direct media requests). Restricting the proxy to these
 * exact hosts keeps the route from becoming an open relay.
 */
export function isProxyableAudioUrl(value: string): boolean {
  const url = parseHttpUrl(value);
  if (!url) return false;
  const host = url.hostname.toLowerCase();

  if (/^us\d+\.maindigitalstream\.com$/.test(host)) {
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      /^\/stream(?:\.(?:mp3|aac))?$/i.test(url.pathname)
    );
  }

  if (host === "wmhw.cmich.edu" || host === "www.wmhw.cmich.edu") {
    return url.pathname.toLowerCase() === "/live.mp3";
  }

  if (host === "img.leanstream.co") {
    return /^\/[A-Za-z0-9_-]{2,40}$/.test(url.pathname);
  }

  return false;
}

function toPlayableStreamUrl(streamUrl: string): string {
  // Relay LeanStream through our own origin so the stream is not subject to
  // third-party storage or media restrictions in embedded mobile browsers.
  return isProxyableAudioUrl(streamUrl)
    ? `/api/audio/proxy?url=${encodeURIComponent(streamUrl)}`
    : streamUrl;
}

function probeAudioUrl(target: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  const url = parseHttpUrl(target);
  if (!url) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const client = url.protocol === "https:" ? https : http;
    let request: http.ClientRequest;
    try {
      request = client.request(
        url,
        {
          method: "GET",
          headers: {
            "User-Agent": BROWSER_UA,
            Accept: "audio/*,*/*;q=0.8",
            "Icy-MetaData": "0",
          },
        },
        (response) => {
          const status = response.statusCode ?? 0;
          const ok = status >= 200 && status < 300;
          response.resume();
          response.destroy();
          request.destroy();
          finish(ok);
        },
      );
    } catch {
      finish(false);
      return;
    }

    request.setTimeout(timeoutMs, () => {
      request.destroy();
      finish(false);
    });
    request.on("error", () => finish(false));
    request.end();
  });
}

function pickVarsityStream(formats: Record<string, string> | undefined): string | undefined {
  if (!formats) return undefined;
  const entries = Object.entries(formats).filter(
    ([, value]) => typeof value === "string" && value.trim().length > 0,
  );
  if (entries.length === 0) return undefined;

  // Plain streams first; try the MP3 key first, then other non-HLS formats.
  const ordered = [...entries].sort(([a], [b]) => {
    const score = (key: string) => (key.toLowerCase() === "mp3" ? 0 : key.toLowerCase() === "mobileh264" ? 1 : 2);
    return score(a) - score(b);
  });
  for (const [, value] of ordered) {
    const direct = toDirectStreamUrl(value);
    if (direct) return toPlayableStreamUrl(direct);
  }
  return undefined;
}

async function resolveVarsity(url: URL, raw: string, game: Game): Promise<ResolvedAudio> {
  const fallback: ResolvedAudio = {
    provider: "Varsity Network",
    externalUrl: raw,
    externalLabel: "Open on Varsity Network",
  };

  try {
    if (url.pathname.includes("/audioapplink/")) {
      const match = url.pathname.match(/\/content\/([^/]+)/);
      if (!match) return fallback;
      const contentUid = decodeURIComponent(match[1]);
      const content = await fetchJson<VarsityContent>(
        `https://thevarsitynetwork.com/content-api/content/${encodeURIComponent(contentUid)}`,
      );
      const expiresAt = Date.parse(content.expireDate || "");
      // Once a live event has expired, the old stream URL can point at the
      // station's regular programming. Do not offer that as this game's audio.
      if (Number.isFinite(expiresAt) && expiresAt + 15 * 60 * 1000 < Date.now()) return fallback;
      const streamUrl = pickVarsityStream(content.playbackFormats);
      return streamUrl ? { ...fallback, streamUrl } : fallback;
    }

    if (url.pathname.includes("/feed/source/")) {
      const match = url.pathname.match(/\/feed\/source\/([^/]+)/);
      if (!match) return fallback;
      const sourceUid = decodeURIComponent(match[1]);
      const list = await fetchJson<VarsityContent[]>(
        `https://thevarsitynetwork.com/content-api/content?sourceUid=${encodeURIComponent(sourceUid)}&type=av&take=100`,
      );
      const gameTime = Date.parse(game.startTime || game.scheduledTime || "");

      const candidates = (Array.isArray(list) ? list : [])
        .filter((item) => {
          if (
            !item ||
            !(item.type === "av" || Boolean(item.playbackFormats)) ||
            (item.streamType && item.streamType !== "audio") ||
            !titleMatchesGame(item.title, game)
          ) {
            return false;
          }
          const expiresAt = Date.parse(item.expireDate || "");
          if (Number.isFinite(expiresAt) && expiresAt + 15 * 60 * 1000 < Date.now()) return false;
          return true;
        })
        .map((item) => {
          const itemTime = Date.parse(item.publishDate || "");
          const diff =
            Number.isFinite(itemTime) && Number.isFinite(gameTime)
              ? Math.abs(itemTime - gameTime)
              : 0;
          const isArchive = /archive/i.test(item.contentUid || "");
          const rank = isArchive ? 2_000_000 : item.isLive ? 0 : 1_000_000;
          return { item, score: rank + diff, tooFar: diff > 36 * 60 * 60 * 1000 };
        })
        .filter((entry) => !entry.tooFar)
        .sort((a, b) => a.score - b.score);

      for (const { item } of candidates.slice(0, 3)) {
        let streamUrl = pickVarsityStream(item.playbackFormats);
        if (!streamUrl && item.contentUid) {
          try {
            const detail = await fetchJson<VarsityContent>(
              `https://thevarsitynetwork.com/content-api/content/${encodeURIComponent(item.contentUid)}`,
            );
            streamUrl = pickVarsityStream(detail.playbackFormats);
          } catch {
            // Try the next candidate.
          }
        }
        if (streamUrl) return { ...fallback, streamUrl };
      }
    }
  } catch (error) {
    console.warn("Varsity Network audio lookup failed:", error instanceof Error ? error.message : error);
  }

  return fallback;
}

async function resolveSecureNet(url: URL, raw: string): Promise<ResolvedAudio> {
  const callsignMatch = url.pathname.match(/\/cirrusencore\/([A-Za-z0-9]+)/i);
  const provider = callsignMatch ? callsignMatch[1].toUpperCase() : "Radio stream";
  const fallback: ResolvedAudio = {
    provider,
    externalUrl: raw,
    externalLabel: provider === "Radio stream" ? "Open radio player" : `Open ${provider}`,
  };

  try {
    const html = await fetchText(raw);
    const match = html.match(/streamSRC\s*=\s*["']([^"']+)["']/i);
    if (!match?.[1]) return fallback;
    const cleaned = match[1].replace(/^\/\//, "https://").split("?")[0];
    const direct = toDirectStreamUrl(cleaned.replace(/^http:\/\//i, "https://"));
    if (!direct) return fallback;
    // SecureNet stations can stop serving their Icecast mount while the page
    // itself still loads. Check the mount before offering an in-app button.
    const reachable = await probeAudioUrl(direct);
    if (!reachable) {
      return {
        ...fallback,
        note: "The station stream did not respond. Open the official player to listen.",
      };
    }
    return { ...fallback, streamUrl: direct };
  } catch (error) {
    console.warn("SecureNet audio lookup failed:", error instanceof Error ? error.message : error);
    return fallback;
  }
}

async function resolveStreamTheWorldPage(
  url: URL,
  raw: string,
  provider: string,
): Promise<ResolvedAudio> {
  const fallback: ResolvedAudio = {
    provider,
    externalUrl: raw,
    externalLabel: `Open on ${provider}`,
  };

  try {
    const html = await fetchText(raw);
    const matches =
      html.match(
        /https?:\/\/(?:playerservices\.streamtheworld\.com|playerservices\.amperwave\.net)\/api\/livestream-redirect\/[A-Za-z0-9_]+\.(?:mp3|aac)/gi,
      ) ?? [];
    const chosen = matches.find((value) => /\.mp3$/i.test(value)) ?? matches[0];
    if (!chosen) return fallback;
    const direct = toDirectStreamUrl(chosen.replace(/^http:\/\//i, "https://"));
    return direct ? { ...fallback, streamUrl: direct } : fallback;
  } catch (error) {
    console.warn(`${provider} audio lookup failed:`, error instanceof Error ? error.message : error);
    return fallback;
  }
}

interface IHeartStationResponse {
  hits?: Array<{
    streams?: Record<string, string>;
    website?: string;
  }>;
}

async function resolveIHeart(raw: string): Promise<ResolvedAudio> {
  const fallback: ResolvedAudio = {
    provider: "iHeartRadio",
    externalUrl: raw,
    externalLabel: "Open on iHeartRadio",
  };

  try {
    const html = await fetchText(raw);
    const unescaped = html.replace(/\\"/g, '"');
    const stationMatch =
      unescaped.match(/"stream"\s*:\s*(\d+)/) ||
      unescaped.match(/"stream:(\d+)"/) ||
      html.match(/stream:(\d+)/);
    if (!stationMatch?.[1]) return fallback;
    const stationId = stationMatch[1];

    const station = await fetchJson<IHeartStationResponse>(
      `https://us.api.iheart.com/api/v2/content/liveStations/${encodeURIComponent(stationId)}`,
    );
    const streams = station.hits?.[0]?.streams ?? {};
    const ordered = [
      streams.secure_shoutcast_stream,
      streams.shoutcast_stream,
      streams.secure_hls_stream,
      streams.hls_stream,
    ].filter((value): value is string => Boolean(value));

    for (const candidate of ordered) {
      const direct = toDirectStreamUrl(candidate.replace(/^http:\/\//i, "https://"));
      if (direct) {
        return { ...fallback, streamUrl: direct };
      }
    }
    return fallback;
  } catch (error) {
    console.warn("iHeart audio lookup failed:", error instanceof Error ? error.message : error);
    return fallback;
  }
}

function findStreamUrl(value: unknown): string | undefined {
  if (typeof value === "string" && /^https?:\/\//i.test(value)) return value;
  if (value && typeof value === "object") {
    for (const child of Object.values(value as Record<string, unknown>)) {
      const found = findStreamUrl(child);
      if (found) return found;
    }
  }
  return undefined;
}

async function resolveMainDigitalStream(url: URL, raw: string): Promise<ResolvedAudio> {
  const pageUrl = `https://${url.host}${url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`}`;
  const fallback: ResolvedAudio = {
    provider: "WQBR Special Events Stream",
    externalUrl: pageUrl,
    externalLabel: "Open WQBR Special Events Stream",
  };

  try {
    const channels = await fetchJson<Array<{ name?: string; streams?: unknown }>>(
      `${pageUrl}?c=all&t=default`,
    );
    const channel = Array.isArray(channels) ? channels[0] : undefined;
    const provider = String(channel?.name || fallback.provider).trim() || fallback.provider;
    const streamUrl = findStreamUrl(channel?.streams);
    const fallbackWithName: ResolvedAudio = {
      provider,
      externalUrl: pageUrl,
      externalLabel: `Open ${provider}`,
    };
    if (!streamUrl || !isProxyableAudioUrl(streamUrl)) return fallbackWithName;

    // The stream server is HTTP only (mixed content in an HTTPS app), so relay
    // it through our own route. Skip the button if the stream cannot be reached.
    const reachable = await probeAudioUrl(streamUrl);
    if (!reachable) {
      return {
        ...fallbackWithName,
        note: "The special events stream is not live right now. Open the official player for event audio.",
      };
    }

    return {
      ...fallbackWithName,
      streamUrl: `/api/audio/proxy?url=${encodeURIComponent(streamUrl)}`,
    };
  } catch (error) {
    console.warn("MainDigitalStream audio lookup failed:", error instanceof Error ? error.message : error);
    return fallback;
  }
}

async function resolveWmhw(raw: string): Promise<ResolvedAudio> {
  const fallback: ResolvedAudio = {
    provider: "91.5 WMHW",
    externalUrl: "https://www.wmhw.org/listen-online-mountain-915",
    externalLabel: "Open WMHW",
  };
  const offlineNote =
    "The in-app WMHW stream is offline. Open WMHW's official listening page instead.";
  if (!parseHttpUrl(raw)) return { ...fallback, note: offlineNote };

  try {
    const reachable = await probeAudioUrl(raw);
    if (!reachable) return { ...fallback, note: offlineNote };
    return {
      ...fallback,
      streamUrl: `/api/audio/proxy?url=${encodeURIComponent(raw)}`,
      externalUrl: raw,
      externalLabel: "Open WMHW stream",
    };
  } catch {
    return { ...fallback, note: offlineNote };
  }
}

async function resolveCmu(url: URL, raw: string, game: Game): Promise<ResolvedAudio> {
  const fallback: ResolvedAudio = {
    provider: "CMU Chippewas All-Access",
    externalUrl: raw,
    externalLabel: "Open CMU All-Access",
  };

  try {
    const home = String(game.homeTeamName || game.homeTeam || "");
    const away = String(game.awayTeamName || game.awayTeam || "");
    const homeIsCmu = isCentralMichigan(home);
    const awayIsCmu = isCentralMichigan(away);
    if (!homeIsCmu && !awayIsCmu) return fallback;

    const opponent = homeIsCmu ? away : home;
    const items = await fetchJson<CmuMediaItem[]>(
      "https://cmuchippewas.com/services/allaccess.ashx/media/get?type=Live",
    );
    const gameTime = Date.parse(game.startTime || game.scheduledTime || "");

    const matches = (Array.isArray(items) ? items : [])
      .filter((item) => {
        if (!item || String(item.format || "").toLowerCase() !== "audio") return false;
        if (
          item.premium === true ||
          item.auth_only_required === true ||
          item.authorized === false ||
          item.blackedOut === true
        ) {
          return false;
        }
        const endsAt = Date.parse(item.dateend_utc || "");
        if (Number.isFinite(endsAt) && endsAt + 30 * 60 * 1000 < Date.now()) return false;
        const itemSport = String(item.sport_shortname || item.global_sport_shortname || "").toLowerCase();
        if (itemSport && game.sportId && itemSport !== game.sportId.toLowerCase()) return false;
        if (!titleHasTeam(String(item.title || item.description || ""), opponent)) return false;
        const itemTime = Date.parse(item.date_utc || "");
        if (
          Number.isFinite(itemTime) &&
          Number.isFinite(gameTime) &&
          Math.abs(itemTime - gameTime) > 36 * 60 * 60 * 1000
        ) {
          return false;
        }
        return true;
      })
      .map((item) => {
        const itemTime = Date.parse(item.date_utc || "");
        const diff =
          Number.isFinite(itemTime) && Number.isFinite(gameTime)
            ? Math.abs(itemTime - gameTime)
            : Number.POSITIVE_INFINITY;
        return { item, diff };
      })
      .sort((a, b) => a.diff - b.diff);

    const best = matches[0]?.item;
    if (!best) return fallback;

    const formats = best.formats ?? {};
    const candidate = formats.mp3 || formats.MobileH264 || formats.HLSDVR || Object.values(formats)[0];
    const streamUrl = candidate ? toDirectStreamUrl(String(candidate)) : undefined;
    if (!streamUrl) return fallback;

    const eventUrl = best.id
      ? `https://cmuchippewas.com/watch/?Live=${encodeURIComponent(best.id)}`
      : raw;
    return { ...fallback, streamUrl, externalUrl: eventUrl, externalLabel: "Open CMU All-Access" };
  } catch (error) {
    console.warn("CMU audio lookup failed:", error instanceof Error ? error.message : error);
    return fallback;
  }
}

function fallbackForRaw(url: URL, raw: string): ResolvedAudio {
  const host = url.hostname.toLowerCase();
  if (host === "thevarsitynetwork.com" || host.endsWith(".thevarsitynetwork.com")) {
    return { provider: "Varsity Network", externalUrl: raw, externalLabel: "Open on Varsity Network" };
  }
  if (host.endsWith("iheart.com")) {
    return { provider: "iHeartRadio", externalUrl: raw, externalLabel: "Open on iHeartRadio" };
  }
  if (host === "wkzo.com" || host === "www.wkzo.com") {
    return { provider: "WKZO", externalUrl: raw, externalLabel: "Open on WKZO" };
  }
  if (host === "jack1065.com" || host === "www.jack1065.com") {
    return { provider: "JACK 106.5", externalUrl: raw, externalLabel: "Open on JACK 106.5" };
  }
  if (host.endsWith("securenetsystems.net")) {
    return { provider: "Radio stream", externalUrl: raw, externalLabel: "Open radio player" };
  }
  if (host.endsWith("maindigitalstream.com")) {
    return {
      provider: "WQBR Special Events Stream",
      externalUrl: raw,
      externalLabel: "Open WQBR Special Events Stream",
    };
  }
  if (host.endsWith("wmhw.cmich.edu")) {
    return {
      provider: "91.5 WMHW",
      externalUrl: "https://www.wmhw.org/listen-online-mountain-915",
      externalLabel: "Open WMHW",
      note: "The in-app WMHW stream is offline. Open WMHW's official listening page instead.",
    };
  }
  if (host === "cmuchippewas.com" || host.endsWith(".cmuchippewas.com")) {
    return { provider: "CMU Chippewas All-Access", externalUrl: raw, externalLabel: "Open CMU All-Access" };
  }
  const provider = prettyHost(host);
  return { provider, externalUrl: raw, externalLabel: `Open ${provider}` };
}

async function resolveAudioByHost(url: URL, raw: string, game: Game): Promise<ResolvedAudio> {
  const host = url.hostname.toLowerCase();
  if (host === "thevarsitynetwork.com" || host.endsWith(".thevarsitynetwork.com")) {
    return resolveVarsity(url, raw, game);
  }
  if (host === "radio.securenetsystems.net") {
    return resolveSecureNet(url, raw);
  }
  if (host === "wkzo.com" || host === "www.wkzo.com") {
    return resolveStreamTheWorldPage(url, raw, "WKZO");
  }
  if (host === "jack1065.com" || host === "www.jack1065.com") {
    return resolveStreamTheWorldPage(url, raw, "JACK 106.5");
  }
  if (host.endsWith("iheart.com")) {
    return resolveIHeart(raw);
  }
  if (host.endsWith("maindigitalstream.com")) {
    return resolveMainDigitalStream(url, raw);
  }
  if (host === "wmhw.cmich.edu" || host === "www.wmhw.cmich.edu") {
    return resolveWmhw(raw);
  }
  if (host === "cmuchippewas.com" || host.endsWith(".cmuchippewas.com")) {
    return resolveCmu(url, raw, game);
  }
  return fallbackForRaw(url, raw);
}

function toGameAudioMedia(resolved: ResolvedAudio): GameAudioMedia {
  const media: GameAudioMedia = {
    available: Boolean(resolved.streamUrl),
    provider: resolved.provider,
    externalUrl: resolved.externalUrl,
    externalLabel: resolved.externalLabel,
  };
  if (resolved.streamUrl) media.streamUrl = resolved.streamUrl;
  if (resolved.note) media.note = resolved.note;
  return media;
}

function audioKeyForGame(game: Game): { raw: string; url: URL; key: string } | null {
  const raw = game.links?.s_audio;
  const url = parseHttpUrl(raw);
  if (!raw || !url) return null;
  return { raw, url, key: `${raw}|${game.id}` };
}

function isVerifiedAudio(value: GameAudioMedia | null | undefined): value is GameAudioMedia {
  return Boolean(value?.available && value.streamUrl);
}

function setAudioCache(key: string, entry: AudioCacheEntry): void {
  // Re-insert so the oldest entry is always the first key in the map.
  audioCache.delete(key);
  audioCache.set(key, entry);
  while (audioCache.size > MAX_AUDIO_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (!oldestKey) break;
    audioCache.delete(oldestKey);
  }
}

/** Last known audio for this game, including a verified stream kept during refresh. */
export function getCachedGameAudio(game: Game): GameAudioMedia | null {
  const info = audioKeyForGame(game);
  if (!info) return null;
  return audioCache.get(info.key)?.value ?? null;
}

/** True while the server is resolving or refreshing this game's audio. */
export function isGameMediaRefreshing(game: Game): boolean {
  const info = audioKeyForGame(game);
  if (!info) return false;
  return audioInFlight.has(info.key);
}

/** Clear cached media between checks. */
export function resetGameMediaCacheForTests(): void {
  audioCache.clear();
  audioInFlight.clear();
}

/** Seed one cached audio answer at a chosen age for checks. */
export function seedGameMediaCacheForTests(
  game: Game,
  value: GameAudioMedia | null,
  at = Date.now(),
): void {
  const info = audioKeyForGame(game);
  if (!info) return;
  setAudioCache(info.key, { at, value });
}

function refreshAudio(
  info: { raw: string; url: URL; key: string },
  game: Game,
  previousVerified: GameAudioMedia | null,
): Promise<GameAudioMedia | null> {
  const running = audioInFlight.get(info.key);
  if (running) return running;

  const task = (async (): Promise<GameAudioMedia | null> => {
    let value: GameAudioMedia;
    try {
      value = toGameAudioMedia(await resolveAudioByHost(info.url, info.raw, game));
    } catch (error) {
      console.warn("Audio resolution failed:", error instanceof Error ? error.message : error);
      value = toGameAudioMedia(fallbackForRaw(info.url, info.raw));
    }

    const now = Date.now();
    const existing = audioCache.get(info.key);
    const verified = previousVerified ?? (isVerifiedAudio(existing?.value) ? existing.value : null);
    if (verified && !isVerifiedAudio(value)) {
      // Never replace a verified stream with a miss from a refresh. Keep the
      // stream available and try the provider again after the short backoff.
      setAudioCache(info.key, {
        at: existing?.at ?? now,
        value: verified,
        retryAfter: now + AUDIO_FAILURE_CACHE_MS,
      });
      return verified;
    }

    setAudioCache(info.key, { at: now, value });
    return value;
  })().finally(() => {
    if (audioInFlight.get(info.key) === task) audioInFlight.delete(info.key);
  });
  audioInFlight.set(info.key, task);
  return task;
}

async function resolveAudioForGame(game: Game): Promise<GameAudioMedia | null> {
  const info = audioKeyForGame(game);
  if (!info) return null;

  const cached = audioCache.get(info.key);
  if (cached) {
    const now = Date.now();
    const ttl = isVerifiedAudio(cached.value) ? AUDIO_CACHE_MS : AUDIO_FAILURE_CACHE_MS;
    const fresh = now - cached.at < ttl;
    const inFlight = audioInFlight.has(info.key);
    if (fresh && !inFlight) return cached.value;
    const canRefresh = !cached.retryAfter || now >= cached.retryAfter;
    if (!inFlight && canRefresh) {
      // A cached list answers at once. A verified stream stays on screen while
      // the provider is checked again in the background.
      void refreshAudio(info, game, isVerifiedAudio(cached.value) ? cached.value : null).catch(
        () => {},
      );
    }
    return cached.value;
  }

  // No saved answer yet: wait for this first lookup. The route stops waiting
  // at 4.5 seconds and the in-flight lookup still fills the cache for the next
  // poll, so the stream appears automatically when it is ready.
  return refreshAudio(info, game, null);
}

// ---------------------------------------------------------------------------
// Watch link classification
// ---------------------------------------------------------------------------

const PROVIDER_HOME: Record<string, { href: string; label: string }> = {
  "ESPN+": { href: "https://plus.espn.com/", label: "Open ESPN+" },
  "Big Ten Network+": { href: "https://www.bigtenplus.com/", label: "Open Big Ten Network+" },
  "FloWrestling": { href: "https://www.flowrestling.org/", label: "Open FloWrestling" },
  "CBS Sports Network": { href: "https://www.cbssportsnetwork.com/", label: "Open CBS Sports Network" },
  "PSAC Digital Network": { href: "https://psacsportsdigitalnetwork.com/", label: "Open PSAC Digital Network" },
  "YouTube": { href: "https://www.youtube.com/", label: "Open YouTube" },
};

function classifyVideoUrl(raw: string): GameWatchLink | null {
  const url = parseHttpUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (host === "espn.com" || host === "espn.go.com") {
    if (
      path.startsWith("/watch/player") ||
      path.startsWith("/watch/_/") ||
      path.startsWith("/watch/catalog") ||
      path.startsWith("/watch/event")
    ) {
      return { href: raw, label: "Watch on ESPN", provider: "ESPN", kind: "event" };
    }
    // Search URLs, game pages and the bare /watch/ home page are not video links.
    return null;
  }

  if (host === "plus.espn.com") {
    if (path === "/" || path === "/home") {
      return { ...PROVIDER_HOME["ESPN+"], provider: "ESPN+", kind: "provider" };
    }
    return { href: raw, label: "Watch on ESPN+", provider: "ESPN+", kind: "event" };
  }

  if (host === "bigtenplus.com" || host.endsWith(".bigtenplus.com")) {
    if (path === "/" || path === "/en-int/page/home") {
      return { ...PROVIDER_HOME["Big Ten Network+"], provider: "Big Ten Network+", kind: "provider" };
    }
    return { href: raw, label: "Watch on Big Ten Network+", provider: "Big Ten Network+", kind: "event" };
  }

  if (host === "flowrestling.org" || host.endsWith(".flowrestling.org")) {
    if (path.startsWith("/events/")) {
      return { href: raw, label: "Watch on FloWrestling", provider: "FloWrestling", kind: "event" };
    }
    return {
      href: path === "/" ? PROVIDER_HOME["FloWrestling"].href : raw,
      label: "Open FloWrestling",
      provider: "FloWrestling",
      kind: "provider",
    };
  }

  if (host === "cbssportsnetwork.com" || host.endsWith(".cbssportsnetwork.com")) {
    return {
      href: raw,
      label: PROVIDER_HOME["CBS Sports Network"].label,
      provider: "CBS Sports Network",
      kind: "provider",
    };
  }

  if (host === "cbssports.com" || host.endsWith(".cbssports.com")) {
    return {
      href: raw,
      label: PROVIDER_HOME["CBS Sports Network"].label,
      provider: "CBS Sports Network",
      kind: "provider",
    };
  }

  if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
    if (host === "youtu.be" || path === "/watch" || path.startsWith("/live/") || path.startsWith("/embed/")) {
      return { href: raw, label: "Watch on YouTube", provider: "YouTube", kind: "event" };
    }
    if (path.endsWith("/streams")) {
      return { href: raw, label: "More streams on YouTube", provider: "YouTube", kind: "provider" };
    }
    return {
      href: path === "/" ? PROVIDER_HOME.YouTube.href : raw,
      label: "Open YouTube",
      provider: "YouTube",
      kind: "provider",
    };
  }

  if (host === "psacsportsdigitalnetwork.com" || host.endsWith(".psacsportsdigitalnetwork.com")) {
    if (path === "/") {
      return {
        href: PROVIDER_HOME["PSAC Digital Network"].href,
        label: PROVIDER_HOME["PSAC Digital Network"].label,
        provider: "PSAC Digital Network",
        kind: "provider",
      };
    }
    return {
      href: raw,
      label: PROVIDER_HOME["PSAC Digital Network"].label,
      provider: "PSAC Digital Network",
      kind: "provider",
    };
  }

  // Any other real, non-root page is better than dropping a future provider's
  // link. Label it by its host so the user knows where it opens.
  if (path !== "/") {
    const provider = prettyHost(host);
    return { href: raw, label: `Open ${provider}`, provider, kind: "provider" };
  }
  return null;
}

export function buildWatchLinks(game: Game): GameWatchLink[] {
  const rawVideos = [game.links?.s_video, game.videoUrl].filter(
    (value): value is string => Boolean(value && value.trim()),
  );
  const classified = rawVideos
    .map(classifyVideoUrl)
    .filter((link): link is GameWatchLink => Boolean(link));

  const eventLinks = classified.filter((link) => link.kind === "event");
  const providerLinks = classified.filter((link) => link.kind === "provider");
  const eventProviders = new Set(eventLinks.map((link) => link.provider));

  const links: GameWatchLink[] = [];
  const seen = new Set<string>();
  const add = (link: GameWatchLink | null) => {
    if (!link || seen.has(link.href)) return;
    seen.add(link.href);
    links.push(link);
  };

  for (const link of eventLinks) add(link);
  for (const link of providerLinks) {
    if (eventProviders.has(link.provider)) continue;
    add(link);
  }

  return links;
}

export async function resolveGameMedia(game: Game): Promise<GameMedia> {
  const audio = await resolveAudioForGame(game);
  return {
    gameId: game.id,
    audio,
    watch: buildWatchLinks(game),
  };
}
