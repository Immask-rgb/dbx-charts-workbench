import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [
    svelte(),
    {
      name: "dbx-build-signal",
      closeBundle() {
        console.log("DBX_UI_BUILD_SUCCESS");
      },
    },
  ],
  build: {
    outDir: "../ui",
    emptyOutDir: true,
    target: "es2022",
    // Inline the Font Awesome woff2 subsets as data: URLs. The DBX sandbox CSP only
    // allows font-src data: blob:, so external webfont files would be blocked.
    assetsInlineLimit: 1024 * 1024,
  },
});
