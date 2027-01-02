import type { GameAudioMedia } from "@shared/media";
import type { SchoolSound } from "@shared/schema";
import {
  createPodcastTrack,
  createRadioTrack,
  createSchoolSoundTrack,
  hasAuthorizedSchoolAudio,
  type AudioTrack,
} from "@shared/audioPlayback";
import type { PodcastEpisode } from "../services/podcastFeedParser";
import { apiUrl } from "./apiBase";

export interface OfficialAudioLink {
  url: string;
  label: string;
}

/** The official provider destination to show when in-app audio is unavailable. */
export function officialAudioLink(
  audio: Pick<GameAudioMedia, "provider" | "externalUrl" | "externalLabel"> | null | undefined,
): OfficialAudioLink | null {
  const raw = audio?.externalUrl?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  } catch {
    return null;
  }
  const label =
    audio?.externalLabel?.trim() ||
    (audio?.provider ? `Open ${audio.provider}` : "Open audio provider");
  return { url: raw, label };
}

export function radioTrackForGame(input: {
  gameId: string;
  title: string;
  audio: GameAudioMedia | null | undefined;
}): AudioTrack | null {
  const audio = input.audio;
  if (!audio?.available || !audio.streamUrl) return null;
  return createRadioTrack({
    gameId: input.gameId,
    title: input.title,
    provider: audio.provider,
    streamUrl: apiUrl(audio.streamUrl),
    externalUrl: audio.externalUrl,
    externalLabel: audio.externalLabel,
  });
}

export function podcastTrackForEpisode(input: {
  showId: string;
  showName: string;
  host: string;
  fallbackArtworkUrl?: string;
  episode: PodcastEpisode;
  externalUrl?: string | null;
  externalLabel?: string;
}): AudioTrack {
  return createPodcastTrack({
    showId: input.showId,
    showName: input.showName,
    host: input.host,
    episodeId: input.episode.id,
    title: input.episode.title,
    audioUrl: input.episode.audioUrl,
    artworkUrl: input.episode.imageUrl || input.fallbackArtworkUrl,
    durationSeconds: input.episode.durationSeconds,
    externalUrl: input.externalUrl || input.episode.audioUrl || undefined,
    externalLabel: input.externalLabel || "Open episode audio",
  });
}

export function schoolSoundTrack(
  sound: SchoolSound,
  schoolName?: string,
  artworkUrl?: string,
): AudioTrack | null {
  if (!hasAuthorizedSchoolAudio(sound.audioUrl)) return null;
  return createSchoolSoundTrack({
    soundId: sound.id,
    title: sound.title,
    schoolName,
    audioUrl: sound.audioUrl.trim(),
    artworkUrl,
  });
}
