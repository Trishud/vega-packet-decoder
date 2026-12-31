import { defineConfig } from "astro/config";
import react from "@astrojs/react";

export default defineConfig({
  site: "https://decoder.trishud.com",
  output: "static",
  integrations: [react()],
  vite: {
    build: {
      target: "es2022",
    },
  },
});
