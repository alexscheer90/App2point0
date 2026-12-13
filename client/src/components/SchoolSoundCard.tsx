import { MAC_NAVY } from "../theme/brand";
import { useId, useState } from "react";
import { SchoolSound } from "@shared/schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ChevronDown, Music } from "lucide-react";
import { useSchool } from "../hooks/useSchool";
import { getOptimizedImagePath, handleImageError } from "../utils/imageOptimizer";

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

  // Helper function to convert hex color to rgba with opacity
  const getBgColor = (hex: string, opacity: number = 0.15) => {
    if (hex.startsWith("#")) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    return hex;
  };

  const accentColor = school
    ? sound.type === "fight_song"
      ? school.primaryColor
      : school.secondaryColor || school.primaryColor
    : MAC_NAVY;

  const getCardStyle = () => {
    if (!school) return {};
    return {
      backgroundColor:
        sound.type === "fight_song"
          ? getBgColor(school.primaryColor, 0.15)
          : getBgColor(school.secondaryColor || school.primaryColor, 0.15),
      borderLeft: `4px solid ${accentColor}`,
    };
  };

  const lyrics = sound.lyrics?.trim();

  return (
    <Card className="overflow-hidden" style={getCardStyle()}>
      <CardHeader className="p-0">
        <button
          type="button"
          className="flex w-full items-center gap-3 p-4 text-left"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={lyricsId}
        >
          {school?.logoUrl && (
            <span className="w-8 h-8 flex-shrink-0">
              <img
                src={school.logoUrl}
                alt={`${school.name} logo`}
                className="w-full h-full object-contain"
                onError={(e) => {
                  e.currentTarget.src = getOptimizedImagePath(school.name, true);
                  handleImageError(e);
                }}
                loading="lazy"
              />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-lg font-semibold">
              <Music className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
              <span className="truncate">{sound.title}</span>
            </span>
            <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
              {open ? "Hide lyrics" : "Show lyrics"}
            </span>
          </span>
          <ChevronDown
            className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
            style={{ color: accentColor }}
            aria-hidden="true"
          />
        </button>
      </CardHeader>

      {open && (
        <CardContent className="pt-0 pb-4" id={lyricsId}>
          {sound.description && (
            <p className="text-sm text-muted-foreground mb-3">{sound.description}</p>
          )}

          {lyrics ? (
            <div
              className="px-3 py-3"
              style={{
                backgroundColor: school
                  ? sound.type === "fight_song"
                    ? getBgColor(school.primaryColor, 0.08)
                    : getBgColor(school.secondaryColor || school.primaryColor, 0.08)
                  : "transparent",
                borderLeft: `3px solid ${accentColor}`,
                borderRadius: "0.375rem",
              }}
            >
              <div className="whitespace-pre-line text-sm leading-6">{lyrics}</div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Lyrics are not available yet.</p>
          )}
        </CardContent>
      )}
    </Card>
  );
};

export default SchoolSoundCard;
