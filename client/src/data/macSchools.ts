import { School } from "@shared/schema";
import akronLogo from "@assets/Akron.png";
import ballStateLogo from "@assets/Ball State.png";
import bgsuLogo from "@assets/BGSU.png";
import buffaloLogo from "@assets/Buffalo.png";
import cmuLogo from "@assets/CMU.png";
import emuLogo from "@assets/EMU.png";
import kentStateLogo from "@assets/Kent State.png";
import miamiLogo from "@assets/Miami.png";
import ohioLogo from "@assets/Ohio.png";
import toledoLogo from "@assets/Toledo.png";
import wmuLogo from "@assets/WMU.png";
import massachusettsLogo from "@assets/UMass.png";

// Affiliate school logos
import jmuLogo from "@assets/JMU.webp";
import appStateLogo from "@assets/Appalachian_State_Mountaineers_logo.svg.png";
import longwoodLogo from "@assets/Longwood_Lancers_logo.svg.png";
import bellarmineLogo from "@assets/Bellarmine.png";
import siuEdwardsvilleLogo from "@assets/SIU Edwardsville.png";
import georgeMasonLogo from "@assets/George Mason.png";
import riderLogo from "@assets/Rider_Broncs.svg.png";
import lockHavenLogo from "@assets/Lock_Haven_Bald_Eagles_logo.svg.png";
import edinboroLogo from "@assets/Edinboro_Fighting_Scots_current_logo.svg.png";
import clarionLogo from "@assets/Clarion_Golden_Eagles_logo.svg.png";
import bloomsburgLogo from "@assets/Bloomsburg Huskies Logo-01.png";
import robertMorrisLogo from "@assets/rmu_logo_1.png";
import youngstownStateLogo from "@assets/Youngstown_State_Penguins_logo.svg.png";
import detroitMercyLogo from "@assets/Detroit_Titans_logo.svg.png";
import ncaaLogo from "@assets/IMG_0788.png"; // NCAA logo for non-MAC schools
// Import Ohio State logo from the public directory
const ohioStateLogo = "/school-logos/non-mac/ohiostate.png";
const uicLogo =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/UIC_Flames_wordmark.svg/500px-UIC_Flames_wordmark.svg.png";

// Export the NCAA logo for use in other components
export const ncaaLogoUrl = ncaaLogo;

// Non-MAC schools that we compete against frequently
export const nonMacSchools: School[] = [
  {
    id: "ohiostate",
    name: "Ohio State",
    shortName: "Ohio St",
    mascot: "Buckeyes",
    primaryColor: "#BB0000", // Scarlet
    secondaryColor: "#666666", // Gray
    logoUrl: "/school-logos/non-mac/ohiostate.png",
    city: "Columbus",
    state: "OH",
    affiliate: false
  },
  {
    id: "notredame", 
    name: "Notre Dame",
    shortName: "Notre Dame",
    mascot: "Fighting Irish",
    primaryColor: "#0C2340", // Navy
    secondaryColor: "#C99700", // Gold
    logoUrl: ncaaLogo, // Using NCAA logo as fallback
    city: "South Bend",
    state: "IN",
    affiliate: false
  },
  {
    id: "michigan",
    name: "Michigan", 
    shortName: "Michigan",
    mascot: "Wolverines",
    primaryColor: "#00274C", // Navy
    secondaryColor: "#FFCB05", // Maize
    logoUrl: ncaaLogo, // Using NCAA logo as fallback
    city: "Ann Arbor",
    state: "MI",
    affiliate: false
  },
  {
    id: "northernkentucky",
    name: "Northern Kentucky",
    shortName: "NKU",
    mascot: "Norse",
    primaryColor: "#000000", // Black
    secondaryColor: "#FFC72C", // Gold
    logoUrl: "/school-logos/non-mac/northernkentucky.png",
    city: "Highland Heights",
    state: "KY",
    affiliate: false
  },
  {
    id: "valparaiso",
    name: "Valparaiso",
    shortName: "Valpo",
    mascot: "Beacons",
    primaryColor: "#432818", // Brown
    secondaryColor: "#FFC72C", // Gold
    logoUrl: "/school-logos/non-mac/valparaiso.png",
    city: "Valparaiso",
    state: "IN",
    affiliate: false
  }
];

// This data would ideally come from an API, but for demo purposes
// we're hard-coding the Mid-American Conference schools
export const macSchools: School[] = [
  {
    id: "akron",
    name: "Akron",
    shortName: "Akron",
    mascot: "Zips",
    primaryColor: "#070C72", // Buchtel Blue (2025 official)
    secondaryColor: "#9D9362", // Prezi Gold (2025 official)
    logoUrl: akronLogo,
    city: "Akron",
    state: "OH",
    sidearmUrl: "https://gozips.com",
    sidearmScoresApi: "https://gozips.com/services/scores_live_sports.aspx",
  },
  {
    id: "ballstate",
    name: "Ball State",
    shortName: "Ball St",
    mascot: "Cardinals",
    primaryColor: "#BA0C2F",
    secondaryColor: "#FFFFFF",
    logoUrl: ballStateLogo,
    city: "Muncie",
    state: "IN",
    sidearmUrl: "https://ballstatesports.com",
    sidearmScoresApi: "https://ballstatesports.com/services/scores_live_sports.aspx",
  },
  {
    id: "bowlinggreen",
    name: "Bowling Green",
    shortName: "BGSU",
    mascot: "Falcons",
    primaryColor: "#FD5000", // BGSU Orange (official)
    secondaryColor: "#4F2C1D", // BGSU Brown (official)
    logoUrl: bgsuLogo,
    city: "Bowling Green",
    state: "OH",
    sidearmUrl: "https://bgsufalcons.com",
    sidearmScoresApi: "https://bgsufalcons.com/services/scores_live_sports.aspx",
  },
  {
    id: "buffalo",
    name: "Buffalo",
    shortName: "UB",
    mascot: "Bulls",
    primaryColor: "#005BBB",
    secondaryColor: "#FFFFFF",
    logoUrl: buffaloLogo,
    city: "Buffalo",
    state: "NY",
    sidearmUrl: "https://ubbulls.com",
    sidearmScoresApi: "https://ubbulls.com/services/scores_live_sports.aspx",
  },
  {
    id: "centralmichigan",
    name: "Central Michigan",
    shortName: "CMU",
    mascot: "Chippewas",
    primaryColor: "#6A0032",
    secondaryColor: "#FFC82E",
    logoUrl: cmuLogo,
    city: "Mount Pleasant",
    state: "MI",
    sidearmUrl: "https://cmuchippewas.com",
    sidearmScoresApi: "https://cmuchippewas.com/services/scores_live_sports.aspx",
  },
  {
    id: "easternmichigan",
    name: "Eastern Michigan",
    shortName: "EMU",
    mascot: "Eagles",
    primaryColor: "#046A38", // EMU Green (2026 official)
    secondaryColor: "#97D700", // EMU Neon (2026 official)
    logoUrl: emuLogo,
    city: "Ypsilanti",
    state: "MI",
    sidearmUrl: "https://emueagles.com",
    sidearmScoresApi: "https://emueagles.com/services/scores_live_sports.aspx",
  },
  {
    id: "kentstate",
    name: "Kent State",
    shortName: "Kent St",
    mascot: "Golden Flashes",
    primaryColor: "#003976", // Kent State Blue (official)
    secondaryColor: "#EFAB00", // Kent State Gold (official)
    logoUrl: kentStateLogo,
    city: "Kent",
    state: "OH",
    sidearmUrl: "https://kentstatesports.com",
    sidearmScoresApi: "https://kentstatesports.com/services/scores_live_sports.aspx",
  },
  {
    id: "massachusetts",
    name: "Massachusetts",
    shortName: "UMass",
    mascot: "Minutemen",
    primaryColor: "#840028", // UMass Maroon (current official)
    secondaryColor: "#FFFFFF", // White
    logoUrl: massachusettsLogo,
    city: "Amherst",
    state: "MA",
    sidearmUrl: "https://umassathletics.com",
    sidearmScoresApi: "https://umassathletics.com/services/scores_live_sports.aspx",
  },
  {
    id: "miamioh",
    name: "Miami",
    shortName: "Miami",
    mascot: "RedHawks",
    primaryColor: "#C41230", // Miami Red (official)
    secondaryColor: "#FFFFFF", // White
    logoUrl: miamiLogo,
    city: "Oxford",
    state: "OH",
    sidearmUrl: "https://miamiredhawks.com",
    sidearmScoresApi: "https://miamiredhawks.com/services/scores_live_sports.aspx",
  },
  {
    id: "ohio",
    name: "Ohio",
    shortName: "Ohio",
    mascot: "Bobcats",
    primaryColor: "#00694E", // Cutler Green (official)
    secondaryColor: "#FFFFFF", // Cupola White (official)
    logoUrl: ohioLogo,
    city: "Athens",
    state: "OH",
    sidearmUrl: "https://ohiobobcats.com",
    sidearmScoresApi: "https://ohiobobcats.com/services/scores_live_sports.aspx",
  },
  {
    id: "toledo",
    name: "Toledo",
    shortName: "UT",
    mascot: "Rockets",
    primaryColor: "#003E7E",
    secondaryColor: "#FFD200",
    logoUrl: toledoLogo,
    city: "Toledo",
    state: "OH",
    sidearmUrl: "https://utrockets.com",
    sidearmScoresApi: "https://utrockets.com/services/scores_live_sports.aspx",
  },
  {
    id: "westernmichigan",
    name: "Western Michigan",
    shortName: "WMU",
    mascot: "Broncos",
    primaryColor: "#532E1F", // WMU Brown 4625 C (current official)
    secondaryColor: "#F1C500", // WMU Gold 7406 C (current official, not Vegas gold)
    logoUrl: wmuLogo,
    city: "Kalamazoo",
    state: "MI",
    sidearmUrl: "https://wmubroncos.com",
    sidearmScoresApi: "https://wmubroncos.com/services/scores_live_sports.aspx",
  },
  // Football-only affiliate member
  {
    id: "sacramentostate",
    name: "Sacramento State",
    shortName: "Sac State",
    mascot: "Hornets",
    primaryColor: "#043927",
    secondaryColor: "#C4B581",
    logoUrl: "/school-logos/sacramentostate.webp",
    city: "Sacramento",
    state: "CA",
    sidearmUrl: "https://hornetsports.com",
    sidearmScoresApi: "https://hornetsports.com/services/scores_live_sports.aspx",
    affiliate: true,
  },
  // Affiliate schools - Women's Rowing (joined with the first MAC season in 2025-26)
  {
    id: "delaware",
    name: "Delaware",
    shortName: "Delaware",
    mascot: "Blue Hens",
    primaryColor: "#00539F",
    secondaryColor: "#FFD200",
    logoUrl: "/school-logos/affiliate/delaware.webp",
    city: "Newark",
    state: "DE",
    affiliate: true
  },
  {
    id: "highpoint",
    name: "High Point",
    shortName: "High Point",
    mascot: "Panthers",
    primaryColor: "#330072",
    secondaryColor: "#818183",
    logoUrl: "/school-logos/affiliate/highpoint.png",
    city: "High Point",
    state: "NC",
    affiliate: true
  },
  // Affiliate schools - Women's Lacrosse
  {
    id: "detroitmercy",
    name: "Detroit Mercy",
    shortName: "Detroit",
    mascot: "Titans",
    primaryColor: "#A70A43",
    secondaryColor: "#002C77",
    logoUrl: detroitMercyLogo,
    city: "Detroit",
    state: "MI",
    affiliate: true
  },
  {
    id: "robertmorris",
    name: "Robert Morris",
    shortName: "RMU",
    mascot: "Colonials",
    primaryColor: "#14234B",
    secondaryColor: "#E51937",
    logoUrl: robertMorrisLogo,
    city: "Moon Township",
    state: "PA",
    affiliate: true
  },
  {
    id: "youngstownstate",
    name: "Youngstown State",
    shortName: "YSU",
    mascot: "Penguins",
    primaryColor: "#C8333B",
    secondaryColor: "#000000",
    logoUrl: youngstownStateLogo,
    city: "Youngstown",
    state: "OH",
    affiliate: true
  },
  // Affiliate schools - Wrestling
  {
    id: "bloomsburg",
    name: "Bloomsburg",
    shortName: "Bloomsburg",
    mascot: "Huskies",
    primaryColor: "#6F263D",
    secondaryColor: "#F3D03E",
    logoUrl: bloomsburgLogo,
    city: "Bloomsburg",
    state: "PA",
    affiliate: true
  },
  {
    id: "clarion",
    name: "Clarion",
    shortName: "Clarion",
    mascot: "Golden Eagles",
    primaryColor: "#182957",
    secondaryColor: "#A78231",
    logoUrl: clarionLogo,
    city: "Clarion",
    state: "PA",
    affiliate: true
  },
  {
    id: "edinboro",
    name: "Edinboro",
    shortName: "Edinboro",
    mascot: "Fighting Scots",
    primaryColor: "#BB131A",
    secondaryColor: "#939598",
    logoUrl: edinboroLogo,
    city: "Edinboro",
    state: "PA",
    affiliate: true
  },
  {
    id: "georgemason",
    name: "George Mason",
    shortName: "GMU",
    mascot: "Patriots",
    primaryColor: "#005239",
    secondaryColor: "#FFC733",
    logoUrl: georgeMasonLogo,
    city: "Fairfax",
    state: "VA",
    affiliate: true
  },
  {
    id: "lockhaven",
    name: "Lock Haven",
    shortName: "Lock Haven",
    mascot: "Bald Eagles",
    primaryColor: "#8A1538",
    secondaryColor: "#FFFFFF",
    logoUrl: lockHavenLogo,
    city: "Lock Haven",
    state: "PA",
    affiliate: true
  },
  {
    id: "rider",
    name: "Rider",
    shortName: "Rider",
    mascot: "Broncs",
    primaryColor: "#98002E",
    secondaryColor: "#6B6B6B",
    logoUrl: riderLogo,
    city: "Lawrenceville",
    state: "NJ",
    affiliate: true
  },
  {
    id: "siuedwardsville",
    name: "SIU Edwardsville",
    shortName: "SIUE",
    mascot: "Cougars",
    primaryColor: "#E5182D",
    secondaryColor: "#FFFFFF",
    logoUrl: siuEdwardsvilleLogo,
    city: "Edwardsville",
    state: "IL",
    affiliate: true
  },
  // Affiliate schools - Field Hockey (MAC affiliate members)
  {
    id: "jmu",
    name: "James Madison",
    shortName: "JMU",
    mascot: "Dukes",
    primaryColor: "#450084", // Purple
    secondaryColor: "#CBB677", // Gold
    logoUrl: jmuLogo,
    city: "Harrisonburg",
    state: "VA",
    affiliate: true
  },
  {
    id: "appstate",
    name: "Appalachian State",
    shortName: "App State",
    mascot: "Mountaineers",
    primaryColor: "#010101", // Black (official)
    secondaryColor: "#FFCC00", // App State Gold (official)
    logoUrl: appStateLogo,
    city: "Boone",
    state: "NC",
    affiliate: true
  },
  {
    id: "longwood",
    name: "Longwood",
    shortName: "Longwood",
    mascot: "Lancers",
    primaryColor: "#041E42", // Longwood Blue (2024 official)
    secondaryColor: "#9EA2A2", // Longwood Gray (2024 official)
    logoUrl: longwoodLogo,
    city: "Farmville",
    state: "VA",
    affiliate: true
  },
  {
    id: "bellarmine",
    name: "Bellarmine",
    shortName: "Bellarmine",
    mascot: "Knights",
    primaryColor: "#752936", // Scarlet (current official)
    secondaryColor: "#B3B3B3", // Silver
    logoUrl: bellarmineLogo,
    city: "Louisville",
    state: "KY",
    affiliate: true
  },
  // Affiliate schools - Men's Tennis (joined for 2026-27)
  {
    id: "uic",
    name: "UIC",
    shortName: "UIC",
    mascot: "Flames",
    primaryColor: "#D50032",
    secondaryColor: "#001E62",
    logoUrl: uicLogo,
    city: "Chicago",
    state: "IL",
    affiliate: true
  },
  {
    id: "drake",
    name: "Drake",
    shortName: "Drake",
    mascot: "Bulldogs",
    primaryColor: "#003B73",
    secondaryColor: "#00A3E0",
    logoUrl: "/school-logos/affiliate/drake.webp",
    city: "Des Moines",
    state: "IA",
    affiliate: true
  },
  {
    id: "omaha",
    name: "Omaha",
    shortName: "Omaha",
    mascot: "Mavericks",
    primaryColor: "#0A0A0A",
    secondaryColor: "#D71920",
    logoUrl: "/school-logos/affiliate/omaha.webp",
    city: "Omaha",
    state: "NE",
    affiliate: true
  },
  {
    id: "temple",
    name: "Temple",
    shortName: "Temple",
    mascot: "Owls",
    primaryColor: "#A41E35",
    secondaryColor: "#FFFFFF",
    logoUrl: "/school-logos/affiliate/temple.png",
    city: "Philadelphia",
    state: "PA",
    affiliate: true
  }
];
