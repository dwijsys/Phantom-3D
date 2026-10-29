import { defineConfig } from "vite";
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/matchmake": { target: "http://127.0.0.1:2567" },
      "/rooms": { target: "http://127.0.0.1:2567" },
      "/health": { target: "http://127.0.0.1:2567" },
    },
  },
  build: { target: "es2022", chunkSizeWarningLimit: 1800 },
});
