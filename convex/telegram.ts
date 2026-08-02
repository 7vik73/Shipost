import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const saveChatId = mutation({
    args:{chatId:v.number()},
    handler:async (ctx,args)=>{
        const userId = await ctx.auth.getUserIdentity()
        if(!userId){
            throw new ConvexError("Not Authenticated")
        }
        const existing = await ctx.db.query("telegramChats").filter((q)=> q.eq(q.field("userTokenId"),userId.tokenIdentifier)).first()
        if(existing){
            await ctx.db.patch("telegramChats",{
                
            })
        }
        await ctx.db.insert("telegramChats",{
            userTokenId:userId?.tokenIdentifier,
            chatId:args.chatId,
        })
    }
})

export const getChatId = query({
    args:{}
})