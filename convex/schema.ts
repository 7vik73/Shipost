import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
    prs: defineTable({
        userTokenId: v.string(),
        repoName: v.string(),
        prNumber: v.number(),
        prTitle: v.string(),
        prDiff: v.string(),
        mergedAt: v.number(),
        contextText: v.optional(v.string()),
        contextImageUrl: v.optional(v.string()),
        linkedinPost: v.optional(v.string()),
        twitterPost: v.optional(v.string()),
        status: v.union(
            v.literal("pending"),
            v.literal("generated"),
            v.literal("published")
        ),
        scheduledJobId: v.optional(v.string())
    }),
    telegramChats: defineTable({
        userTokenId: v.string(),
        chatId: v.number(),
    })
})