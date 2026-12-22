import {
	internalActionGeneric as internalAction,
	makeFunctionReference,
} from "convex/server";
import { v } from "convex/values";

// Internal until upload consent, authentication and rate limits are wired.
export const transcribe = internalAction({
	args: { clip: v.bytes() },
	handler: async () => {
		throw new Error("AssemblyAI is not configured");
	},
});
export const launch = internalAction({
	args: { link: v.string() },
	handler: async (ctx, args) => {
		const live = await ctx.runQuery(
			makeFunctionReference<"query">("handoffs:read"),
			args,
		);
		if (
			!live ||
			!process.env.DEMO_REVISION ||
			live.payload.demoRevision !== process.env.DEMO_REVISION
		)
			throw new Error("Demo unavailable");
		// The server will supply the repository and test command and recheck access after launch.
		throw new Error("Daytona is not configured");
	},
});
