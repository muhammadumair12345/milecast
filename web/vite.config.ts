import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "picker", test: /node_modules\/@mui\/x-/, priority: 10 },
            { name: "material", test: /node_modules\/(@mui|@emotion)\// },
            {
              name: "react",
              test: /node_modules\/(react|react-dom|scheduler)\//,
            },
            { name: "data", test: /node_modules\/(zod|luxon)\// },
          ],
        },
      },
    },
  },
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:8127", changeOrigin: true } },
  },
});
