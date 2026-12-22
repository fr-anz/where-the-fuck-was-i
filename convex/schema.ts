import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const payload = v.object({
	title: v.string(),
	nextMove: v.string(),
	locations: v.array(v.object({ path: v.string(), line: v.number() })),
	reviewedExcerpt: v.optional(v.string()),
	demoRevision: v.string(),
});
export default defineSchema({
	handoffs: defineTable({
		payload,
		expiresAt: v.number(),
		revoked: v.boolean(),
		owner: v.string(),
		claimant: v.optional(v.string()),
		link: v.string(),
	}).index("by_link", ["link"]),
});
