import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";

// Create a new goal
export const create = mutation({
    args: {
        title: v.string(),
        description: v.optional(v.string()),
        category: v.optional(v.string()),
        targetDate: v.optional(v.number()),
    },
    returns: v.id("userGoals"),
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const goalId = await ctx.db.insert("userGoals", {
            userId,
            title: args.title,
            description: args.description,
            category: args.category,
            targetDate: args.targetDate,
            status: "active",
            createdAt: Date.now(),
        });

        return goalId;
    },
});

// Get all goals for the current user
export const list = query({
    args: {
        status: v.optional(v.union(v.literal("active"), v.literal("completed"), v.literal("archived"))),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        let query = ctx.db
            .query("userGoals")
            .withIndex("by_user", (q) => q.eq("userId", userId));

        if (args.status) {
            // Need to collect and filter since we can't chain indexes
            const allGoals = await query.collect();
            return allGoals.filter(goal => goal.status === args.status);
        }

        return await query.collect();
    },
});

// Get a single goal
export const get = query({
    args: { id: v.id("userGoals") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const goal = await ctx.db.get(args.id);
        if (!goal || goal.userId !== userId) {
            throw new Error("Goal not found or unauthorized");
        }

        return goal;
    },
});

// Update a goal
export const update = mutation({
    args: {
        id: v.id("userGoals"),
        title: v.optional(v.string()),
        description: v.optional(v.string()),
        category: v.optional(v.string()),
        targetDate: v.optional(v.number()),
        status: v.optional(v.union(v.literal("active"), v.literal("completed"), v.literal("archived"))),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const goal = await ctx.db.get(args.id);
        if (!goal || goal.userId !== userId) {
            throw new Error("Goal not found or unauthorized");
        }

        const updates: any = {};
        if (args.title !== undefined) updates.title = args.title;
        if (args.description !== undefined) updates.description = args.description;
        if (args.category !== undefined) updates.category = args.category;
        if (args.targetDate !== undefined) updates.targetDate = args.targetDate;
        if (args.status !== undefined) {
            updates.status = args.status;
            if (args.status === "completed") {
                updates.completedAt = Date.now();
            }
        }

        await ctx.db.patch(args.id, updates);
    },
});

// Delete a goal
export const remove = mutation({
    args: { id: v.id("userGoals") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const goal = await ctx.db.get(args.id);
        if (!goal || goal.userId !== userId) {
            throw new Error("Goal not found or unauthorized");
        }

        // Also delete associated quests
        const quests = await ctx.db
            .query("quests")
            .withIndex("by_goal", (q) => q.eq("goalId", args.id))
            .collect();

        for (const quest of quests) {
            await ctx.db.delete(quest._id);
        }

        await ctx.db.delete(args.id);
    },
});