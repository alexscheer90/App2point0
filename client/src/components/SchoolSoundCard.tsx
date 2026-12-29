import { MAC_NAVY } from "../theme/brand";
import LogoPlate from "@/components/LogoPlate";
import { useId, useState } from "react";
import { SchoolSound } from "@shared/schema";
import { ChevronDown, Music } from "lucide-react";
import { useSchool } from "../hooks/useSchool";

interface SchoolSoundCardProps {
  sound: SchoolSound;
}

/**
 * One school song. The words stay closed until the song is tapped,
 * so the list stays short and easy to scan.
 */
const SchoolSoundCard = ({ sound }: SchoolSoundCardProps) => {
  const [open, setOpen] = useState(false);
  const { data: school } = useSchool(sound.schoolId);
  const lyricsId = useId();

  // Never use a white secondary color as an accent on a white card.
  const accentColor = school?.primaryColor || MAC_NAVY;
  const lyrics = sound.lyrics?.trim();

  return (
    <div
      className="gd-plain-card overflow-hidden"
      style={{ borderLeft: `5px solid ${accentColor}` }}
    >
      <button
        type="button"
        className="flex w-full items-center gap-3 p-3 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={lyricsId}
      >
        {school?.logoUrl && (
          <LogoPlate
            size="sm"
            src={school.logoUrl}
            teamName={school.name}
            alt={`${school.name} logo`}
            loading="lazy"
          />
        )}
        <span className="min-w-0 flex-1">
          <span
            className="flex items-center gap-2 text-base font-extrabold italic leading-tight"
            style={{ color: "var(--ink)" }}
          >
            <Music className="h-4 w-4 shrink-0" style={{ color: accentColor }} aria-hidden="true" />
            <span className="truncate">{sound.title}</span>
          </span>
          <span className="mt-0.5 block text-[11px] font-bold uppercase tracking-wide text-gray-500">
            {open ? "Hide lyrics" : "Show lyrics"}
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          style={{ color: accentColor }}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="px-3 pb-3" id={lyricsId}>
          {sound.description && (
            <p className="mb-2 text-xs font-semibold leading-5 text-gray-600">{sound.description}</p>
          )}

          {lyrics ? (
            <div
              className="px-3 py-2.5"
              style={{
                backgroundColor: "rgba(0, 0, 0, 0.035)",
                borderLeft: `3px solid ${accentColor}`,
                borderRadius: "6px",
              }}
            >
              <div className="whitespace-pre-line text-sm leading-6">{lyrics}</div>
            </div>
          ) : (
            <p className="text-xs font-semibold text-gray-600">Lyrics are not available yet.</p>
          )}
        </div>
      )}
    </div>
  );
};

export default SchoolSoundCard;
