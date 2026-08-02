import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const saveChatId = mutation({
    args: { chatId: v.number() },
    handler: async (ctx, args) => {
        const identity = await ctx.auth.getUserIdentity();
        if (!identity) {
            throw new ConvexError("Not Authenticated");
        }
        const existing = await ctx.db
            .query("telegramChats")
            .withIndex("by_user", (q) => q.eq("userTokenId", identity.tokenIdentifier))
            .first();
        if (existing) {
            await ctx.db.patch(existing._id, { chatId: args.chatId });
            return existing._id;
        }
        return await ctx.db.insert("telegramChats", {
            userTokenId: identity.tokenIdentifier,
            chatId: args.chatId,
        });
    },
});

export const getChatId = query({
    args: {},
    handler: async (ctx) => {
        const identity = await ctx.auth.getUserIdentity();
        if (!identity) {
            return null;
        }
        const chat = await ctx.db
            .query("telegramChats")
            .withIndex("by_user", (q) => q.eq("userTokenId", identity.tokenIdentifier))
            .first();
        return chat?.chatId ?? null;
    },
});
