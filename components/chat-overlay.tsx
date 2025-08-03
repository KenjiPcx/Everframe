"use client";

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useConvexAuth } from 'convex/react';
import { useAuthToken } from "@convex-dev/auth/react";
import { useChat } from '@ai-sdk/react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../convex/_generated/api';
import { EditorGraph } from './editor-graph';
import { Button } from './ui/button';
import { Sparkles, Plus } from 'lucide-react';
import { Attachment } from 'ai';
import { MultimodalInput } from './chat/multimodal-input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from './ui/select';
import { Id } from '@/convex/_generated/dataModel';
import { ProjectCreationModal } from './project-creation-modal';
import { Message, ThinkingMessage } from './chat/message';

export function ChatOverlay() {
    const { isAuthenticated, isLoading } = useConvexAuth();
    const router = useRouter();
    const token = useAuthToken();

    const [attachments, setAttachments] = useState<Array<Attachment>>([]);
    const [currentThreadId, setCurrentThreadId] = useState<string | undefined>();
    const [currentProjectId, setCurrentProjectId] = useState<Id<"projects"> | undefined>();
    const [isCreatingThread, setIsCreatingThread] = useState(false);
    const [isCreatingProject, setIsCreatingProject] = useState(false);
    const [selectedNode, setSelectedNode] = useState<string | null>(null);
    const [highlightedNodes, setHighlightedNodes] = useState<Set<string>>(new Set());

    const [showOnboarding, setShowOnboarding] = useState(false);
    const [isOnboardingMode, setIsOnboardingMode] = useState(false);
    const [showProjectModal, setShowProjectModal] = useState(false);

    // Ref for messages container to handle auto-scroll
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Convex mutations and queries  
    const createProject = useMutation(api.projects.create);
    const allProjects = useQuery(api.projects.list);
    // const currentProject = useQuery(
    //     api.projects.get,
    //     currentProjectId ? { id: currentProjectId as Id<"projects"> } : "skip"
    // );
    const createThread = useMutation(api.chat.createThread);
    const projectThreads = useQuery(
        api.threadMetadata?.getThreadsForProject,
        currentProjectId ? { projectId: currentProjectId as Id<"projects"> } : "skip"
    );

    useEffect(() => {
        // When the list of projects loads, decide what to do.
        if (allProjects !== undefined && !currentProjectId && !isCreatingProject) {
            if (allProjects.length > 0) {
                // If there are projects, select the latest one.
                setCurrentProjectId(allProjects[0]._id);
            }
            // If there are no projects, user will need to create one via the modal
        }
    }, [allProjects, currentProjectId, isCreatingProject]);

    // Remove this useEffect since we're not using active threads anymore

    // When project changes, select the most recent thread (first in list)
    useEffect(() => {
        if (currentProjectId && projectThreads && projectThreads.length > 0) {
            const mostRecentThread = projectThreads[0]; // threads are ordered by creation time

            // Only auto-select if no thread is currently selected
            if (mostRecentThread && !currentThreadId) {
                setCurrentThreadId(mostRecentThread.threadId);
            }
        }
    }, [currentProjectId, projectThreads]);

    // Check for first-time user and show onboarding
    useEffect(() => {
        if (isAuthenticated && currentThreadId) {
            const hasCompletedOnboarding = localStorage.getItem('foresight-onboarding-completed');
            if (!hasCompletedOnboarding) {
                setShowOnboarding(true);
                setIsOnboardingMode(true);
            }
        }
    }, [isAuthenticated, currentThreadId]);

    const handleOnboardingComplete = () => {
        localStorage.setItem('foresight-onboarding-completed', 'true');
        setShowOnboarding(false);
        setIsOnboardingMode(false);

        // Trigger initial onboarding conversation
        setTimeout(() => {
            append({
                role: 'user',
                content: 'Hi! I just completed the onboarding. Can you help me get started by asking me about my life to build my life graph?'
            });
        }, 500);
    };

    const { messages, input, setInput, handleSubmit, setMessages, append, status, stop } = useChat({
        id: currentThreadId,
        experimental_throttle: 100,
        sendExtraMessageFields: true,
        // The API endpoint must be declared in an env var
        api: process.env.NEXT_PUBLIC_CHAT_API!,
        experimental_prepareRequestBody: (body) => ({
            id: currentThreadId!,
            projectId: currentProjectId!,
            messages: body.messages,
            phase: isOnboardingMode ? 'onboarding' : 'normal', 
        }),
        headers: {
            Authorization: `Bearer ${token}`,
        },
        onToolCall: ({ toolCall }) => {
            console.log('onToolCall:', toolCall.toolName, toolCall.args);
            
            // Handle highlightNodes tool call
            if (toolCall.toolName === 'highlightNodes') {
                const args = toolCall.args as any;
                console.log('highlightNodes args:', args);
                
                // Note: The tool returns "highlightedNodes" but the parameter is "nodeIds"
                const nodeIds = args?.highlightedNodes || args?.nodeIds;
                if (nodeIds && Array.isArray(nodeIds)) {
                    const duration = (args.duration || 5) * 1000; // Convert to milliseconds
                    const color = args.color || 'yellow';
                    
                    console.log(`Highlighting ${nodeIds.length} nodes for ${duration}ms with color ${color}`);
                    
                    // Set highlighted nodes
                    setHighlightedNodes(new Set(nodeIds));
                    
                    // Clear highlights after duration
                    setTimeout(() => {
                        console.log('Clearing highlights');
                        setHighlightedNodes(new Set());
                    }, duration);
                }
            }
            
            // Handle updateNodePositions tool call
            if (toolCall.toolName === 'updateNodePositions') {
                const args = toolCall.args as any;
                console.log('updateNodePositions args:', args);
                
                // The tool updates positions on the backend
                // We might want to trigger a refresh or show feedback
                if (args?.nodePositions && Array.isArray(args.nodePositions)) {
                    console.log(`Updated positions for ${args.nodePositions.length} nodes`);
                    // Frontend will automatically update through Convex reactivity
                }
            }
            
            // Handle createStickyNote tool call
            if (toolCall.toolName === 'createStickyNote') {
                const args = toolCall.args as any;
                console.log('createStickyNote args:', args);
                
                // The tool creates a sticky note on the backend
                if (args?.noteId) {
                    console.log(`Created sticky note: ${args.noteId}`);
                }
            }
        },
    });

    const handleCreateNewProject = async (projectData: { name: string; description: string; status: string }) => {
        setIsCreatingProject(true);
        try {
            // Create new project with proper status type
            const newProjectId = await createProject({
                name: projectData.name,
                description: projectData.description,
                status: "draft" as const,
            });

            // Create thread for the project
            const { threadId: newThreadId } = await createThread({ projectId: newProjectId });

            setCurrentProjectId(newProjectId);
            setCurrentThreadId(newThreadId);
            // useChat will re-initialize with the new threadId
        } finally {
            setIsCreatingProject(false);
        }
    };

    const handleCreateNewThread = async () => {
        if (!currentProjectId) return;

        setIsCreatingThread(true);
        try {
            // Create new thread
            const { threadId: newThreadId } = await createThread({ projectId: currentProjectId as Id<"projects"> });
            setCurrentThreadId(newThreadId);
            // useChat will re-initialize with the new threadId
        } finally {
            setIsCreatingThread(false);
        }
    };

    const lastMessage = messages.length > 0 ? messages[messages.length - 1] : undefined;

    // Handle node selection from graph
    const handleNodeSelect = useCallback((nodeId: string) => {
        setSelectedNode(nodeId);
        setHighlightedNodes(new Set([nodeId]));
    }, []);

    // Auto-scroll to bottom when new messages arrive
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen text-white">
                <div className="text-gray-400">Loading video editor...</div>
            </div>
        );
    }

    // If no projects exist, show create project message
    if (allProjects !== undefined && allProjects.length === 0) {
        return (
            <div className="h-dvh w-full relative flex items-center justify-center">
                <div className="text-center space-y-6">
                    <div className="flex items-center justify-center gap-3 mb-8">
                        <Sparkles className="h-12 w-12 text-blue-400" />
                        <h1 className="text-4xl font-bold text-white">Video Cursor</h1>
                    </div>
                    <p className="text-xl text-gray-300 max-w-md">
                        Welcome! Create your first video project to get started.
                    </p>
                    <Button
                        onClick={() => setShowProjectModal(true)}
                        disabled={isCreatingProject}
                        className="bg-green-600 hover:bg-green-700 text-white"
                    >
                        {isCreatingProject ? 'Creating...' : 'Create New Project'}
                    </Button>
                </div>

                {/* Project Creation Modal */}
                <ProjectCreationModal
                    open={showProjectModal}
                    onOpenChange={setShowProjectModal}
                    onCreateProject={handleCreateNewProject}
                    isCreating={isCreatingProject}
                />
            </div>
        );
    }

    if (!currentThreadId || !currentProjectId) {
        return (
            <div className="flex items-center justify-center min-h-screen text-white">
                <div className="text-gray-400">Loading video editor...</div>
            </div>
        );
    }

    // Authentication check
    if (!isAuthenticated) {
        return (
            <div className="min-h-screen text-white flex items-center justify-center">
                <div className="text-center space-y-6">
                    <div className="flex items-center justify-center gap-3 mb-8">
                        <Sparkles className="h-12 w-12 text-blue-400" />
                        <h1 className="text-4xl font-bold">Video Cursor</h1>
                    </div>
                    <p className="text-xl text-gray-300 max-w-md">
                        AI-powered video editing and creation
                    </p>
                    <Button
                        onClick={() => router.push("/signin")}
                        className="bg-green-600 hover:bg-green-700 text-white"
                    >
                        Sign In to Continue
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="h-dvh w-full flex">
            {/* Center - Editor */}
            <div className="flex-1 relative">
                {/* Project Selector - stays in top left */}
                <div className="absolute top-4 left-4 z-20">
                    <div className="flex items-center gap-2">
                        {/* Project Selector */}
                        <Select
                            value={currentProjectId}
                            onValueChange={(value) => setCurrentProjectId(value as Id<"projects">)}
                        >
                            <SelectTrigger className="w-[200px] bg-background/80 dark:bg-zinc-900/80 backdrop-blur-lg border-white/10">
                                <SelectValue placeholder="Select a project..." />
                            </SelectTrigger>
                            <SelectContent>
                                {allProjects?.map((project) => (
                                    <SelectItem key={project._id} value={project._id}>
                                        <div className="flex flex-col">
                                            <span>{project.name}</span>
                                            <span className="text-xs text-muted-foreground">
                                                {new Date(project._creationTime).toLocaleDateString('en-US', {
                                                    month: 'short',
                                                    day: 'numeric',
                                                    hour: '2-digit',
                                                    minute: '2-digit'
                                                })}
                                            </span>
                                        </div>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {/* New Project Button */}
                        <Button
                            size="icon"
                            variant="outline"
                            onClick={() => setShowProjectModal(true)}
                            disabled={isCreatingProject}
                            className="bg-background/80 dark:bg-zinc-900/80 backdrop-blur-lg border-white/10"
                            title="New Project"
                        >
                            <Plus className="h-4 w-4" />
                        </Button>
                    </div>
                </div>

                {/* Editor Graph */}
                <EditorGraph
                    threadId={currentThreadId}
                    projectId={currentProjectId}
                    onNodeSelect={handleNodeSelect}
                    highlightedNodes={highlightedNodes}
                    selectedNode={selectedNode}
                />
            </div>

            {/* Right side - Chat Panel */}
            <div className="w-[300px] border-l border-zinc-800 bg-zinc-900/50 backdrop-blur-sm flex flex-col">
                {/* Chat Header with Thread Selector */}
                <div className="p-4 border-b border-zinc-800">
                    <div className="flex items-center gap-2">
                        {/* Thread Selector */}
                        <Select
                            value={currentThreadId}
                            onValueChange={(value) => {
                                setCurrentThreadId(value);
                            }}
                        >
                            <SelectTrigger className="flex-1 bg-zinc-800/50 border-zinc-700">
                                <SelectValue placeholder="Select a thread..." />
                            </SelectTrigger>
                            <SelectContent>
                                {projectThreads?.map((threadMeta) => (
                                    <SelectItem key={threadMeta._id} value={threadMeta.threadId}>
                                        <div className="flex flex-col">
                                            <span>
                                                {threadMeta.title || `Thread ${threadMeta.threadId.slice(-4)}`}
                                            </span>
                                            <span className="text-xs text-muted-foreground">
                                                {new Date(threadMeta._creationTime).toLocaleDateString('en-US', {
                                                    month: 'short',
                                                    day: 'numeric',
                                                    hour: '2-digit',
                                                    minute: '2-digit'
                                                })}
                                            </span>
                                        </div>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {/* New Thread Button */}
                        <Button
                            size="icon"
                            variant="outline"
                            onClick={handleCreateNewThread}
                            disabled={isCreatingThread || !currentProjectId}
                            className="bg-zinc-800/50 border-zinc-700"
                            title="New Thread"
                        >
                            <Plus className="h-4 w-4" />
                        </Button>
                    </div>
                </div>

                {/* Messages Area */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {messages.map((message) => (
                        <div key={message.id}>
                            <Message
                                message={message}
                                isLoading={false}
                                isLatestMessage={message.id === lastMessage?.id}
                            />
                        </div>
                    ))}
                    {status === 'submitted' && messages.length > 0 && messages[messages.length - 1].role === 'user' && (
                        <ThinkingMessage />
                    )}
                    <div ref={messagesEndRef} />
                </div>

                {/* Chat Input */}
                <div className="p-4 border-t border-zinc-800">
                    <MultimodalInput
                        chatId={currentThreadId!}
                        projectId={currentProjectId!}
                        input={input}
                        setInput={setInput}
                        handleSubmit={handleSubmit}
                        messages={messages}
                        setMessages={setMessages}
                        append={append}
                        status={status}
                        stop={stop}
                        attachments={attachments}
                        setAttachments={setAttachments}
                        selectedVisibilityType="private"
                    />
                </div>
            </div>

            {/* Project Creation Modal */}
            <ProjectCreationModal
                open={showProjectModal}
                onOpenChange={setShowProjectModal}
                onCreateProject={handleCreateNewProject}
                isCreating={isCreatingProject}
            />
        </div>
    );
} 