// Vite turns the Vue files into plain HTML, CSS and JavaScript in web/dist. Express then hands those out.
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  // Only used by "npm run dev": the website is on port 5173, so pass its API requests to Express on port 3000
  server: {
    proxy: {
      "^/(signup|login|logout|me|deals)(/|\\?|$)": {
        target: "http://127.0.0.1:3000",
        bypass: (req) => (req.method === "GET" && req.url?.startsWith("/login") ? "/index.html" : undefined), // /login is also a page
      },
    },
  },
});
