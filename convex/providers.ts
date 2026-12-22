import type { GenericActionCtx, GenericDataModel } from "convex/server";
import {
	actionGeneric as action,
	internalActionGeneric as internalAction,
	makeFunctionReference,
} from "convex/server";
import { v } from "convex/values";
import { transcribeClip } from "./assemblyai";
import * as daytona from "./daytona";
import { access } from "./handoffs";

export const transcribe = action({
	args: { clip: v.bytes() },
	handler: async (_, { clip }) =>
		transcribeClip(clip, process.env.ASSEMBLYAI_API_KEY),
});

type Context = GenericActionCtx<GenericDataModel>;
const begin = makeFunctionReference<"mutation">("handoffs:begin");
const setState = makeFunctionReference<"mutation">("handoffs:setCloudState");
const active = makeFunctionReference<"query">("handoffs:getForAction");
const cleanup = makeFunctionReference<"action">("providers:cleanupSandbox");
async function remove(ctx: Context, sandboxId: string, attempt = 0) {
	try {
		await daytona.stopAndRemoveSandbox(daytona.client(), sandboxId);
	} catch (error) {
		if (attempt >= 5) throw error;
		await ctx.scheduler.runAfter(2000 * 2 ** attempt, cleanup, {
			sandboxId,
			attempt: attempt + 1,
		});
	}
}
async function work(
	ctx: Context,
	args: { link: string; claimToken?: string },
	source?: string,
) {
	if (source !== undefined) daytona.validateSource(source);
	let sandboxId: string | null = await ctx.runMutation(begin, {
		...args,
		rerun: source !== undefined,
	});
	try {
		const config = daytona.config();
		if (!sandboxId) {
			sandboxId = await daytona.createSandbox(config);
			await ctx.runQuery(active, args);
			await ctx.runMutation(setState, {
				...args,
				cloud: { status: "running_test", sandboxId, updatedAt: Date.now() },
			});
		}
		const result =
			source === undefined
				? await daytona.setupAndRunDemo(config, sandboxId)
				: await daytona.updateCartAndRerun(config, sandboxId, source);
		await ctx.runQuery(active, args);
		await ctx.runMutation(setState, {
			...args,
			cloud: {
				status: "ready",
				sandboxId,
				sourceFile: "src/cart.ts",
				sourceLine: 12,
				...result,
				updatedAt: Date.now(),
			},
		});
	} catch (error) {
		if (sandboxId) await remove(ctx, sandboxId);
		await ctx.runMutation(setState, {
			...args,
			cloud: {
				status: "failed",
				error: "Cloud checkout failed. Check the demo configuration and retry.",
				updatedAt: Date.now(),
			},
		});
		throw error;
	}
}
export const launch = action({
	args: access,
	handler: (ctx, args) => work(ctx, args),
});
export const rerun = action({
	args: { ...access, sourceCode: v.string() },
	handler: (ctx, { sourceCode, ...args }) => work(ctx, args, sourceCode),
});
export const cleanupSandbox = internalAction({
	args: { sandboxId: v.string(), attempt: v.optional(v.number()) },
	handler: (ctx, args) => remove(ctx, args.sandboxId, args.attempt),
});
export const cleanupExpired = internalAction({
	args: { link: v.string() },
	handler: async (ctx, args) => {
		const id = await ctx.runMutation(
			makeFunctionReference<"mutation">("handoffs:expireIfNeeded"),
			args,
		);
		if (id) await remove(ctx, id);
	},
});
