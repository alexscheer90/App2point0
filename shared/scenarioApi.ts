import type { ScenarioGame } from "./scenarioEngine";
import type { ScenarioRules } from "./scenarioRules";

export type ScenarioDataResponse = {
  success: true;
  sportId: string;
  seasonLabel: string;
  games: ScenarioGame[];
  /** Records from the final games compared with the MAC standings page. */
  verifiedAgainstStandings: boolean;
  verificationMismatches: string[];
  dataIssues: string[];
  updatedAt: string;
  rules: ScenarioRules;
};
