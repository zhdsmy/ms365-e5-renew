import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { createMockController } from "./mock/server.ts";

function preserveGitkeepPlugin(): Plugin {
  let outDirAbs = "";
  return {
    name: "preserve-dist-gitkeep",
    // buildStart also runs under `vite` dev; only clean dist for real builds.
    apply: "build",
    configResolved(config) {
      outDirAbs = path.resolve(config.root, config.build.outDir);
    },
    buildStart() {
      if (!outDirAbs || !existsSync(outDirAbs)) return;
      for (const entry of readdirSync(outDirAbs)) {
        if (entry === ".gitkeep") continue;
        rmSync(path.join(outDirAbs, entry), { recursive: true, force: true });
      }
    },
  };
}

function mockApiPlugin(): Plugin {
  return {
    name: "ms365-mock-api",
    apply: "serve",
    configureServer(server) {
      const controller = createMockController();
      server.middlewares.use(controller.middleware);
      server.httpServer?.once("close", () => {
        controller.dispose();
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), preserveGitkeepPlugin(), mockApiPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    sourcemap: false,
    chunkSizeWarningLimit: 800,
  },
});
