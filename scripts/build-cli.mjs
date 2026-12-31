import fs from "node:fs";
import path from "node:path";
import { build } from "vite";

const outDir = path.resolve("dist-cli");
await build({
  configFile: false,
  logLevel: "warn",
  build: {
    ssr: path.resolve("src/cli/vega-decode.ts"),
    outDir,
    emptyOutDir: true,
    target: "node22",
    rollupOptions: {
      output: {
        entryFileNames: "vega-decode.mjs",
        format: "esm",
      },
    },
  },
});

const binPath = path.join(outDir, "vega-decode.mjs");
const code = fs.readFileSync(binPath, "utf8");
fs.writeFileSync(binPath, code.startsWith("#!") ? code : `#!/usr/bin/env node\n${code}`);
fs.chmodSync(binPath, 0o755);
console.log(`Built CLI: ${binPath} (${(fs.statSync(binPath).size / 1024).toFixed(1)} KB)`);
