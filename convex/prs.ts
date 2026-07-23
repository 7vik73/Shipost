import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const listByRepo = query({
    args: {
        repoName: v.string()
    },
    handler: async (ctx, args) => {
        return await ctx.db.query("prs")
            .filter(q => q.eq(q.field("repoName"), args.repoName))
            .order("desc")
            .collect()
        
    }
})

export const createPR = mutation({
    args: {
        userTokenId: v.string(),
        repoName: v.string(),
        prNumber: v.number(),
        prTitle: v.string(),
        prDiff: v.string(),
        mergedAt: v.number()
    },
    handler:async (ctx,args)=>{
        return await ctx.db.insert("prs",{
            userTokenId:args.userTokenId,
            repoName:args.repoName,
            prNumber:args.prNumber,
            prTitle:args.prTitle,
            prDiff:args.prDiff,
            mergedAt:args.mergedAt,
            status:"pending"
        })

    }
})