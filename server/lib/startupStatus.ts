/**
 * Startup timing for operational diagnostics.
 *
 * These values only live in memory. They help the owner tell host cold-start
 * time apart from database, cache hydration and route setup time after each
 * deploy or restart. No paths, secrets or user data are recorded here.
 */

export interface StartupPhase {
  name: string;
  ms: number;
}

const phases: StartupPhase[] = [];
let readyAt: number | null = null;

/** Record how long one startup step took. */
export function recordStartupPhase(name: string, startedAtMs: number): void {
  phases.push({ name, ms: Math.max(0, Date.now() - startedAtMs) });
}

/** Called once the HTTP listener is accepting requests. */
export function markServerReady(): void {
  if (readyAt === null) readyAt = Date.now();
}

export function resetStartupStatusForTests(): void {
  phases.length = 0;
  readyAt = null;
}

export function getStartupStatus() {
  const processStart = Date.now() - Math.round(process.uptime() * 1000);
  return {
    processStartedAt: new Date(processStart).toISOString(),
    readyAt: readyAt ? new Date(readyAt).toISOString() : null,
    startupToReadyMs: readyAt ? Math.max(0, readyAt - processStart) : null,
    phases: phases.map((phase) => ({ name: phase.name, ms: phase.ms })),
  };
}
