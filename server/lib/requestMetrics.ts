/**
 * Lightweight API request metrics since server start.
 *
 * Counts and timings stay in memory (no request bodies, IP addresses or query
 * values), so the beta metrics endpoint can show which routes are slow or
 * failing without adding another database write to every request.
 */

export interface ApiRouteMetric {
  method: string;
  route: string;
  count: number;
  errors: number;
  clientErrors: number;
  avgMs: number;
  maxMs: number;
}

interface RouteAccumulator {
  method: string;
  route: string;
  count: number;
  errors: number;
  clientErrors: number;
  totalMs: number;
  maxMs: number;
}

const startedAt = new Date().toISOString();
const routes = new Map<string, RouteAccumulator>();
let totalRequests = 0;
let totalServerErrors = 0;
let totalClientErrors = 0;

function isDynamic(segment: string): boolean {
  return (
    /^\d+$/.test(segment) ||
    /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(segment) ||
    segment.length > 28
  );
}

/** Normalize ids in an API path so metrics stay one row per route shape. */
export function normalizeMetricPath(pathname: string): string {
  const clean = String(pathname ?? "/").split("?")[0].split("#")[0] || "/";
  const parts = clean.split("/").filter(Boolean);
  if (parts[0] !== "api") return "/api/other";
  const kept = ["api"];
  for (const part of parts.slice(1)) {
    if (kept.length >= 5) break;
    if (isDynamic(part)) kept.push(":id");
    else kept.push(part);
  }
  // Known dynamic slots that are names, not numbers (school ids, provider ids).
  if (kept[1] === "schools" && kept[2] && kept[2] !== ":id") kept[2] = ":school";
  if (kept[1] === "games" && kept[2] && kept[2] !== ":id") kept[2] = ":game";
  if (kept[1] === "live" && kept[2] === "score" && kept[3] && kept[3] !== ":id") kept[3] = ":game";
  if (kept[1] === "ncaa" && kept[2] === "game" && kept[3] && kept[3] !== ":id") kept[3] = ":game";
  if (kept[1] === "import" && kept[2] === "standings" && kept[3] && kept[3] !== ":id") {
    kept[3] = ":sport";
  }
  return `/${kept.join("/")}`;
}

export function recordRequestMetric(
  method: string,
  pathname: string,
  statusCode: number,
  durationMs: number,
): void {
  const route = normalizeMetricPath(pathname);
  const verb = String(method || "GET").toUpperCase();
  const key = `${verb} ${route}`;
  const safeDuration = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const entry =
    routes.get(key) ??
    {
      method: verb,
      route,
      count: 0,
      errors: 0,
      clientErrors: 0,
      totalMs: 0,
      maxMs: 0,
    };
  entry.count += 1;
  entry.totalMs += safeDuration;
  entry.maxMs = Math.max(entry.maxMs, safeDuration);
  if (statusCode >= 500) {
    entry.errors += 1;
    totalServerErrors += 1;
  } else if (statusCode >= 400) {
    entry.clientErrors += 1;
    totalClientErrors += 1;
  }
  totalRequests += 1;
  routes.set(key, entry);
}

export function getRequestMetrics(limit = 30) {
  const capped = Math.max(1, Math.min(limit, 100));
  const routeList: ApiRouteMetric[] = Array.from(routes.values())
    .map((entry) => ({
      method: entry.method,
      route: entry.route,
      count: entry.count,
      errors: entry.errors,
      clientErrors: entry.clientErrors,
      avgMs: entry.count > 0 ? Math.round((entry.totalMs / entry.count) * 10) / 10 : 0,
      maxMs: Math.round(entry.maxMs * 10) / 10,
    }))
    .sort((a, b) => b.count - a.count || b.errors - a.errors || a.route.localeCompare(b.route))
    .slice(0, capped);
  return {
    since: startedAt,
    totalRequests,
    totalServerErrors,
    totalClientErrors,
    routes: routeList,
  };
}

export function resetRequestMetricsForTests(): void {
  routes.clear();
  totalRequests = 0;
  totalServerErrors = 0;
  totalClientErrors = 0;
}
