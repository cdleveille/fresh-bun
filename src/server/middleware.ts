import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { zValidator } from "@hono/zod-validator";
import { Hono, type ValidationTargets } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { z } from "zod";

import { staticAssets } from "@/scripts/assets.gen";
import { Config } from "@/server/config";
import { AppInfo } from "@/shared/constants";
import type { TAppEnv } from "@/shared/types";

const getInlineScriptHashes = () => {
  const indexHtmlPath = staticAssets["/index.html"];
  if (!indexHtmlPath) return [];
  const html = readFileSync(indexHtmlPath, "utf8");
  const hashes: string[] = [];
  for (const [, script] of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    hashes.push(
      `'sha256-${createHash("sha256")
        .update(script ?? "")
        .digest("base64")}'`,
    );
  }
  return hashes;
};

const secureHeadersMiddleware = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", ...(Config.IS_PROD ? getInlineScriptHashes() : [])],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'"],
    connectSrc: ["'self'"],
    workerSrc: ["'self'"],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'self'"],
  },
});

const getSecureHeaders = async () => {
  const res = await new Hono().get("*", secureHeadersMiddleware, c => c.body(null)).request("/");
  return Object.fromEntries(res.headers);
};

export const serveStatic = async (app: Hono<TAppEnv>) => {
  const secureHeaders = await getSecureHeaders();
  const routes: Record<string, { GET: Response; HEAD: Response }> = {};
  let index: { body: Uint8Array<ArrayBuffer>; init: ResponseInit } | undefined;

  for (const [path, filePath] of Object.entries(staticAssets)) {
    const file = Bun.file(filePath);
    const body = await file.bytes();
    const init = { headers: { ...secureHeaders, "Content-Type": file.type } };
    const res = new Response(body, init);
    routes[path] = { GET: res, HEAD: res };
    if (path === "/index.html") index = { body, init };
  }

  if (index) {
    const { body, init } = index;
    const indexRoute = routes["/index.html"];
    if (indexRoute) routes["/"] = indexRoute;
    app.get("/*", () => new Response(body, init));
  }

  return routes;
};

export const corsMiddleware = cors({ origin: AppInfo.url });

export const validate = <T extends keyof ValidationTargets, K extends z.ZodType>(
  target: T,
  schema: K,
) =>
  zValidator(target, schema, (result: { success: boolean }) => {
    if (!result.success) throw new HTTPException(400);
  });
