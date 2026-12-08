import { defineConfig } from "vite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  publicDir: "public",
  server: {
    host: "0.0.0.0",
    cors: {
      origin: "*"
    }
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, "index.html"),
        background: resolve(root, "background.html")
      }
    }
  }
});
