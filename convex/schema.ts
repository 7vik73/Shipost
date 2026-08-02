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
        contextText: v.union(v.string(), v.null()),
        contextImageUrl: v.union(v.string(), v.null()),
        linkedinPost: v.union(v.string(), v.null()),
        twitterPost: v.union(v.string(), v.null()),
        status: v.union(
            v.literal("pending"),
            v.literal("generated"),
            v.literal("published")
        ),
        // Convex scheduled job id — kept so the Telegram trigger word can cancel
        // the 5-minute timer. Null once the job has fired or been cancelled.
        scheduledJobId: v.union(v.id("_scheduled_functions"), v.null()),
    })
        .index("by_user_repo", ["userTokenId", "repoName"])
        .index("by_user_status", ["userTokenId", "status"])
        .index("by_repo_pr", ["repoName", "prNumber"]),

    telegramChats: defineTable({
        userTokenId: v.string(),
        chatId: v.number(),
    })
        .index("by_user", ["userTokenId"])
        .index("by_chat", ["chatId"]),
});
