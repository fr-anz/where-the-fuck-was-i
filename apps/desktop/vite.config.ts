import { defineConfig } from "vite";
export default defineConfig({
	base: "./",
	envDir: "../..",
	server: { fs: { allow: ["../.."] } },
});
