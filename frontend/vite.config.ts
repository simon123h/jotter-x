import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { transform } from "esbuild";

function minifyVendor(): Plugin {
  return {
    name: "minify-vendor",
    async renderChunk(code, chunk) {
      if (chunk.name !== "vendor") return null;
      const res = await transform(code, { minify: true });
      return { code: res.code, map: null };
    },
  };
}

export default defineConfig({
  plugins: [vue(), minifyVendor()],
  build: {
    minify: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("node_modules/vue/") ||
            id.includes("node_modules/pinia/") ||
            id.includes("node_modules/vue-router/") ||
            id.includes("node_modules/@vueuse/core/") ||
            id.includes("node_modules/lucide-vue-next/")
          ) {
            return "vendor";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8080",
    },
  },
});
