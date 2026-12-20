import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwind()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ["recharts"],
          motion: ["framer-motion"],
          state: ["@reduxjs/toolkit", "react-redux", "axios"],
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": process.env.BACKEND || "http://localhost:4000",
      "/sitemap.xml": process.env.BACKEND || "http://localhost:4000",
    },
  },
});
