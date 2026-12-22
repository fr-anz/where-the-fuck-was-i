import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const payload = v.object({
	title: v.string(),
	nextMove: v.string(),
	locations: v.array(v.object({ path: v.string(), line: v.number() })),
	reviewedExcerpt: v.optional(v.string()),
	demoRevision: v.string(),
});
export const cloud = v.object({
	status: v.union(
		v.literal("idle"),
		v.literal("launching"),
		v.literal("running_test"),
		v.literal("ready"),
		v.literal("failed"),
		v.literal("stopped"),
	),
	sandboxId: v.optional(v.string()),
	sourceFile: v.optional(v.string()),
	sourceLine: v.optional(v.number()),
	sourceCode: v.optional(v.string()),
	testOutput: v.optional(v.string()),
	testPassed: v.optional(v.boolean()),
	error: v.optional(v.string()),
	updatedAt: v.number(),
});
export default defineSchema({
	handoffs: defineTable({
		payload,
		expiresAt: v.number(),
		revoked: v.boolean(),
		ownerTokenHash: v.string(),
		claimTokenHash: v.optional(v.string()),
		claimedAt: v.optional(v.number()),
		cloud: v.optional(cloud),
		link: v.string(),
	}).index("by_link", ["link"]),
});
