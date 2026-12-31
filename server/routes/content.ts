import { Router, type Response } from "express";
import { readFile, stat } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const router = Router();

/**
 * Content that changes during the year: current champions, the championship
 * tracker and the Hall of Fame. These files live on the server so they can be
 * updated without a new app store build. Every app reads them through this
 * API. The app bundle keeps a copy as a fallback when the server is offline.
 */
const CONTENT_FILES = {
  champions: "currentChampions.json",
  tracker: "championshipTracker.json",
  hallOfFame: "hallOfFame.json",
} as const;

type ContentKey = keyof typeof CONTENT_FILES;

const here = path.dirname(fileURLToPath(import.meta.url));
const contentDirs = Array.from(
  new Set([
    // Development and production runs from the repository root.
    path.resolve(process.cwd(), "server/data/content"),
    // Source files under server/routes.
    path.resolve(here, "../data/content"),
    // The bundled server file under dist/.
    path.resolve(here, "server/data/content"),
  ]),
);

const cache = new Map<ContentKey, { mtimeMs: number; data: unknown }>();

async function readContent(key: ContentKey): Promise<unknown> {
  for (const dir of contentDirs) {
    const file = path.join(dir, CONTENT_FILES[key]);
    try {
      const info = await stat(file);
      const cached = cache.get(key);
      if (cached && cached.mtimeMs === info.mtimeMs) return cached.data;
      const data = JSON.parse(await readFile(file, "utf8"));
      cache.set(key, { mtimeMs: info.mtimeMs, data });
      return data;
    } catch {
      // Try the next location.
    }
  }
  return null;
}

function send(res: Response, data: unknown) {
  if (!data) {
    res.status(404).json({ success: false, error: "Content is not available." });
    return;
  }
  // A short cache keeps the data fresh while the phone app is open.
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json(data);
}

router.get("/champions", async (_req, res) => {
  send(res, await readContent("champions"));
});

router.get("/championship-tracker", async (_req, res) => {
  send(res, await readContent("tracker"));
});

router.get("/hall-of-fame", async (_req, res) => {
  send(res, await readContent("hallOfFame"));
});

export default router;
