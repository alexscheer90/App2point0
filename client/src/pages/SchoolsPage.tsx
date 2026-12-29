import { useState } from "react";
import type { CSSProperties } from "react";
import { ExternalLink } from "lucide-react";
import type { School } from "@shared/schema";
import PageHero from "../components/PageHero";
import SchoolCard from "../components/SchoolCard";
import LogoPlate from "../components/LogoPlate";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMacSchools } from "../hooks/useSchool";
import { darken, lighten, luminance, normalizeHex } from "../lib/teamTheme";

// External URLs for affiliate schools
const getSchoolUrl = (school: School): string => {
  const urls: Record<string, string> = {
    jmu: "https://jmusports.com/",
    appstate: "https://appstatesports.com/",
    longwood: "https://longwoodlancers.com/",
    bellarmine: "https://athletics.bellarmine.edu/",
    chicagostate: "https://gocsucougars.com/",
    siuedwardsville: "https://siuecougars.com/",
    lockhaven: "https://golhu.com/",
    georgemason: "https://gomason.com/",
    rider: "https://gobroncs.com/",
    edinboro: "https://goedup.com/",
    clevelandstate: "https://csuvikings.com/",
    clarion: "https://clariongoldeneagles.com/",
    bloomsburg: "https://buhuskies.com/",
    robertmorris: "https://rmucolonials.com/",
    detroitmercy: "https://detroittitans.com/",
    youngstownstate: "https://ysusports.com/",
    sacramentostate: "https://hornetsports.com/",
    delaware: "https://bluehens.com/",
    highpoint: "https://highpointpanthers.com/",
    temple: "https://owlsports.com/",
    drake: "https://godrakebulldogs.com/",
    omaha: "https://omavs.com/",
  };
  return urls[school.id] || "#";
};

function bannerStyle(school: School): CSSProperties {
  const primary = normalizeHex(school.primaryColor, "#0b213e");
  return {
    "--school-top": luminance(primary) > 0.22 ? darken(primary, 0.12) : lighten(primary, 0.14),
    "--school-bot": darken(primary, 0.34),
  } as CSSProperties;
}

// Affiliate schools link to their official athletics site. Full members open
// the school profile inside the app.
const AffiliateSchoolCard = ({ school }: { school: School }) => {
  const href = getSchoolUrl(school);
  const external = href !== "#";
  return (
    <a
      href={external ? href : `/schools/${school.id}`}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className="gd-school-card"
    >
      <div className="gd-school-banner" style={bannerStyle(school)}>
        <LogoPlate
          src={school.logoUrl}
          teamName={school.name}
          alt={`${school.name} logo`}
          className="gd-school-plate"
        />
        {external && (
          <span className="gd-school-ext" aria-hidden="true">
            <ExternalLink className="h-3 w-3" />
          </span>
        )}
      </div>
      <div className="gd-school-copy">
        <h3 className="gd-school-name">{school.name}</h3>
        <p className="gd-school-mascot">{school.mascot}</p>
        <p className="gd-school-loc">
          {school.city}, {school.state}
        </p>
      </div>
    </a>
  );
};

const SchoolsPage = () => {
  const { data: schools, isLoading } = useMacSchools();
  const [activeTab, setActiveTab] = useState("mac");

  // Separate schools into MAC and Affiliate categories. The affiliate card grid
  // is sorted by full school name so it stays alphabetical as members change.
  const macSchools = schools?.filter((school) => !school.affiliate) || [];
  const affiliateSchools = (schools?.filter((school) => school.affiliate) || []).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <div className="pb-6">
      <PageHero
        kicker="The conference and its guests"
        title="MAC Schools"
        subtitle="The full members and the affiliate schools that compete in MAC sports."
        watermark="SCHOOLS"
      />

      <div className="gd-section">
        <Tabs defaultValue="mac" value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="gd-tabs-list gd-tabs-list--2">
            <TabsTrigger value="mac" className="gd-tab">
              Full Members
            </TabsTrigger>
            <TabsTrigger value="affiliate" className="gd-tab">
              Affiliates
            </TabsTrigger>
          </TabsList>

          <TabsContent value="mac" className="mt-4 focus-visible:outline-none">
            {isLoading ? (
              <div className="grid grid-cols-2 gap-2.5">
                {Array(12)
                  .fill(0)
                  .map((_, index) => (
                    <Skeleton key={index} className="h-36 w-full rounded-xl" />
                  ))}
              </div>
            ) : macSchools.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {macSchools.map((school) => (
                  <SchoolCard key={school.id} school={school} />
                ))}
              </div>
            ) : (
              <div className="gd-plain-card p-8 text-center">
                <p className="text-sm text-muted-foreground">No MAC schools found.</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="affiliate" className="mt-4 focus-visible:outline-none">
            {isLoading ? (
              <div className="grid grid-cols-2 gap-2.5">
                {Array(8)
                  .fill(0)
                  .map((_, index) => (
                    <Skeleton key={index} className="h-36 w-full rounded-xl" />
                  ))}
              </div>
            ) : affiliateSchools.length > 0 ? (
              <>
                <div className="gd-plain-card mb-3 p-3">
                  <h3 className="text-xs font-black italic uppercase tracking-wide text-macnavy">
                    About Affiliate Members
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    MAC affiliate members compete in specific sports but are not full conference
                    members. Tap a school card to visit its official athletics website.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {affiliateSchools.map((school) => (
                    <AffiliateSchoolCard key={school.id} school={school} />
                  ))}
                </div>
              </>
            ) : (
              <div className="gd-plain-card p-8 text-center">
                <p className="text-sm text-muted-foreground">No affiliate schools found.</p>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default SchoolsPage;
