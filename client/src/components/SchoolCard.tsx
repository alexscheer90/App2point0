import type { CSSProperties } from "react";
import { Link } from "wouter";
import type { School } from "@shared/schema";
import LogoPlate from "@/components/LogoPlate";
import { darken, lighten, luminance, normalizeHex } from "../lib/teamTheme";

interface SchoolCardProps {
  school: School;
}

function bannerStyle(school: School): CSSProperties {
  const primary = normalizeHex(school.primaryColor, "#0b213e");
  return {
    "--school-top": luminance(primary) > 0.22 ? darken(primary, 0.12) : lighten(primary, 0.14),
    "--school-bot": darken(primary, 0.34),
  } as CSSProperties;
}

const SchoolCard = ({ school }: SchoolCardProps) => {
  return (
    <Link href={`/schools/${school.id}`} className="gd-school-card">
      <div className="gd-school-banner" style={bannerStyle(school)}>
        <LogoPlate
          src={school.logoUrl}
          teamName={school.name}
          alt={`${school.name} logo`}
          className="gd-school-plate"
        />
      </div>
      <div className="gd-school-copy">
        <h3 className="gd-school-name">{school.name}</h3>
        <p className="gd-school-mascot">{school.mascot}</p>
      </div>
    </Link>
  );
};

export default SchoolCard;
