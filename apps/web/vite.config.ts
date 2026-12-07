import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @gstock/shared est en CommonJS (partagé avec Node et Metro) : Vite doit le convertir.
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ["@gstock/shared"] },
  build: { commonjsOptions: { include: [/packages\/shared/, /node_modules/] } },
  server: { port: 5173 },
});
