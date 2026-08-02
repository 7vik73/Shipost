import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

/**
 * PRs for one repo, owned by the signed-in user, newest merge first.
 * Dashboard-side — ownership comes from the Clerk identity, never from args.
 */
export const listByRepo = query({
    args: {
        repoName: v.string(),
    },
    handler: async (ctx, args) => {
        const identity = await ctx.auth.getUserIdentity();
        if (!identity) {
            throw new ConvexError("Not Authenticated");
        }
        return await ctx.db
            .query("prs")
            .withIndex("by_user_repo", (q) =>
                q.eq("userTokenId", identity.tokenIdentifier).eq("repoName", args.repoName)
            )
            .order("desc")
            .collect();
    },
});

/**
 * Records a merged PR. Called from the GitHub webhook, which has no user
 * session — the owner is resolved there and passed in as `userTokenId`.
 */
export const createPR = mutation({
    args: {
        userTokenId: v.string(),
        repoName: v.string(),
        prNumber: v.number(),
        prTitle: v.string(),
        prDiff: v.string(),
        mergedAt: v.number(),
    },
    handler: async (ctx, args) => {
        return await ctx.db.insert("prs", {
            userTokenId: args.userTokenId,
            repoName: args.repoName,
            prNumber: args.prNumber,
            prTitle: args.prTitle,
            prDiff: args.prDiff,
            mergedAt: args.mergedAt,
            contextText: null,
            contextImageUrl: null,
            linkedinPost: null,
            twitterPost: null,
            status: "pending",
            scheduledJobId: null,
        });
    },
});
