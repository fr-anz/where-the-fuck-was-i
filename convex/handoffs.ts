import { handoff } from "@where-the-fuck-was-i/shared";
import {
	type DataModelFromSchemaDefinition,
	type GenericQueryCtx,
	internalMutationGeneric as internalMutation,
	internalQueryGeneric as internalQuery,
	makeFunctionReference,
	mutationGeneric as mutation,
	queryGeneric as query,
} from "convex/server";
import { v } from "convex/values";
import type schema from "./schema";
import { cloud, payload } from "./schema";

type Context = GenericQueryCtx<DataModelFromSchemaDefinition<typeof schema>>;
const byLink = { link: v.string() };
const owner = { ...byLink, ownerToken: v.string() };
export const access = { ...byLink, claimToken: v.optional(v.string()) };
async function find(ctx: Context, link: string) {
	return ctx.db
		.query("handoffs")
		.withIndex("by_link", (q) => q.eq("link", link))
		.unique();
}
async function current(ctx: Context, link: string) {
	const row = await find(ctx, link);
	return row && !row.revoked && row.expiresAt > Date.now() ? row : null;
}
async function checkActive(ctx: Context, link: string) {
	const row = await current(ctx, link);
	if (!row) throw new Error("Handoff revoked");
	return row;
}
export async function hashToken(token: string) {
	const bytes = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(token),
	);
	return Array.from(new Uint8Array(bytes), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
}
async function authorize(hash: string | undefined, token?: string) {
	if (!token || hash !== (await hashToken(token)))
		throw new Error("Operation denied");
}
function approved(value: unknown) {
	const parsed = handoff.parse(value);
	if (parsed.demoRevision !== process.env.DEMO_REVISION)
		throw new Error("Unrecognized demo revision");
	return parsed;
}
const lifetime = 3600000;
export const publish = mutation({
	args: { payload },
	handler: async (ctx, args) => {
		const link = crypto.randomUUID(),
			ownerToken = crypto.randomUUID(),
			expiresAt = Date.now() + lifetime;
		await ctx.db.insert("handoffs", {
			payload: approved(args.payload),
			link,
			ownerTokenHash: await hashToken(ownerToken),
			expiresAt,
			revoked: false,
		});
		await ctx.scheduler.runAfter(
			lifetime,
			makeFunctionReference<"action">("providers:cleanupExpired"),
			{ link },
		);
		return { link, ownerToken, expiresAt };
	},
});
export const read = query({
	args: byLink,
	handler: async (ctx, { link }) => {
		const row = await current(ctx, link);
		if (!row) return null;
		const visible = row.cloud ? { ...row.cloud } : undefined;
		if (visible) delete visible.sandboxId;
		return {
			payload: row.payload,
			expiresAt: row.expiresAt,
			claimed: !!row.claimTokenHash,
			...(visible ? { cloud: visible } : {}),
		};
	},
});
export const claim = mutation({
	args: byLink,
	handler: async (ctx, { link }) => {
		const row = await checkActive(ctx, link);
		if (row.claimTokenHash) throw new Error("Already claimed");
		const claimToken = crypto.randomUUID();
		await ctx.db.patch(row._id, {
			claimTokenHash: await hashToken(claimToken),
			claimedAt: Date.now(),
		});
		return { claimToken };
	},
});
const returned = { claimTokenHash: undefined, claimedAt: undefined };
export const returnSlot = mutation({
	args: { ...byLink, claimToken: v.string() },
	handler: async (ctx, { link, claimToken }) => {
		const row = await checkActive(ctx, link);
		await authorize(row.claimTokenHash, claimToken);
		await ctx.db.patch(row._id, returned);
	},
});
export const update = mutation({
	args: { ...owner, payload },
	handler: async (ctx, args) => {
		const row = await checkActive(ctx, args.link);
		await authorize(row.ownerTokenHash, args.ownerToken);
		await ctx.db.patch(row._id, { payload: approved(args.payload) });
	},
});
export const revoke = mutation({
	args: owner,
	handler: async (ctx, { link, ownerToken }) => {
		const row = await checkActive(ctx, link);
		await authorize(row.ownerTokenHash, ownerToken);
		const sandboxId = row.cloud?.sandboxId;
		await ctx.db.patch(row._id, {
			...returned,
			revoked: true,
			cloud: row.cloud
				? { status: "stopped", updatedAt: Date.now() }
				: undefined,
		});
		if (sandboxId)
			await ctx.scheduler.runAfter(
				0,
				makeFunctionReference<"action">("providers:cleanupSandbox"),
				{ sandboxId },
			);
	},
});
export const expireIfNeeded = internalMutation({
	args: byLink,
	handler: async (ctx, { link }) => {
		const row = await find(ctx, link);
		if (!row || row.revoked || row.expiresAt > Date.now()) return null;
		await ctx.db.patch(row._id, {
			...returned,
			revoked: true,
			cloud: { status: "stopped", updatedAt: Date.now() },
		});
		return row.cloud?.sandboxId ?? null;
	},
});
async function forAction(
	ctx: Context,
	args: { link: string; claimToken?: string },
) {
	const row = await checkActive(ctx, args.link);
	approved(row.payload);
	if (row.claimTokenHash) await authorize(row.claimTokenHash, args.claimToken);
	return row;
}
export const getForAction = internalQuery({ args: access, handler: forAction });
// Acquire the slot atomically so two tabs cannot start duplicate paid launches.
export const begin = internalMutation({
	args: { ...access, rerun: v.boolean() },
	handler: async (ctx, args) => {
		const row = await forAction(ctx, args);
		const previous = row.cloud;
		if (args.rerun) {
			if (previous?.status !== "ready" || !previous.sandboxId)
				throw new Error("Sandbox unavailable");
		} else if (
			previous &&
			previous.status !== "failed" &&
			previous.status !== "idle"
		)
			throw new Error("Already launched");
		await ctx.db.patch(row._id, {
			cloud: {
				...(args.rerun ? previous : {}),
				status: args.rerun ? "running_test" : "launching",
				updatedAt: Date.now(),
			},
		});
		return previous?.sandboxId ?? null;
	},
});
export const setCloudState = internalMutation({
	args: { ...access, cloud },
	handler: async (ctx, args) => {
		// Failure releases the busy state even if a new claimant took over mid-flight.
		const row =
			args.cloud.status === "failed"
				? await current(ctx, args.link)
				: await forAction(ctx, args);
		if (row) await ctx.db.patch(row._id, { cloud: args.cloud });
	},
});
