import { defineConfig } from "vite";
import { rm } from "node:fs/promises";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

const APP_BUILD_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export default defineConfig({
  publicDir: "public",
  build: {
    copyPublicDir: true,
  },
  define: {
    __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID),
  },
  plugins: [
    vinext(),
    {
      name: "remove-local-dev-vars-from-build",
      apply: "build",
      async closeBundle() {
        await rm("dist/server/.dev.vars", { force: true });
      },
    },
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
