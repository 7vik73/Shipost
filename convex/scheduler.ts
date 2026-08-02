import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const FIVE_MINUTES_MS = 5 * 60 * 1000;

/**
 * Starts the 5-minute context window for a freshly recorded PR and stores the
 * job id so the Telegram trigger word can cancel it.
 */
export const scheduleTimeout = mutation({
    args: {
        prId: v.id("prs"),
        chatId: v.number(),
    },
    // Annotated explicitly: the handler references `internal.scheduler` from
    // inside its own module, so TS cannot infer the type without help.
    returns: v.id("_scheduled_functions"),
    handler: async (ctx, args): Promise<Id<"_scheduled_functions">> => {
        const scheduledJobId: Id<"_scheduled_functions"> = await ctx.scheduler.runAfter(
            FIVE_MINUTES_MS,
            internal.scheduler.onTimeout,
            { prId: args.prId }
        );
        await ctx.db.patch(args.prId, { scheduledJobId });
        return scheduledJobId;
    },
});

/**
 * Cancels a pending 5-minute window — called when the trigger word arrives
 * before it expires. No-op if the window already fired or was never scheduled.
 */
export const cancelTimeout = mutation({
    args: {
        prId: v.id("prs"),
    },
    handler: async (ctx, args) => {
        const pr = await ctx.db.get(args.prId);
        if (pr?.scheduledJobId) {
            await ctx.scheduler.cancel(pr.scheduledJobId);
            await ctx.db.patch(args.prId, { scheduledJobId: null });
        }
    },
});

/**
 * Window expired with no trigger word — clear the job id. The PR stays
 * `pending` and is handled manually from the dashboard.
 */
export const onTimeout = internalMutation({
    args: {
        prId: v.id("prs"),
    },
    handler: async (ctx, args) => {
        await ctx.db.patch(args.prId, { scheduledJobId: null });
    },
});
