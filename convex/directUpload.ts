import { action } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { api, internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";

// Tigris S3-compatible client configuration
import { S3Client } from "@aws-sdk/client-s3";

const tigrisClient = new S3Client({
  region: process.env.AWS_REGION || "auto",
  endpoint: process.env.AWS_ENDPOINT_URL_S3 || "https://t3.storage.dev",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
  forcePathStyle: true,
});

const BUCKET_NAME = process.env.TIGRIS_BUCKET_NAME || "memories-ai-hack";

// Generate a presigned URL for direct upload
export const getPresignedUploadUrl = action({
    args: {
        filename: v.string(),
        mimeType: v.string(),
        fileSize: v.number(),
        projectId: v.id("projects"),
        category: v.union(v.literal("upload"), v.literal("artifact")),
        description: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthorized");
        }

        // Generate a unique key with file extension
        const timestamp = new Date().toISOString().split('T')[0];
        const uuid = crypto.randomUUID();
        
        // Sanitize file extension
        let fileExtension = '';
        const lastDotIndex = args.filename.lastIndexOf('.');
        if (lastDotIndex > 0) {
            fileExtension = args.filename.slice(lastDotIndex + 1).toLowerCase();
            // Sanitize extension - only allow alphanumeric characters
            fileExtension = fileExtension.replace(/[^a-z0-9]/gi, '');
        }
        
        const key = `${args.category}/${timestamp}/${uuid}${fileExtension ? `.${fileExtension}` : ''}`;

        // Create the presigned URL for PUT operation
        const command = new PutObjectCommand({
            Bucket: BUCKET_NAME,
            Key: key,
            ContentType: args.mimeType,
            ContentLength: args.fileSize,
        });

        // Get presigned URL with 1 hour expiration
        const presignedUrl = await getSignedUrl(tigrisClient, command, { expiresIn: 3600 });

        // Store upload metadata for later processing
        const uploadData = {
            key,
            filename: args.filename,
            mimeType: args.mimeType,
            fileSize: args.fileSize,
            projectId: args.projectId,
            category: args.category,
            description: args.description,
            userId,
            timestamp: Date.now(),
        };

        return {
            uploadUrl: presignedUrl,
            key,
            uploadData,
        };
    },
});

// Complete the upload after file is uploaded to Tigris
export const completeUpload = action({
    args: {
        key: v.string(),
        filename: v.string(),
        mimeType: v.string(),
        fileSize: v.number(),
        projectId: v.id("projects"),
        category: v.union(v.literal("upload"), v.literal("artifact")),
        description: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            throw new Error("Unauthorized");
        }

        // Get public URL for the uploaded file
        const endpoint = process.env.AWS_ENDPOINT_URL_S3 || "https://t3.storage.dev";
        const publicUrl = `${endpoint}/${BUCKET_NAME}/${args.key}`;

        // Determine asset type
        let assetType: "video" | "audio" | "image" | "text" | "other" = "other";
        if (args.mimeType.startsWith("video/")) assetType = "video";
        else if (args.mimeType.startsWith("audio/")) assetType = "audio";
        else if (args.mimeType.startsWith("image/")) assetType = "image";
        else if (args.mimeType.startsWith("text/")) assetType = "text";

        // Create asset record
        const assetId: Id<"assets"> = await ctx.runMutation(api.assets.create, {
            projectId: args.projectId,
            name: args.filename,
            type: assetType,
            url: publicUrl,
            key: args.key,
            category: args.category,
            description: args.description,
            metadata: {
                size: args.fileSize,
                mimeType: args.mimeType,
            },
        });

        // Schedule automatic content analysis
        if (args.category === "upload" && (assetType === "video" || assetType === "image")) {
            await ctx.scheduler.runAfter(0, internal.assets.analyzeAsset, {
                assetId,
            });
        }

        // Add to scene
        if (assetType === "video" || assetType === "audio" || assetType === "image") {
            try {
                const existingNodes = await ctx.runQuery(api.nodes.listByProject, {
                    projectId: args.projectId,
                });

                let x = 400;
                let y = 200;

                if (existingNodes.length > 0) {
                    const rightmostNode = existingNodes.reduce((rightmost, node) =>
                        node.position.x > rightmost.position.x ? node : rightmost
                    );
                    x = rightmostNode.position.x + 400;
                    y = rightmostNode.position.y;
                }

                await ctx.runMutation(api.nodes.createFromAsset, {
                    projectId: args.projectId,
                    assetId,
                    assetType: assetType as "video" | "audio" | "image",
                    position: { x, y },
                });

                console.log(`✅ Asset automatically added to scene at position (${x}, ${y})`);
            } catch (error) {
                console.error("Failed to add asset to scene:", error);
            }
        }

        return { success: true, assetId, url: publicUrl };
    },
});