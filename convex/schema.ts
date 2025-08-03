import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";
import { vAsset, vProject, vStaticAsset } from "./validators";

export default defineSchema({
  ...authTables,
  projects: defineTable(vProject),

  assets: defineTable(vAsset)
    .index("by_project", ["projectId"])
    .index("by_key", ["key"]),

  staticAssets: defineTable(vStaticAsset)
    .index("by_type", ["type"])
    .index("by_tags", ["tags"])
    .index("by_key", ["key"]),

  // Video editor graph nodes
  nodes: defineTable({
    projectId: v.id("projects"),
    type: v.union(v.literal("starting"), v.literal("draft"), v.literal("videoAsset"), v.literal("imageAsset"), v.literal("audioAsset"), v.literal("generatingAsset"), v.literal("stickyNote")),
    position: v.object({
      x: v.number(),
      y: v.number(),
    }),
    data: v.any(), // Flexible data structure for different node types
  }).index("by_project", ["projectId"]),

  // Video editor graph edges (connections between nodes)
  edges: defineTable({
    projectId: v.id("projects"),
    sourceNodeId: v.id("nodes"),
    targetNodeId: v.id("nodes"),
  }).index("by_project", ["projectId"])
    .index("by_source", ["sourceNodeId"])
    .index("by_target", ["targetNodeId"]),

  threadMetadata: defineTable({
    threadId: v.string(),
    projectId: v.id("projects"),
    title: v.optional(v.string()),
    updateThreadTitleScheduledFunctionId: v.optional(v.id("_scheduled_functions")),
  }).index("by_project", ["projectId"])
    .index("by_thread", ["threadId"]),

  // User productivity tracking
  userGoals: defineTable({
    userId: v.string(), // From auth
    title: v.string(),
    description: v.optional(v.string()),
    category: v.optional(v.string()), // e.g., "health", "productivity", "learning"
    targetDate: v.optional(v.number()), // Unix timestamp
    status: v.union(v.literal("active"), v.literal("completed"), v.literal("archived")),
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index("by_user", ["userId"])
    .index("by_status", ["status"]),

  quests: defineTable({
    userId: v.string(),
    goalId: v.optional(v.id("userGoals")), // Optional link to parent goal
    title: v.string(),
    description: v.optional(v.string()),
    kpi: v.object({
      metric: v.string(), // e.g., "Push-ups completed", "Hours studied"
      targetValue: v.number(),
      currentValue: v.number(),
      unit: v.string(), // e.g., "reps", "hours", "times"
    }),
    frequency: v.union(
      v.literal("daily"),
      v.literal("weekly"),
      v.literal("monthly"),
      v.literal("once")
    ),
    status: v.union(
      v.literal("not_started"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("failed")
    ),
    dueDate: v.optional(v.number()), // For specific deadlines
    lastUpdated: v.number(),
    completedAt: v.optional(v.number()),
    // Track evidence/proof
    evidenceAssetIds: v.optional(v.array(v.id("assets"))), // Video clips as proof
    notes: v.optional(v.string()), // AI or user notes about progress
  }).index("by_user", ["userId"])
    .index("by_goal", ["goalId"])
    .index("by_status", ["status"])
    .index("by_due_date", ["dueDate"]),
});
