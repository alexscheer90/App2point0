import { Router } from "express";
import http from "node:http";
import https from "node:https";
import { isProxyableAudioUrl } from "../services/gameMediaService";

const router = Router();

const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
const MAX_REDIRECTS = 4;

/**
 * Relay an audio stream the browser cannot fetch directly (HTTP stream on an
 * HTTPS app, or a host that blocks media requests). Only exact allowlisted
 * hosts from gameMediaService are accepted, so this never acts as an open relay.
 */
router.get("/proxy", (req, res) => {
  const raw = typeof req.query.url === "string" ? req.query.url : "";
  if (!raw || !isProxyableAudioUrl(raw)) {
    res.status(400).json({ error: "Unsupported audio URL" });
    return;
  }

  let closed = false;
  let upstreamRequest: http.ClientRequest | null = null;

  res.on("close", () => {
    closed = true;
    upstreamRequest?.destroy();
  });

  const stream = (target: string, redirects: number) => {
    const url = new URL(target);
    const client = url.protocol === "https:" ? https : http;
    const headers: Record<string, string> = {
      "User-Agent": BROWSER_UA,
      Accept: "audio/*,*/*;q=0.8",
      "Icy-MetaData": "0",
    };
    if (typeof req.headers.range === "string") headers.Range = req.headers.range;

    upstreamRequest = client.request(url, { method: "GET", headers }, (upstream) => {
      if (closed) {
        upstream.resume();
        return;
      }

      const status = upstream.statusCode ?? 0;
      const location = upstream.headers.location;

      if ([301, 302, 303, 307, 308].includes(status) && location && redirects < MAX_REDIRECTS) {
        upstream.resume();
        let next: string;
        try {
          next = new URL(location, url).toString();
        } catch {
          if (!res.headersSent) res.status(502).json({ error: "Audio stream redirect is invalid" });
          return;
        }
        if (!isProxyableAudioUrl(next)) {
          if (!res.headersSent) res.status(502).json({ error: "Audio stream redirect blocked" });
          return;
        }
        stream(next, redirects + 1);
        return;
      }

      if (status !== 200 && status !== 206) {
        upstream.resume();
        if (!res.headersSent) res.status(502).json({ error: "Audio stream unavailable" });
        return;
      }

      res.status(status === 206 ? 206 : 200);
      res.setHeader("Content-Type", String(upstream.headers["content-type"] || "audio/mpeg"));
      res.setHeader("Cache-Control", "no-cache, no-store");
      res.setHeader("Access-Control-Allow-Origin", "*");
      if (upstream.headers["icy-br"]) res.setHeader("icy-br", String(upstream.headers["icy-br"]));
      if (upstream.headers["icy-name"]) res.setHeader("icy-name", String(upstream.headers["icy-name"]));

      upstream.on("error", () => {
        if (!res.writableEnded) res.end();
      });
      upstream.pipe(res);
    });

    upstreamRequest.on("error", () => {
      if (!res.headersSent) {
        res.status(502).json({ error: "Audio stream unavailable" });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
    upstreamRequest.setTimeout(15_000, () => upstreamRequest?.destroy());
    upstreamRequest.end();
  };

  stream(raw, 0);
});

export default router;
