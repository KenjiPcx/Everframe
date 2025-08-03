import { query, mutation, internalAction } from "./_generated/server";
import { v } from "convex/values";
import { vAsset } from "./validators";
import { api } from "./_generated/api";
import { tigris } from "./tigris";

// Create a new asset (decoupled from node creation)
export const create = mutation({
    args: vAsset,
    handler: async (ctx, args) => {
        // Just insert the asset - no automatic node creation
        const assetId = await ctx.db.insert("assets", args);
        return assetId;
    },
});

// Get an asset by ID
export const get = query({
    args: { id: v.id("assets") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

// Get an asset by R2 key
export const getByKey = query({
    args: { key: v.string() },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("assets")
            .withIndex("by_key", (q) => q.eq("key", args.key))
            .unique();
    },
});

// List all assets for a project
export const listByProject = query({
    args: { projectId: v.id("projects") },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("assets")
            .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
            .order("desc")
            .collect();
    },
});

// List assets by project and type
export const listByProjectAndType = query({
    args: {
        projectId: v.id("projects"),
        type: v.union(
            v.literal("video"),
            v.literal("audio"),
            v.literal("image"),
            v.literal("text"),
            v.literal("other")
        ),
    },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("assets")
            .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
            .filter((q) => q.eq(q.field("type"), args.type))
            .order("desc")
            .collect();
    },
});

// Update an asset
export const update = mutation({
    args: {
        id: v.id("assets"),
        name: v.optional(v.string()),
        description: v.optional(v.string()),
        metadata: v.optional(v.object({
            duration: v.optional(v.number()),
            width: v.optional(v.number()),
            height: v.optional(v.number()),
            size: v.optional(v.number()),
            mimeType: v.optional(v.string()),
            // Generation metadata for artifacts
            generationPrompt: v.optional(v.string()),
            generationModel: v.optional(v.string()),
            generationParams: v.optional(v.any()),
            analysis: v.optional(v.object({
                quickSummary: v.optional(v.string()),
                detailedSummary: v.optional(v.string()),
                analyzedAt: v.optional(v.number()),
                analysisModel: v.optional(v.string()),
            })),
            transcription: v.optional(v.object({
                srt: v.string(),              // Full SRT format content
                rawTranscription: v.any(),    // Raw API response
                duration: v.number(),         // Audio duration
                transcribedAt: v.number(),    // Timestamp when transcribed
                model: v.string(),           // "whisper-1" or "memories.ai"
            })),
            // Video splitting metadata
            trimStart: v.optional(v.number()), // Start time for trimmed segments (seconds)
            trimEnd: v.optional(v.number()),   // End time for trimmed segments (seconds)
            // memories.ai integration
            memoriesAiId: v.optional(v.string()), // memories.ai asset ID for future reference
        })),
    },
    handler: async (ctx, args) => {
        const { id, ...updates } = args;
        return await ctx.db.patch(id, updates);
    },
});

// Update asset description
export const updateDescription = mutation({
    args: {
        id: v.id("assets"),
        description: v.string(),
    },
    handler: async (ctx, args) => {
        return await ctx.db.patch(args.id, { description: args.description });
    },
});

// Delete an asset
export const remove = mutation({
    args: { id: v.id("assets") },
    handler: async (ctx, args) => {
        return await ctx.db.delete(args.id);
    },
});


// Get asset by memories.ai video number
export const getByMemoriesAiVideoNo = query({
    args: { videoNo: v.string() },
    handler: async (ctx, args) => {
        const assets = await ctx.db
            .query("assets")
            .filter((q) => q.eq(q.field("memoriesAiVideoNo"), args.videoNo))
            .collect();
        
        return assets[0] || null;
    },
});

// Mark asset as analyzed
export const markAsAnalyzed = mutation({
    args: { assetId: v.id("assets") },
    handler: async (ctx, args) => {
        return await ctx.db.patch(args.assetId, { analyzed: true });
    },
});

// Update asset with memories.ai video number
export const updateMemoriesAiVideoNo = mutation({
    args: {
        assetId: v.id("assets"),
        videoNo: v.string(),
    },
    handler: async (ctx, args) => {
        return await ctx.db.patch(args.assetId, { memoriesAiVideoNo: args.videoNo });
    },
});

// Update asset with transcriptions
export const updateTranscriptions = mutation({
    args: {
        assetId: v.id("assets"),
        videoTranscriptions: v.optional(v.array(v.object({
            index: v.number(),
            content: v.string(),
            startTime: v.string(),
            endTime: v.string(),
        }))),
        audioTranscriptions: v.optional(v.array(v.object({
            index: v.number(),
            content: v.string(),
            startTime: v.string(),
            endTime: v.string(),
        }))),
    },
    handler: async (ctx, args) => {
        const updates: any = {};
        if (args.videoTranscriptions !== undefined) {
            updates.videoTranscriptions = args.videoTranscriptions;
        }
        if (args.audioTranscriptions !== undefined) {
            updates.audioTranscriptions = args.audioTranscriptions;
        }
        return await ctx.db.patch(args.assetId, updates);
    },
});

// Refresh all URLs for a project's assets
export const refreshProjectUrls = mutation({
    args: { projectId: v.id("projects") },
    handler: async (ctx, args) => {
        // Get all assets for the project
        const assets = await ctx.db
            .query("assets")
            .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
            .collect();

        let refreshedCount = 0;

        // Update each asset with a fresh URL
        for (const asset of assets) {
            try {
                // Generate fresh URL with maximum allowed expiration (7 days)
                const freshUrl = await tigris.getUrl(asset.key);

                // Update the asset with the new URL
                await ctx.db.patch(asset._id, { url: freshUrl });
                refreshedCount++;
            } catch (error) {
                console.error(`Failed to refresh URL for asset ${asset._id}:`, error);
                // Continue with other assets even if one fails
            }
        }

        return {
            message: `Refreshed ${refreshedCount} asset URLs`,
            refreshedCount,
            totalAssets: assets.length
        };
    },
});

// Helper function to convert Whisper word timestamps to SRT format with 5-second groupings
function convertToSRT(words: any[]): string {
    if (!words || words.length === 0) return "";

    const captions: { start: number; end: number; text: string }[] = [];
    let currentCaption = { start: words[0].start, end: words[0].end, text: words[0].word };

    for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const timeDiff = word.start - currentCaption.start;

        // If we've reached 5 seconds or this is the last word, finalize current caption
        if (timeDiff >= 5.0 || i === words.length - 1) {
            currentCaption.end = word.end;
            if (i === words.length - 1) {
                currentCaption.text += ` ${word.word}`;
            }
            captions.push(currentCaption);

            // Start new caption if not the last word
            if (i < words.length - 1) {
                currentCaption = { start: word.start, end: word.end, text: word.word };
            }
        } else {
            // Add word to current caption
            currentCaption.text += ` ${word.word}`;
            currentCaption.end = word.end;
        }
    }

    // Convert to SRT format
    return captions.map((caption, index) => {
        const startTime = formatSRTTime(caption.start);
        const endTime = formatSRTTime(caption.end);
        return `${index + 1}\n${startTime} --> ${endTime}\n${caption.text.trim()}\n`;
    }).join('\n');
}

// Helper function to format time for SRT (HH:MM:SS,mmm)
function formatSRTTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const milliseconds = Math.floor((seconds % 1) * 1000);

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${milliseconds.toString().padStart(3, '0')}`;
}

// Analyze uploaded asset content using memories.ai
export const analyzeAsset = internalAction({
    args: {
        assetId: v.id("assets"),
    },
    handler: async (ctx, args) => {
        try {
            const asset = await ctx.runQuery(api.assets.get, { id: args.assetId });
            if (!asset) {
                throw new Error("Asset not found");
            }

            // Only analyze visual content
            if (!asset.type || !["image", "video"].includes(asset.type)) {
                return;
            }

            console.log(`Analyzing ${asset.type}: ${asset.name} with memories.ai`);

            const memoriesApiKey = process.env.MEMORIES_AI_API_KEY;
            if (!memoriesApiKey) {
                throw new Error("MEMORIES_AI_API_KEY environment variable not set");
            }

            try {
                // For videos, use memories.ai with callback
                if (asset.type === "video") {
                    // Check file size (1GB limit for memories.ai)
                    const fileSizeMB = (asset.metadata?.size || 0) / (1024 * 1024);
                    const fileSizeGB = fileSizeMB / 1024;
                    
                    console.log(`Video file size: ${fileSizeMB.toFixed(2)}MB (${fileSizeGB.toFixed(3)}GB)`);
                    
                    if (fileSizeGB > 1) {
                        console.warn(`Video file is ${fileSizeGB.toFixed(2)}GB, which exceeds memories.ai's 1GB limit`);
                        throw new Error(`Video file is too large (${fileSizeGB.toFixed(2)}GB). memories.ai only supports files up to 1GB.`);
                    }
                    
                    // Get the base URL from environment
                    const baseUrl = process.env.CONVEX_URL || process.env.CONVEX_SITE_URL;
                    if (!baseUrl) {
                        throw new Error("CONVEX_URL or CONVEX_SITE_URL environment variable not set");
                    }
                    
                    const callbackUrl = `${baseUrl}/memories-ai-callback`;
                    
                    // Skip accessibility check - R2 URLs might have restrictions
                    // Just try to send to memories.ai directly
                    console.log(`Uploading to memories.ai via URL endpoint`);
                    console.log(`Video URL: ${asset.url}`);
                    console.log(`Callback URL: ${callbackUrl}`);
                    
                    // Use the URL upload endpoint for memories.ai
                    const params = new URLSearchParams();
                    params.set('url', asset.url);
                    params.set('callback', callbackUrl);
                    
                    console.log(`Request will be sent with Content-Type: application/x-www-form-urlencoded`);
                    
                    const uploadResponse = await fetch('https://api.memories.ai/serve/api/video/upload_url', {
                        method: 'POST',
                        headers: {
                            'Authorization': memoriesApiKey,
                            'Content-Type': 'application/x-www-form-urlencoded',
                        },
                        body: params.toString(),
                    });

                    if (!uploadResponse.ok) {
                        const errorText = await uploadResponse.text();
                        throw new Error(`memories.ai upload_url failed: ${uploadResponse.status} - ${errorText}`);
                    }

                    const memoriesResult = await uploadResponse.json();
                    console.log(`memories.ai upload_url response:`, JSON.stringify(memoriesResult, null, 2));
                    
                    // Check if the request was successful
                    if (!memoriesResult.success || memoriesResult.failed) {
                        throw new Error(`memories.ai error: ${memoriesResult.msg || 'Unknown error'}`);
                    }
                    
                    // Extract video number from response
                    const videoNo = memoriesResult.videoNo || memoriesResult.video_no || memoriesResult.data?.videoNo || memoriesResult.data?.video_no;
                    
                    if (videoNo) {
                        // Store the video number for later reference
                        await ctx.runMutation(api.assets.updateMemoriesAiVideoNo, {
                            assetId: args.assetId,
                            videoNo: videoNo,
                        });
                        console.log(`Stored memories.ai videoNo ${videoNo} for asset ${asset.name}`);
                        // The callback will handle the rest of the processing
                        return;
                    } else {
                        console.error("No videoNo returned from memories.ai");
                    }
                } else {
                    // For images, continue with the existing upload method
                    console.log(`Uploading image to memories.ai: ${asset.url}`);
                    
                    // Fetch the file from the URL
                    const response = await fetch(asset.url);
                    if (!response.ok) {
                        throw new Error(`Failed to fetch ${asset.type}: ${response.status} ${response.statusText}`);
                    }

                    const blob = await response.blob();
                    console.log(`${asset.type} blob size: ${blob.size} bytes, type: ${blob.type}`);

                    if (blob.size === 0) {
                        throw new Error(`${asset.type} file is empty`);
                    }

                    // Create form data for upload
                    const formData = new FormData();
                    const file = new File([blob], asset.name, {
                        type: blob.type || asset.metadata?.mimeType || 'image/jpeg'
                    });
                    formData.append('file', file);

                    // Upload to memories.ai
                    const uploadResponse = await fetch('https://api.memories.ai/serve/api/video/upload', {
                        method: 'POST',
                        headers: {
                            'Authorization': memoriesApiKey,
                        },
                        body: formData,
                    });

                    if (!uploadResponse.ok) {
                        const errorText = await uploadResponse.text();
                        throw new Error(`memories.ai upload failed: ${uploadResponse.status} - ${errorText}`);
                    }

                    const memoriesResult = await uploadResponse.json();
                    console.log(`memories.ai upload response:`, memoriesResult);

                    // Extract analysis data from memories.ai response
                    let analysisData = null;

                    // Process memories.ai response (adjust based on actual API response structure)
                    if (memoriesResult.analysis || memoriesResult.description) {
                        const analysisText = memoriesResult.analysis || memoriesResult.description || '';
                        analysisData = {
                            quickSummary: analysisText.substring(0, 200),
                            detailedSummary: analysisText,
                            analyzedAt: Date.now(),
                            analysisModel: "memories.ai",
                        };
                        console.log(`Analysis data created from memories.ai: ${analysisData.quickSummary}`);
                    }

                    // Images don't have transcriptions, only analysis

                    // Store memories.ai ID if provided for future reference
                    const memoriesId = memoriesResult.id || memoriesResult.video_id || memoriesResult.asset_id;

                    // Update asset with analysis
                    const currentMetadata = asset.metadata || {};
                    const updatedMetadata = {
                        ...currentMetadata,
                        ...(analysisData && { analysis: analysisData }),
                        ...(memoriesId && { memoriesAiId: memoriesId }),
                    };

                    // Only update if we have new data to add
                    if (analysisData || memoriesId) {
                        await ctx.runMutation(api.assets.update, {
                            id: args.assetId,
                            metadata: updatedMetadata
                        });

                        const completedTasks = [];
                        if (analysisData) completedTasks.push("visual analysis");

                        console.log(`Successfully completed ${completedTasks.join(" and ")} for ${asset.type}: ${asset.name} using memories.ai`);
                    } else {
                        console.warn(`No analysis data generated from memories.ai for ${asset.type}: ${asset.name}`);
                    }
                }
            } catch (error) {
                console.error(`memories.ai analysis failed for ${asset.name}:`, error);
                throw error;
            }
        } catch (error) {
            console.error("Failed to analyze asset:", error);
        }
    },
});

// Fetch transcriptions from memories.ai
export const fetchMemoriesAiTranscriptions = internalAction({
    args: {
        assetId: v.id("assets"),
        videoNo: v.string(),
    },
    handler: async (ctx, args) => {
        try {
            const memoriesApiKey = process.env.MEMORIES_AI_API_KEY;
            if (!memoriesApiKey) {
                throw new Error("MEMORIES_AI_API_KEY environment variable not set");
            }

            console.log(`Fetching transcriptions for videoNo: ${args.videoNo}`);

            // Fetch video transcriptions
            const videoTranscriptionResponse = await fetch(
                `https://api.memories.ai/serve/api/video/get_video_transcription?video_no=${args.videoNo}`,
                {
                    method: 'GET',
                    headers: {
                        'Authorization': memoriesApiKey,
                    },
                }
            );

            let videoTranscriptions = null;
            if (videoTranscriptionResponse.ok) {
                const videoData = await videoTranscriptionResponse.json();
                if (videoData.success && videoData.data?.transcriptions) {
                    videoTranscriptions = videoData.data.transcriptions;
                    console.log(`Retrieved ${videoTranscriptions.length} video transcriptions`);
                }
            } else {
                console.error(`Failed to fetch video transcriptions: ${videoTranscriptionResponse.status}`);
            }

            // Fetch audio transcriptions
            const audioTranscriptionResponse = await fetch(
                `https://api.memories.ai/serve/api/video/get_audio_transcription?video_no=${args.videoNo}`,
                {
                    method: 'GET',
                    headers: {
                        'Authorization': memoriesApiKey,
                    },
                }
            );

            let audioTranscriptions = null;
            if (audioTranscriptionResponse.ok) {
                const audioData = await audioTranscriptionResponse.json();
                if (audioData.success && audioData.data?.transcriptions) {
                    audioTranscriptions = audioData.data.transcriptions;
                    console.log(`Retrieved ${audioTranscriptions.length} audio transcriptions`);
                }
            } else {
                console.error(`Failed to fetch audio transcriptions: ${audioTranscriptionResponse.status}`);
            }

            // Update asset with transcriptions
            if (videoTranscriptions || audioTranscriptions) {
                await ctx.runMutation(api.assets.updateTranscriptions, {
                    assetId: args.assetId,
                    ...(videoTranscriptions && { videoTranscriptions }),
                    ...(audioTranscriptions && { audioTranscriptions }),
                });
                console.log(`Successfully updated transcriptions for asset ${args.assetId}`);
            }
        } catch (error) {
            console.error("Failed to fetch memories.ai transcriptions:", error);
        }
    },
}); 