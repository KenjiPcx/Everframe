import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { Id } from "./_generated/dataModel";

// Create a new quest
export const create = mutation({
    args: {
        goalId: v.optional(v.id("userGoals")),
        title: v.string(),
        description: v.optional(v.string()),
        metric: v.string(),
        targetValue: v.number(),
        unit: v.string(),
        frequency: v.union(
            v.literal("daily"),
            v.literal("weekly"),
            v.literal("monthly"),
            v.literal("once")
        ),
        dueDate: v.optional(v.number()),
    },
    returns: v.id("quests"),
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        // Verify goal ownership if goalId provided
        if (args.goalId) {
            const goal = await ctx.db.get(args.goalId);
            if (!goal || goal.userId !== userId) {
                throw new Error("Goal not found or unauthorized");
            }
        }

        const questId = await ctx.db.insert("quests", {
            userId,
            goalId: args.goalId,
            title: args.title,
            description: args.description,
            kpi: {
                metric: args.metric,
                targetValue: args.targetValue,
                currentValue: 0,
                unit: args.unit,
            },
            frequency: args.frequency,
            status: "not_started",
            dueDate: args.dueDate,
            lastUpdated: Date.now(),
        });

        return questId;
    },
});

// List quests for the current user
export const list = query({
    args: {
        goalId: v.optional(v.id("userGoals")),
        status: v.optional(v.union(
            v.literal("not_started"),
            v.literal("in_progress"),
            v.literal("completed"),
            v.literal("failed")
        )),
        frequency: v.optional(v.union(
            v.literal("daily"),
            v.literal("weekly"),
            v.literal("monthly"),
            v.literal("once")
        )),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        let quests = await ctx.db
            .query("quests")
            .withIndex("by_user", (q) => q.eq("userId", userId))
            .collect();

        // Apply filters
        if (args.goalId !== undefined) {
            quests = quests.filter(q => q.goalId === args.goalId);
        }
        if (args.status) {
            quests = quests.filter(q => q.status === args.status);
        }
        if (args.frequency) {
            quests = quests.filter(q => q.frequency === args.frequency);
        }

        // Sort by due date (earliest first) and status
        quests.sort((a, b) => {
            // Active quests first
            if (a.status !== b.status) {
                const statusOrder = ["in_progress", "not_started", "completed", "failed"];
                return statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status);
            }
            // Then by due date
            if (a.dueDate && b.dueDate) {
                return a.dueDate - b.dueDate;
            }
            return 0;
        });

        return quests;
    },
});

// Get today's quests
export const getDailyQuests = query({
    args: {},
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const now = Date.now();
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayEnd = new Date();
        todayEnd.setHours(23, 59, 59, 999);

        const quests = await ctx.db
            .query("quests")
            .withIndex("by_user", (q) => q.eq("userId", userId))
            .collect();

        // Filter for daily quests or quests due today
        return quests.filter(quest => {
            if (quest.frequency === "daily") {
                // Check if already completed today
                if (quest.completedAt && 
                    quest.completedAt >= todayStart.getTime() && 
                    quest.completedAt <= todayEnd.getTime()) {
                    return false; // Already done today
                }
                return true;
            }
            // Check if due today
            if (quest.dueDate && 
                quest.dueDate >= todayStart.getTime() && 
                quest.dueDate <= todayEnd.getTime()) {
                return true;
            }
            return false;
        });
    },
});

// Update quest progress
export const updateProgress = mutation({
    args: {
        id: v.id("quests"),
        currentValue: v.number(),
        addToValue: v.optional(v.number()), // Alternative: add to current value
        notes: v.optional(v.string()),
        evidenceAssetIds: v.optional(v.array(v.id("assets"))),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const quest = await ctx.db.get(args.id);
        if (!quest || quest.userId !== userId) {
            throw new Error("Quest not found or unauthorized");
        }

        const newValue = args.addToValue !== undefined 
            ? quest.kpi.currentValue + args.addToValue 
            : args.currentValue;

        const updates: any = {
            kpi: {
                ...quest.kpi,
                currentValue: newValue,
            },
            lastUpdated: Date.now(),
        };

        // Update status based on progress
        if (newValue >= quest.kpi.targetValue) {
            updates.status = "completed";
            updates.completedAt = Date.now();
        } else if (newValue > 0) {
            updates.status = "in_progress";
        }

        // Add notes if provided
        if (args.notes) {
            updates.notes = quest.notes 
                ? `${quest.notes}\n[${new Date().toISOString()}] ${args.notes}`
                : `[${new Date().toISOString()}] ${args.notes}`;
        }

        // Add evidence assets
        if (args.evidenceAssetIds) {
            const existingIds = quest.evidenceAssetIds || [];
            updates.evidenceAssetIds = [...new Set([...existingIds, ...args.evidenceAssetIds])];
        }

        await ctx.db.patch(args.id, updates);

        return { newValue, completed: newValue >= quest.kpi.targetValue };
    },
});

// Reset daily quests (to be called by a cron job or manually)
export const resetDailyQuests = mutation({
    args: {},
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const quests = await ctx.db
            .query("quests")
            .withIndex("by_user", (q) => q.eq("userId", userId))
            .collect();

        const dailyQuests = quests.filter(q => q.frequency === "daily");

        for (const quest of dailyQuests) {
            // Only reset if completed
            if (quest.status === "completed") {
                await ctx.db.patch(quest._id, {
                    status: "not_started",
                    kpi: {
                        ...quest.kpi,
                        currentValue: 0,
                    },
                    lastUpdated: Date.now(),
                });
            }
        }
    },
});

// Delete a quest
export const remove = mutation({
    args: { id: v.id("quests") },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const quest = await ctx.db.get(args.id);
        if (!quest || quest.userId !== userId) {
            throw new Error("Quest not found or unauthorized");
        }

        await ctx.db.delete(args.id);
    },
});