import { defineTestApp } from "convex-test";
import * as handoffs from "../../convex/handoffs";
import * as providers from "../../convex/providers";
import schema from "../../convex/schema";

export const app = defineTestApp({ schema }).defineModules({
	handoffs,
	providers,
});
export const { api, internal } = app;
export const payload = {
	title: "Checkout",
	nextMove: "Round once",
	locations: [{ path: "src/cart.ts", line: 12 }],
	demoRevision: "a".repeat(40),
};
