import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createMockController } from "../mock/server.ts";

const DIST_DIR = path.resolve(import.meta.dirname, "..", "dist");

const CSP_HEADER =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

/** Serves web/dist and the mock API on a random local port, with the production CSP. */
export async function startAppServer(mockOptions = {}) {
  const controller = createMockController(mockOptions);
  const server = createServer((req, res) => {
    res.setHeader("Content-Security-Policy", CSP_HEADER);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");

    controller.middleware(req, res, () => {
      const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
      const reqPath = parsed.pathname === "/" ? "/index.html" : parsed.pathname;
      const candidate = path.resolve(DIST_DIR, `.${reqPath}`);
      if (!candidate.startsWith(DIST_DIR)) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }
      readFile(candidate)
        .then((buf) => {
          const ext = path.extname(candidate);
          res.statusCode = 200;
          res.setHeader("Content-Type", MIME_TYPES[ext] ?? "application/octet-stream");
          res.end(buf);
        })
        .catch(() => {
          res.statusCode = 404;
          res.end("Not found");
        });
    });
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}/`;
  return {
    baseUrl,
    controller,
    async close() {
      controller.dispose();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
