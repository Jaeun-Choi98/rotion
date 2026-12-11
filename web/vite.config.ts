import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 빌드 결과물은 Go 서버의 cmd/server/build 에 배치되어 SpaHandlerRoot 로 서빙된다.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../cmd/server/build",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8080",
    },
  },
});
