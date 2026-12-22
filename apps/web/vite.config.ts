import { defineConfig } from "vite";
export default defineConfig({
	envDir: "../..",
	server: { fs: { allow: ["../.."] } },
});
