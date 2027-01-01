export const DATABASE_RECOVERY_NOTICE: string;
export function classifyDatabaseOpenFailure(error: unknown): {
  kind: "corruption" | "permission" | "filesystem" | "connectivity" | "unknown";
  code: string | null;
  errcode: number | null;
  codeName: string;
  temporary: boolean;
  requiresAdminAuthorization: boolean;
  automaticRecovery: false;
  originalFilesPreserved: true;
};
