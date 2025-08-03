import { v } from "convex/values";
import { mutation, httpAction, query, action, internalMutation, ActionCtx } from "./_generated/server";
import { api, components } from "./_generated/api";
import { videoEditingAgent } from "./agents";
import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator } from "convex/server";
import { createTool, vStreamArgs } from "@convex-dev/agent";
import { Attachment, UIMessage } from "ai";
import { vAttachment } from "./validators";
import { Doc, Id } from "./_generated/dataModel";
import dedent from "dedent";
import { createDraftScene, generateImageWithRunway, generateCharacterControlVideo, generateVideoWithHailuo, generateVoiceNarration, generateImageWithFlux, searchVoiceModels, applyCompositionFilter, placeAssetOnTimeline, modifyTimelineAsset, extractInterestingSegments, splitVideoAsset, removeBackground, ToolCtx, reorderTimelineAssets, linkNodes, unlinkNodes, unlinkAllFromNode, highlightNodes, updateNodePositions, createStickyNote, viewGoals, createQuest, viewQuests, updateQuestProgress, generateDailyReport, generateVideoComposition } from "./agentTools";

// Create a new thread
export const createThread = mutation({
    args: {
        projectId: v.id("projects"),
    },
    returns: v.object({ threadId: v.string() }),
    handler: async (ctx, { projectId }): Promise<{ threadId: string }> => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        // Create thread with user association
        const { threadId } = await videoEditingAgent.createThread(ctx, {
            userId: userId,
        });

        // Link thread to project
        await ctx.runMutation(api.threadMetadata.linkThreadToProject, {
            projectId,
            threadId,
            title: "New Thread"
        });

        return { threadId };
    },
});

export const getLatestThread = query({
    args: {},
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const threads = await ctx.runQuery(components.agent.threads.listThreadsByUserId, { userId });
        if (threads.page.length === 0) {
            return undefined;
        }
        return threads.page[0]._id;
    },
});

// Utility function to convert attachments schema to content format
export const convertAttachmentsToContent = (
    attachments: Attachment[] | undefined,
    prompt: string | undefined
): Array<
    | { type: "text"; text: string }
    | { type: "image"; image: string; mimeType?: string }
    | { type: "file"; data: string; filename?: string; mimeType: string }
> => {
    const content: Array<
        | { type: "text"; text: string }
        | { type: "image"; image: string; mimeType?: string }
        | { type: "file"; data: string; filename?: string; mimeType: string }
    > = [];

    // Add attachments first
    if (attachments && attachments.length > 0) {
        for (const attachment of attachments) {
            // Check if it's an image based on contentType
            if (attachment.contentType?.startsWith('image/')) {
                content.push({
                    type: "image",
                    image: attachment.url,
                    mimeType: attachment.contentType,
                });
            } else if (attachment.contentType) {
                // For non-image files, add them as file attachments
                content.push({
                    type: "file",
                    data: attachment.url,
                    filename: attachment.name,
                    mimeType: attachment.contentType,
                });
            }
            // For attachments without contentType, skip or add as text reference
        }
    }

    // Add the text prompt
    if (prompt) {
        content.push({
            type: "text",
            text: prompt,
        });
    }

    return content;
}

type ChatRequest = {
    messages: UIMessage[],
    threadId: string,
    projectId: string,
    attachments: Array<Attachment>
}

// Removed timeline path derivation - no longer needed

// Helper function to gather all editor context for the AI
async function gatherEditorContext(ctx: ActionCtx, projectId: string) {
    const projectIdTyped = projectId as Id<"projects">;

    // Gather all editor data
    const [nodes, edges, assets] = await Promise.all([
        ctx.runQuery(api.nodes.listByProject, { projectId: projectIdTyped }),
        ctx.runQuery(api.edges.listByProject, { projectId: projectIdTyped }),
        ctx.runQuery(api.assets.listByProject, { projectId: projectIdTyped })
    ]);

    // Create a map of assets by ID for quick lookup
    const assetsMap = new Map<string, Doc<"assets">>();
    assets.forEach(asset => {
        assetsMap.set(asset._id, asset);
    });

    // Format nodes with their associated content in XML-like structure
    const nodesWithContent = nodes.map((node: Doc<"nodes">) => {
        const position = `x="${node.position.x}" y="${node.position.y}"`;
        const title = node.data?.title || node.data?.name || `${node.type} node`;
        
        let nodeContent = `<node id="${node._id}" type="${node.type}" ${position} title="${title}">`;
        
        // Add node description if available
        if (node.data?.description) {
            nodeContent += `\n  <description>${node.data.description}</description>`;
        }

        // If node has an associated asset, include all asset details
        if (node.data?.assetId && assetsMap.has(node.data.assetId)) {
            const asset = assetsMap.get(node.data.assetId)!;
            
            nodeContent += `\n  <asset id="${asset._id}" name="${asset.name}" type="${asset.type}">`;
            
            // Asset metadata
            if (asset.metadata) {
                nodeContent += `\n    <metadata>`;
                if (asset.metadata.duration) nodeContent += `\n      <duration>${asset.metadata.duration.toFixed(1)}s</duration>`;
                if (asset.metadata.width && asset.metadata.height) {
                    nodeContent += `\n      <dimensions>${asset.metadata.width}x${asset.metadata.height}</dimensions>`;
                }
                if (asset.metadata.size) {
                    nodeContent += `\n      <size>${(asset.metadata.size / (1024 * 1024)).toFixed(1)}MB</size>`;
                }
                if (asset.metadata.trimStart !== undefined && asset.metadata.trimEnd !== undefined) {
                    nodeContent += `\n      <trim start="${asset.metadata.trimStart}" end="${asset.metadata.trimEnd}" />`;
                }
                nodeContent += `\n    </metadata>`;
            }

            // Asset description
            if (asset.description) {
                nodeContent += `\n    <assetDescription>${asset.description}</assetDescription>`;
            }

            // Video transcriptions
            if (asset.videoTranscriptions && asset.videoTranscriptions.length > 0) {
                nodeContent += `\n    <videoTranscriptions count="${asset.videoTranscriptions.length}">`;
                asset.videoTranscriptions.forEach((trans: any, idx: number) => {
                    nodeContent += `\n      <segment index="${idx}" start="${trans.startTime}" end="${trans.endTime}">${trans.content}</segment>`;
                });
                nodeContent += `\n    </videoTranscriptions>`;
            }

            // Audio transcriptions
            if (asset.audioTranscriptions && asset.audioTranscriptions.length > 0) {
                nodeContent += `\n    <audioTranscriptions count="${asset.audioTranscriptions.length}">`;
                asset.audioTranscriptions.forEach((trans: any, idx: number) => {
                    nodeContent += `\n      <segment index="${idx}" start="${trans.startTime}" end="${trans.endTime}">${trans.content}</segment>`;
                });
                nodeContent += `\n    </audioTranscriptions>`;
            }

            // URL
            if (asset.url) {
                nodeContent += `\n    <url>${asset.url}</url>`;
            }

            nodeContent += `\n  </asset>`;
        }

        // For draft nodes, include the JSON prompt data if available
        if (node.type === 'draft' && node.data?.jsonPrompt) {
            nodeContent += `\n  <sceneDetails>`;
            const prompt = node.data.jsonPrompt;
            if (prompt.shot) {
                nodeContent += `\n    <shot>`;
                nodeContent += `\n      <composition>${prompt.shot.composition}</composition>`;
                nodeContent += `\n      <lens>${prompt.shot.lens}</lens>`;
                nodeContent += `\n      <frameRate>${prompt.shot.frame_rate}</frameRate>`;
                nodeContent += `\n      <cameraMovement>${prompt.shot.camera_movement}</cameraMovement>`;
                nodeContent += `\n    </shot>`;
            }
            if (prompt.subject) {
                nodeContent += `\n    <subject>`;
                nodeContent += `\n      <description>${prompt.subject.description}</description>`;
                if (prompt.subject.props) nodeContent += `\n      <props>${prompt.subject.props}</props>`;
                nodeContent += `\n    </subject>`;
            }
            if (prompt.scene) {
                nodeContent += `\n    <scene>`;
                nodeContent += `\n      <location>${prompt.scene.location}</location>`;
                nodeContent += `\n      <timeOfDay>${prompt.scene.time_of_day}</timeOfDay>`;
                nodeContent += `\n      <environment>${prompt.scene.environment}</environment>`;
                nodeContent += `\n    </scene>`;
            }
            nodeContent += `\n  </sceneDetails>`;
        }

        nodeContent += `\n</node>`;
        return nodeContent;
    }).join('\n\n');

    // Format edges
    const edgesXml = edges.map(edge =>
        `<edge from="${edge.sourceNodeId}" to="${edge.targetNodeId}" />`
    ).join('\n');

    // Find orphaned assets (not associated with any node)
    const nodeAssetIds = new Set(nodes.filter(n => n.data?.assetId).map(n => n.data.assetId));
    const orphanedAssets = assets.filter(asset => !nodeAssetIds.has(asset._id));
    
    let orphanedAssetsXml = '';
    if (orphanedAssets.length > 0) {
        orphanedAssetsXml = orphanedAssets.map(asset => {
            let assetXml = `<orphanedAsset id="${asset._id}" name="${asset.name}" type="${asset.type}">`;
            if (asset.description) {
                assetXml += `\n  <description>${asset.description}</description>`;
            }
            if (asset.metadata?.duration) {
                assetXml += `\n  <duration>${asset.metadata.duration.toFixed(1)}s</duration>`;
            }
            assetXml += `\n</orphanedAsset>`;
            return assetXml;
        }).join('\n');
    }

    return `
=== EDITOR CONTEXT ===

<projectGraph>
  <nodes count="${nodes.length}">
${nodesWithContent}
  </nodes>

  <edges count="${edges.length}">
${edgesXml || '    <!-- No connections -->'}
  </edges>

${orphanedAssets.length > 0 ? `  <orphanedAssets count="${orphanedAssets.length}">
${orphanedAssetsXml}
  </orphanedAssets>` : ''}
</projectGraph>
`;
}

// Send a message and get streaming response  
export const chat = httpAction(async (ctx, request) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const { messages, threadId, projectId, attachments } = await request.json() as ChatRequest;

    // Gather complete editor context
    const editorContext = await gatherEditorContext(ctx, projectId);

    // Continue the thread with the agent
    const { thread } = await videoEditingAgent.continueThread(ctx, {
        threadId,
        userId
    });

    const systemPrompt = dedent`
        # Role
        You are an assistant that helps users analyze their daily videos and help them achieve their goals through a productivity tracking system.
        
        # Instructions
        You have a canvas of users videos and other assets, you have skills to help users form patterns between their behaviors and their goals.
        You can make videos, edit videos, stitch videos, and more, these can be done for example to create a day in the life, a roast, a productivity review, a narration, anything creative you like.
        You can help the user manage the canvas with tools to rearrange the nodes, highlight nodes, create sticky notes, and more.
        
        ## Productivity Tracking
        - Use viewGoals and viewQuests to understand user's current objectives
        - When users upload daily footage, analyze it for quest-related activities
        - Use updateQuestProgress to track progress based on video evidence
        - Create new quests that are SMART (Specific, Measurable, Achievable, Relevant, Time-bound)
        - Help users identify patterns between their daily activities and goal achievement
        - Use generateDailyReport to create comprehensive daily productivity reports
        - Daily reports analyze video footage, quest progress, and provide actionable insights
        
        When creating videos, you should first plan the scene, confirm with the user, draft the scripts, generate the voices and then find timestamps of different videos to stitch them together.
        You also have a productivity mode where you help users keep track of their daily habits and progress
        
        # Context
        You are given the following context:
        - Current Project ID: ${projectId}
        - Assets uploaded and a description of the assets or with their summary:
        ${JSON.stringify(attachments)}
        
        ${editorContext}
        
        - The user's message below

        Using these context, you should comply with the user's request.
    `

    console.log("Kenji", systemPrompt);

    const toolProps: ToolCtx = {
        ctx,
        threadId,
        userId,
        projectId: projectId as Id<"projects">,
    }

    // Stream the response
    const result = await thread.streamText({
        system: systemPrompt,
        messages: messages,
        maxSteps: 20,
        tools: {
            // createDraftScene: createDraftScene(toolProps),
            generateImageWithRunway: generateImageWithRunway(toolProps),
            generateCharacterControlVideo: generateCharacterControlVideo(toolProps),
            generateVideoWithHailuo: generateVideoWithHailuo(toolProps),
            generateVoiceNarration: generateVoiceNarration(toolProps),
            generateImageWithFlux: generateImageWithFlux(toolProps),
            searchVoiceModels: searchVoiceModels(toolProps),
            // applyCompositionFilter: applyCompositionFilter(toolProps),
            // placeAssetOnTimeline: placeAssetOnTimeline(toolProps),
            // modifyTimelineAsset: modifyTimelineAsset(toolProps),
            // extractInterestingSegments: extractInterestingSegments(toolProps),
            // splitVideoAsset: splitVideoAsset(toolProps),
            // removeBackground: removeBackground(toolProps),
            // reorderTimelineAssets: reorderTimelineAssets(toolProps),
            // linkNodes: linkNodes(toolProps),
            // unlinkNodes: unlinkNodes(toolProps),
            // unlinkAllFromNode: unlinkAllFromNode(toolProps),
            highlightNodes: highlightNodes(toolProps),
            updateNodePositions: updateNodePositions(toolProps),
            createStickyNote: createStickyNote(toolProps),
            viewGoals: viewGoals(toolProps),
            createQuest: createQuest(toolProps),
            viewQuests: viewQuests(toolProps),
            updateQuestProgress: updateQuestProgress(toolProps),
            generateDailyReport: generateDailyReport(toolProps),
            generateVideoComposition: generateVideoComposition(toolProps),
        },
        toolCallStreaming: true,
        toolChoice: "auto",
    }, {
        contextOptions: {
            excludeToolMessages: true,
            searchOtherThreads: true,
            recentMessages: 100,
        }
    });

    const response = result.toDataStreamResponse();
    response.headers.set("Message-Id", result.messageId);
    return response;
});


export const saveAttachmentsToProjectContext = internalMutation({
    args: {
        projectId: v.id("projects"),
        attachments: v.array(vAttachment),
    },
    handler: async (ctx, { projectId, attachments }) => {
        const project = await ctx.db.get(projectId);
        if (!project) throw new Error("Project not found");

        const newAttachments = [...(project.context?.attachments || []), ...attachments];
        await ctx.db.patch(projectId, { context: { attachments: newAttachments } });
    },
});


export const deleteThread = action({
    args: { threadId: v.string() },
    handler: async (ctx, { threadId }) => {
        // Delete the thread and all its messages
        await ctx.runAction(components.agent.threads.deleteAllForThreadIdSync, { threadId });
        return { success: true };
    },
});

/**
 * Query & subscribe to messages & threads
 */
export const listThreadMessages = query({
    args: {
        // These arguments are required:
        threadId: v.string(),
        paginationOpts: paginationOptsValidator, // Used to paginate the messages.
        streamArgs: vStreamArgs, // Used to stream messages.
    },
    handler: async (ctx, args) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const { threadId, paginationOpts, streamArgs } = args;
        const streams = await videoEditingAgent.syncStreams(ctx, { threadId, streamArgs });
        // Here you could filter out / modify the stream of deltas / filter out
        // deltas.

        const paginated = await videoEditingAgent.listMessages(ctx, {
            threadId,
            paginationOpts,
        });
        // Here you could filter out metadata that you don't want from any optional
        // fields on the messages.
        // You can also join data onto the messages. They need only extend the
        // MessageDoc type.
        // { ...messages, page: messages.page.map(...)}

        return {
            ...paginated,
            streams,
            // ... you can return other metadata here too.
            // note: this function will be called with various permutations of delta
            // and message args, so returning derived data .
        };
    },
});


export const getMessages = query({
    args: { threadId: v.string(), paginationOpts: paginationOptsValidator },
    handler: async (ctx, { threadId, paginationOpts }) => {

        const messages = await ctx.runQuery(components.agent.messages.listMessagesByThreadId, {
            threadId,
            paginationOpts,
            excludeToolMessages: false,
            order: "asc",
        });
        return messages;

    },
});

export const getInProgressMessages = query({
    args: { threadId: v.string() },
    handler: async (ctx, { threadId }) => {
        const { page } = await ctx.runQuery(
            components.agent.messages.listMessagesByThreadId,
            {
                threadId, statuses: ["pending"],
                order: "asc",
            },
        );
        return page;
    },
});

export const getThreads = query({
    args: {},
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (!userId) throw new Error("Not authenticated");

        const threads = await ctx.runQuery(components.agent.threads.listThreadsByUserId, { userId });
        return threads;
    },
}); 