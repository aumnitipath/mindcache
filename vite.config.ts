import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
	root: "web",
	base: "/app/",
	plugins: [tailwindcss()],
	build: { outDir: "../dist/app", emptyOutDir: true },
});
