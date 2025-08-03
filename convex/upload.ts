// convex/upload.ts
import { tigris } from "./tigris";
import { api, internal } from "./_generated/api";
import { action, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { Id } from "./_generated/dataModel";

// Generate upload URL for direct client uploads
export const generateUploadUrl = mutation({
    args: {},
    handler: async (ctx) => {
        // Ensure user is authenticated
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthorized");
        }
        
        // For Tigris, we'll use a different approach
        // Since Tigris requires the actual file upload through our backend
        // We'll return a simple identifier that the client can use
        const uploadId = `upload_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        
        return {
            uploadUrl: uploadId, // This will be used as a reference
            storageId: uploadId,
        };
    },
});

// Store action for backward compatibility (for small files < 16 MiB)
export const store = action({
    args: {
        category: v.union(v.literal("upload"), v.literal("artifact")),
        filename: v.string(),
        mimeType: v.string(),
        bytes: v.bytes(),
        projectId: v.id("projects"), // Optional project to associate with
        // Optional generation metadata for AI-generated artifacts
        generationPrompt: v.optional(v.string()),
        generationModel: v.optional(v.string()),
        generationParams: v.optional(v.any()),
    },
    handler: async (ctx, {
        filename,
        mimeType,
        bytes,
        projectId,
        category,
        generationPrompt,
        generationModel,
        generationParams,
    }) => {
        const blob = new Blob([bytes], { type: mimeType });

        // Upload to Tigris and get the key
        const key = await tigris.store(blob, {
            type: mimeType,
            prefix: category,
            filename: filename,
        });

        // Get the signed URL with maximum allowed expiration (7 days)
        const url = await tigris.getUrl(key);

        // If projectId is provided, store in assets table
        // Determine asset type from MIME type
        let assetType: "video" | "audio" | "image" | "text" | "other" = "other";
        if (mimeType.startsWith("video/")) assetType = "video";
        else if (mimeType.startsWith("audio/")) assetType = "audio";
        else if (mimeType.startsWith("image/")) assetType = "image";
        else if (mimeType.startsWith("text/")) assetType = "text";

        const assetId: Id<"assets"> = await ctx.runMutation(api.assets.create, {
            projectId,
            name: filename,
            type: assetType,
            url,
            key,
            category,
            metadata: {
                size: bytes.byteLength,
                mimeType,
                // Include generation metadata if provided (for AI-generated artifacts)
                ...(generationPrompt && { generationPrompt }),
                ...(generationModel && { generationModel }),
                ...(generationParams && { generationParams }),
            },
        });

        // Schedule automatic content analysis for uploaded visual assets only  
        if (category === "upload" && (assetType === "video" || assetType === "image")) {
            await ctx.scheduler.runAfter(0, internal.assets.analyzeAsset, {
                assetId,
            });
        }

        // Automatically add the asset to the scene
        if (assetType === "video" || assetType === "audio" || assetType === "image") {
            try {
                // Get existing nodes to calculate position
                const existingNodes = await ctx.runQuery(api.nodes.listByProject, { projectId });
                
                // Calculate position - place it to the right of existing nodes
                let x = 400; // Default x position
                let y = 200; // Default y position
                
                if (existingNodes.length > 0) {
                    // Find the rightmost node
                    const rightmostNode = existingNodes.reduce((rightmost, node) => 
                        node.position.x > rightmost.position.x ? node : rightmost
                    );
                    x = rightmostNode.position.x + 400; // Place 400px to the right
                    y = rightmostNode.position.y; // Same y level as rightmost node
                }
                
                await ctx.runMutation(api.nodes.createFromAsset, {
                    projectId,
                    assetId,
                    assetType: assetType as "video" | "audio" | "image",
                    position: { x, y }
                });
                
                console.log(`✅ Asset automatically added to scene at position (${x}, ${y})`);
            } catch (error) {
                console.error("Failed to add asset to scene:", error);
                // Don't fail the upload if adding to scene fails
            }
        }

        return {
            assetId,
            key,
            url,
            name: filename,
            contentType: mimeType,
            metadata: {
                size: bytes.byteLength,
                mimeType,
                ...(generationPrompt && { generationPrompt }),
                ...(generationModel && { generationModel }),
                ...(generationParams && { generationParams }),
            },
        };
    },
});

// Create asset record after upload
export const createAssetFromUpload = action({
    args: {
        key: v.string(),
        name: v.string(),
        type: v.string(),
        size: v.number(),
        projectId: v.id("projects"),
        category: v.union(v.literal("upload"), v.literal("artifact")),
        description: v.optional(v.string()),
        generationPrompt: v.optional(v.string()),
        generationModel: v.optional(v.string()),
        generationParams: v.optional(v.any()),
    },
    handler: async (ctx, args): Promise<{ success: boolean, assetId: Id<"assets"> }> => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthorized");
        }

        // Get the URL for the uploaded file with maximum allowed expiration (7 days)
        const url = await tigris.getUrl(args.key);

        // Determine asset type from MIME type
        let assetType: "video" | "audio" | "image" | "text" | "other" = "other";
        if (args.type.startsWith("video/")) assetType = "video";
        else if (args.type.startsWith("audio/")) assetType = "audio";
        else if (args.type.startsWith("image/")) assetType = "image";
        else if (args.type.startsWith("text/")) assetType = "text";

        // Create asset record
        const assetId: Id<"assets"> = await ctx.runMutation(api.assets.create, {
            projectId: args.projectId,
            name: args.name,
            type: assetType,
            url,
            key: args.key,
            category: args.category,
            description: args.description,
            metadata: {
                size: args.size,
                mimeType: args.type,
                // Include generation metadata if provided
                ...(args.generationPrompt && { generationPrompt: args.generationPrompt }),
                ...(args.generationModel && { generationModel: args.generationModel }),
                ...(args.generationParams && { generationParams: args.generationParams }),
            },
        });

        // Schedule automatic content analysis for uploaded visual assets only
        if (args.category === "upload" && (assetType === "video" || assetType === "image")) {
            await ctx.scheduler.runAfter(0, internal.assets.analyzeAsset, {
                assetId: assetId,
            });
        }

        // Automatically add the asset to the scene
        if (assetType === "video" || assetType === "audio" || assetType === "image") {
            try {
                // Get existing nodes to calculate position
                const existingNodes = await ctx.runQuery(api.nodes.listByProject, { projectId: args.projectId });
                
                // Calculate position - place it to the right of existing nodes
                let x = 400; // Default x position
                let y = 200; // Default y position
                
                if (existingNodes.length > 0) {
                    // Find the rightmost node
                    const rightmostNode = existingNodes.reduce((rightmost, node) => 
                        node.position.x > rightmost.position.x ? node : rightmost
                    );
                    x = rightmostNode.position.x + 400; // Place 400px to the right
                    y = rightmostNode.position.y; // Same y level as rightmost node
                }
                
                await ctx.runMutation(api.nodes.createFromAsset, {
                    projectId: args.projectId,
                    assetId: assetId,
                    assetType: assetType as "video" | "audio" | "image",
                    position: { x, y }
                });
                
                console.log(`✅ Asset automatically added to scene at position (${x}, ${y})`);
            } catch (error) {
                console.error("Failed to add asset to scene:", error);
                // Don't fail the upload if adding to scene fails
            }
        }

        return { success: true, assetId };
    },
});

// Manual trigger for asset analysis
export const triggerAssetAnalysis = action({
    args: {
        assetId: v.id("assets"),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthorized");
        }

        // Get the asset to validate it exists and is analyzable
        const asset = await ctx.runQuery(api.assets.get, { id: args.assetId });
        if (!asset) {
            throw new Error("Asset not found");
        }

        // Only allow analysis of visual content
        if (!asset.type || !["image", "video"].includes(asset.type)) {
            throw new Error("Only images and videos can be analyzed");
        }

        // Schedule the analysis
        await ctx.scheduler.runAfter(0, internal.assets.analyzeAsset, {
            assetId: args.assetId,
        });

        return { success: true };
    },
});

// Direct file upload for larger files
export const uploadFile = action({
    args: {
        filename: v.string(),
        mimeType: v.string(),
        bytes: v.bytes(),
        projectId: v.id("projects"),
        category: v.union(v.literal("upload"), v.literal("artifact")),
        description: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<{ success: boolean, assetId: Id<"assets"> }> => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthorized");
        }

        // Create blob from bytes
        const blob = new Blob([args.bytes], { type: args.mimeType });

        // Upload to Tigris
        const key = await tigris.store(blob, {
            type: args.mimeType,
            prefix: args.category,
        });

        // Get signed URL
        const url = await tigris.getUrl(key);

        // Create asset record
        return await ctx.runAction(api.upload.createAssetFromUpload, {
            key,
            name: args.filename,
            type: args.mimeType,
            size: args.bytes.byteLength,
            projectId: args.projectId,
            category: args.category,
            description: args.description,
        });
    },
});