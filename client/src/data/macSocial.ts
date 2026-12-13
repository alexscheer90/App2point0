/**
 * Official social accounts for the conference and its schools.
 *
 * Every handle was taken from the school's own athletics site (or the MAC's
 * own site for the conference accounts), so each link goes to a real page that
 * the school or the conference runs. These live here, next to the school data,
 * so the list is easy to keep current.
 */

export interface SocialAccount {
  /** Platform name shown in the app. */
  platform: string;
  /** Handle as shown on the profile, for example "@MACSports". */
  handle: string;
  /** Full profile address. */
  url: string;
}

export const macConferenceSocial: SocialAccount[] = [
  { platform: "X", handle: "@MACSports", url: "https://x.com/MACSports" },
  { platform: "Instagram", handle: "@macsports", url: "https://www.instagram.com/macsports/" },
  { platform: "YouTube", handle: "Get Some MACtion", url: "https://www.youtube.com/@GetSomeMACtion" },
  { platform: "Facebook", handle: "GetSomeMACtion", url: "https://www.facebook.com/GetSomeMACtion" },
  { platform: "TikTok", handle: "@macsports", url: "https://www.tiktok.com/@macsports" },
];

/** Keyed by the school ids the app uses. Only full members have accounts here. */
export const schoolSocialHandles: Record<string, SocialAccount[]> = {
  akron: [
    { platform: "X", handle: "@AkronZips", url: "https://x.com/AkronZips" },
    { platform: "Instagram", handle: "@zipsathletics", url: "https://instagram.com/zipsathletics/" },
  ],
  ballstate: [
    { platform: "X", handle: "@BallStateSports", url: "https://x.com/ballstatesports" },
    { platform: "Instagram", handle: "@ballstatesports", url: "https://instagram.com/ballstatesports/" },
  ],
  bowlinggreen: [
    { platform: "X", handle: "@BGSUAthletics", url: "https://x.com/BGSU_Athletics" },
    { platform: "Instagram", handle: "@bgfalcons", url: "https://instagram.com/bgfalcons" },
  ],
  buffalo: [
    { platform: "X", handle: "@UBuffaloBulls", url: "https://x.com/UBuffaloBulls" },
    { platform: "Instagram", handle: "@ubuffaloathletics", url: "https://instagram.com/ubuffaloathletics/" },
  ],
  centralmichigan: [
    { platform: "X", handle: "@CMUAthletics", url: "https://x.com/CMUAthletics" },
    { platform: "Instagram", handle: "@cmuathletics", url: "https://instagram.com/cmuathletics/" },
  ],
  easternmichigan: [
    { platform: "X", handle: "@EMUAthletics", url: "https://x.com/EMUAthletics" },
    { platform: "Instagram", handle: "@emuathletics", url: "https://instagram.com/emuathletics/" },
  ],
  kentstate: [
    { platform: "X", handle: "@KentStAthletics", url: "https://x.com/KentStAthletics" },
    { platform: "Instagram", handle: "@kentstathletics", url: "https://instagram.com/kentstathletics/" },
  ],
  massachusetts: [
    { platform: "X", handle: "@UMassAthletics", url: "https://x.com/UMassAthletics" },
    { platform: "Instagram", handle: "@umassathletics", url: "https://instagram.com/umassathletics/" },
  ],
  miamioh: [
    { platform: "X", handle: "@MiamiRedHawks", url: "https://x.com/MiamiRedHawks" },
    { platform: "Instagram", handle: "@miami_redhawks", url: "https://instagram.com/miami_redhawks/" },
  ],
  ohio: [
    { platform: "X", handle: "@OhioBobcats", url: "https://x.com/OhioBobcats" },
    { platform: "Instagram", handle: "@ohiobobcats", url: "https://instagram.com/ohiobobcats/" },
  ],
  toledo: [
    { platform: "X", handle: "@ToledoRockets", url: "https://x.com/ToledoRockets" },
    { platform: "Instagram", handle: "@utrockets", url: "https://instagram.com/utrockets/" },
  ],
  westernmichigan: [
    { platform: "X", handle: "@WMUBroncos", url: "https://x.com/WMUBroncos" },
    { platform: "Instagram", handle: "@wmubroncos_", url: "https://instagram.com/wmubroncos_/" },
  ],
};

/** The conference YouTube channel the Highlights page reads. */
export const MAC_YOUTUBE_URL = "https://www.youtube.com/@GetSomeMACtion";
