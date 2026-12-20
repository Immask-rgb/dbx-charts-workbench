// Cross-shell Vite build entry used by `dbx-plugin dev` / `dbx-plugin package`.
// Running Vite through Node directly avoids cmd.exe's "UNC paths are not supported"
// failure when the CLI starts the build command inside a Windows verbatim path.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, "..");
const watch = process.argv.includes("--watch");

await build({
  root: webDir,
  configFile: path.join(webDir, "vite.config.ts"),
  build: watch ? { watch: {} } : {},
});
