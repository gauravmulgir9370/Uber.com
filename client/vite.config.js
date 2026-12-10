import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// In development the browser talks to Vite (port 5173), and Vite forwards /api and /uploads to the Express server.
// That means no CORS problems and the same relative URLs work in production when Express serves the built files.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_PROXY_TARGET || "http://localhost:5000";
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { "/api": target, "/uploads": target } },
  };
});
