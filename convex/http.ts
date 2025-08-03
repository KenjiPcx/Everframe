import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { chat } from "./chat";
import {
    corsRouter,
    DEFAULT_EXPOSED_HEADERS,
} from "convex-helpers/server/cors";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import { tigris } from "./tigris";
import { Id } from "./_generated/dataModel";

const http = httpRouter();

auth.addHttpRoutes(http);

const cors = corsRouter(http, {
    allowCredentials: true,
    allowedHeaders: ["Authorization", "Content-Type"],
    allowedOrigins: ["http://localhost:3001", "https://everframe.vercel.app/"],
});

// Chat endpoint for streaming responses
cors.route({
    path: "/chat",
    method: "POST",
    handler: chat,
    exposedHeaders: [...DEFAULT_EXPOSED_HEADERS, "Message-Id"],
});

// File upload endpoint for large files
cors.route({
    path: "/upload",
    method: "POST",
    handler: httpAction(async (ctx, request) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) {
            return new Response("Unauthorized", { status: 401 });
        }

        try {
            console.log("Upload request received");
            
            const formData = await request.formData();
            const file = formData.get("file") as File;
            const category = formData.get("category") as string;
            const projectId = formData.get("projectId") as string;
            const description = formData.get("description") as string;
            const generationPrompt = formData.get("generationPrompt") as string;
            const generationModel = formData.get("generationModel") as string;
            const generationParams = formData.get("generationParams") as string;

            if (!file) {
                return new Response("No file provided", { status: 400 });
            }

            console.log(`Processing upload: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`);

            // Convert file to blob
            const bytes = await file.arrayBuffer();
            const blob = new Blob([bytes], { type: file.type });

            // Upload to Tigris and get the key
            const key = await tigris.store(blob, {
                type: file.type,
                prefix: category || "upload",
                filename: file.name,
            });

            // Get the signed URL with maximum allowed expiration (7 days)
            const url = await tigris.getUrl(key);

            // If projectId is provided, store in assets table
            if (projectId && projectId !== "null" && projectId !== "undefined") {
                // Determine asset type from MIME type
                let assetType: "video" | "audio" | "image" | "text" | "other" = "other";
                if (file.type.startsWith("video/")) assetType = "video";
                else if (file.type.startsWith("audio/")) assetType = "audio";
                else if (file.type.startsWith("image/")) assetType = "image";
                else if (file.type.startsWith("text/")) assetType = "text";

                const metadata: any = {
                    size: bytes.byteLength,
                    mimeType: file.type,
                };

                // Include generation metadata if provided
                if (generationPrompt && generationPrompt !== "null") {
                    metadata.generationPrompt = generationPrompt;
                }
                if (generationModel && generationModel !== "null") {
                    metadata.generationModel = generationModel;
                }
                if (generationParams && generationParams !== "null") {
                    try {
                        metadata.generationParams = JSON.parse(generationParams);
                    } catch (e) {
                        // If parsing fails, store as string
                        metadata.generationParams = generationParams;
                    }
                }

                const assetId = await ctx.runMutation(api.assets.create, {
                    projectId: projectId as Id<"projects">,
                    name: file.name,
                    type: assetType,
                    url,
                    key,
                    category: category as "upload" | "artifact",
                    description: description || undefined,
                    metadata,
                });

                // Schedule automatic content analysis for uploaded visual assets
                if (category === "upload" && (assetType === "video" || assetType === "image")) {
                    await ctx.scheduler.runAfter(0, internal.assets.analyzeAsset, {
                        assetId,
                    });
                }

                // Automatically add the asset to the scene
                if (assetType === "video" || assetType === "audio" || assetType === "image") {
                    try {
                        const existingNodes = await ctx.runQuery(api.nodes.listByProject, { 
                            projectId: projectId as Id<"projects"> 
                        });
                        
                        let x = 400;
                        let y = 200;
                        
                        if (existingNodes.length > 0) {
                            const rightmostNode = existingNodes.reduce((rightmost: any, node: any) => 
                                node.position.x > rightmost.position.x ? node : rightmost
                            );
                            x = rightmostNode.position.x + 400;
                            y = rightmostNode.position.y;
                        }
                        
                        await ctx.runMutation(api.nodes.createFromAsset, {
                            projectId: projectId as Id<"projects">,
                            assetId,
                            assetType: assetType as "video" | "audio" | "image",
                            position: { x, y }
                        });
                        
                        console.log(`✅ Asset automatically added to scene at position (${x}, ${y})`);
                    } catch (error) {
                        console.error("Failed to add asset to scene:", error);
                    }
                }
            }

            return new Response(JSON.stringify({
                key,
                url,
                name: file.name,
                contentType: file.type,
            }), {
                status: 200,
                headers: {
                    "Content-Type": "application/json",
                },
            });

        } catch (error) {
            console.error("Upload error:", error);
            return new Response(JSON.stringify({
                error: error instanceof Error ? error.message : "Upload failed"
            }), {
                status: 500,
                headers: {
                    "Content-Type": "application/json",
                },
            });
        }
    }),
    exposedHeaders: [...DEFAULT_EXPOSED_HEADERS],
});

// memories.ai callback endpoint
http.route({
    path: "/memories-ai-callback",
    method: "POST",
    handler: httpAction(async (ctx, request) => {
        try {
            const body = await request.json();
            console.log("memories.ai callback received:", JSON.stringify(body, null, 2));
            
            // Extract video number and status from the callback - handle both formats
            const videoNo = body.videoNo || body.video_no;
            const status = body.status;
            const clientId = body.clientId;
            
            console.log(`Processing callback for videoNo: ${videoNo}, status: ${status}`);
            
            if (!videoNo) {
                console.error("Missing videoNo in callback body:", body);
                return new Response("Missing videoNo in callback", { status: 400 });
            }
            
            // Find the asset by memoriesAiVideoNo
            console.log(`Looking for asset with videoNo: ${videoNo}`);
            const asset = await ctx.runQuery(api.assets.getByMemoriesAiVideoNo, { videoNo });
            
            if (!asset) {
                console.error(`Asset not found for videoNo: ${videoNo}`);
                return new Response("Asset not found", { status: 404 });
            }
            
            console.log(`Found asset: ${asset._id} for videoNo: ${videoNo}`);
            
            // Update the asset to mark it as analyzed
            await ctx.runMutation(api.assets.markAsAnalyzed, { 
                assetId: asset._id 
            });
            console.log(`Marked asset ${asset._id} as analyzed`);
            
            // Fetch transcriptions directly (blocking)
            if (status === "PARSE" || status === "COMPLETED") {
                console.log(`Fetching transcriptions for videoNo: ${videoNo}`);
                
                const memoriesApiKey = process.env.MEMORIES_AI_API_KEY || "sk-4d5e24a5b462d9e5404c50098658ef0b";
                
                try {
                    // Fetch video transcriptions
                    console.log(`Fetching video transcriptions from: https://api.memories.ai/serve/api/video/get_video_transcription?video_no=${videoNo}`);
                    const videoTranscriptionResponse = await fetch(
                        `https://api.memories.ai/serve/api/video/get_video_transcription?video_no=${videoNo}`,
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
                        console.log(`Video transcription response:`, JSON.stringify(videoData, null, 2));
                        
                        if (videoData.success && videoData.data?.transcriptions) {
                            videoTranscriptions = videoData.data.transcriptions;
                            console.log(`Retrieved ${videoTranscriptions.length} video transcriptions`);
                        }
                    } else {
                        console.error(`Failed to fetch video transcriptions: ${videoTranscriptionResponse.status}`);
                        const errorText = await videoTranscriptionResponse.text();
                        console.error(`Error response:`, errorText);
                    }

                    // Fetch audio transcriptions
                    console.log(`Fetching audio transcriptions from: https://api.memories.ai/serve/api/video/get_audio_transcription?video_no=${videoNo}`);
                    const audioTranscriptionResponse = await fetch(
                        `https://api.memories.ai/serve/api/video/get_audio_transcription?video_no=${videoNo}`,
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
                        console.log(`Audio transcription response:`, JSON.stringify(audioData, null, 2));
                        
                        if (audioData.success && audioData.data?.transcriptions) {
                            audioTranscriptions = audioData.data.transcriptions;
                            console.log(`Retrieved ${audioTranscriptions.length} audio transcriptions`);
                        }
                    } else {
                        console.error(`Failed to fetch audio transcriptions: ${audioTranscriptionResponse.status}`);
                        const errorText = await audioTranscriptionResponse.text();
                        console.error(`Error response:`, errorText);
                    }

                    // Update asset with transcriptions if any were found
                    if (videoTranscriptions || audioTranscriptions) {
                        console.log(`Updating asset ${asset._id} with transcriptions`);
                        await ctx.runMutation(api.assets.updateTranscriptions, {
                            assetId: asset._id,
                            ...(videoTranscriptions && { videoTranscriptions }),
                            ...(audioTranscriptions && { audioTranscriptions }),
                        });
                        console.log(`Successfully updated transcriptions for asset ${asset._id}`);
                    } else {
                        console.log(`No transcriptions found for videoNo: ${videoNo}`);
                    }
                } catch (error) {
                    console.error("Failed to fetch transcriptions:", error);
                }
            }
            
            return new Response(JSON.stringify({ success: true }), {
                status: 200,
                headers: {
                    "Content-Type": "application/json",
                },
            });
        } catch (error) {
            console.error("memories.ai callback error:", error);
            return new Response(JSON.stringify({
                error: error instanceof Error ? error.message : "Callback processing failed"
            }), {
                status: 500,
                headers: {
                    "Content-Type": "application/json",
                },
            });
        }
    }),
});

export default http;
