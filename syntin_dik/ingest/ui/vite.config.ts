import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@api": resolve(__dirname, "src/api"),
      "@components": resolve(__dirname, "src/components"),
      "@graph": resolve(__dirname, "src/graph"),
      "@hooks": resolve(__dirname, "src/hooks"),
      "@state": resolve(__dirname, "src/state"),
      "@types": resolve(__dirname, "src/types"),
      "@utils": resolve(__dirname, "src/utils")
    }
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/ingest": "http://127.0.0.1:9000",
      "/graph": "http://127.0.0.1:9000",
      "/report": "http://127.0.0.1:9000",
      "/audit": "http://127.0.0.1:9000",
      "/demo": "http://127.0.0.1:9000"
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});
