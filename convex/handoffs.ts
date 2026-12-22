import { handoff } from "@spot/shared";
import {
	mutationGeneric as mutation,
	queryGeneric as query,
	type GenericQueryCtx,
	type DataModelFromSchemaDefinition,
} from "convex/server";
import { v } from "convex/values";
import type schema from "./schema";
import { payload } from "./schema";

type Context = GenericQueryCtx<DataModelFromSchemaDefinition<typeof schema>>;
async function current(ctx: Context, link: string) {
	const row = await ctx.db
		.query("handoffs")
		.withIndex("by_link", (q) => q.eq("link", link))
		.unique();
	return row && !row.revoked && row.expiresAt > Date.now() ? row : null;
}
async function identity(ctx: Context) {
	const user = await ctx.auth.getUserIdentity();
	if (!user) throw new Error("Sign in required");
	return user.tokenIdentifier;
}
function approved(value: unknown) {
	const parsed = handoff.parse(value);
	if (parsed.demoRevision !== process.env.DEMO_REVISION)
		throw new Error("Unrecognized demo revision");
	return parsed;
}
export const publish = mutation({
	args: { payload },
	handler: async (ctx, args) => {
		const owner = await identity(ctx);
		const link = crypto.randomUUID();
		await ctx.db.insert("handoffs", {
			payload: approved(args.payload),
			link,
			owner,
			expiresAt: Date.now() + 3600000,
			revoked: false,
		});
		return link;
	},
});
export const read = query({
	args: { link: v.string() },
	handler: async (ctx, { link }) => {
		const row = await current(ctx, link);
		return row
			? {
					payload: row.payload,
					expiresAt: row.expiresAt,
					claimed: !!row.claimant,
				}
			: null;
	},
});
export const change = mutation({
	args: {
		link: v.string(),
		operation: v.union(
			v.literal("claim"),
			v.literal("return"),
			v.literal("revoke"),
			v.literal("update"),
		),
		payload: v.optional(payload),
	},
	handler: async (ctx, args) => {
		const user = await identity(ctx);
		const row = await current(ctx, args.link);
		if (!row) throw new Error("Unavailable");
		if (args.operation === "claim" && !row.claimant)
			return ctx.db.patch(row._id, { claimant: user });
		if (args.operation === "return" && row.claimant === user)
			return ctx.db.patch(row._id, { claimant: undefined });
		if (args.operation === "revoke" && row.owner === user)
			return ctx.db.patch(row._id, { revoked: true });
		if (args.operation === "update" && row.owner === user)
			return ctx.db.patch(row._id, { payload: approved(args.payload) });
		throw new Error("Operation denied");
	},
});
