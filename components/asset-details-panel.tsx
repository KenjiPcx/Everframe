import React, { useRef, useEffect, useState } from 'react';
import { X, Video, Image, Clock, FileText, Download, Maximize, Brain, Play, CheckCircle, AlertCircle, Loader2, AudioLines, Eye } from 'lucide-react';
import { Button } from './ui/button';
import { useAction, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { ScrollArea } from './ui/scroll-area';
import { cn } from '@/lib/utils';

interface AssetDetailsPanelProps {
    isOpen: boolean;
    onClose: () => void;
    assetId: Id<"assets">;
}

export function AssetDetailsPanel({ isOpen, onClose, assetId }: AssetDetailsPanelProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [selectedTranscriptionTab, setSelectedTranscriptionTab] = useState<'video' | 'audio'>('video');
    const triggerAnalysis = useAction(api.upload.triggerAssetAnalysis);

    // Fetch asset data reactively from database
    const assetData = useQuery(api.assets.get, { id: assetId });

    const isVideo = assetData?.type === 'video';
    const isAudio = assetData?.type === 'audio';
    const hasAnalysis = assetData?.analyzed || assetData?.metadata?.analysis?.analyzedAt;
    const hasVideoTranscriptions = assetData?.videoTranscriptions && assetData.videoTranscriptions.length > 0;
    const hasAudioTranscriptions = assetData?.audioTranscriptions && assetData.audioTranscriptions.length > 0;
    
    // Check if analysis is currently in progress
    const isAnalysisInProgress = assetData && !assetData.analyzed && (assetData.memoriesAiVideoNo || (assetData.type === 'video' && !hasAnalysis));

    // Manual analysis trigger
    const handleAnalyze = async () => {
        try {
            setIsAnalyzing(true);
            await triggerAnalysis({ assetId });
            console.log('Analysis triggered for asset:', assetData?.name);
        } catch (error) {
            console.error('Failed to trigger analysis:', error);
            setIsAnalyzing(false);
        }
    };

    // Keyboard shortcuts for video playback
    useEffect(() => {
        if (!isOpen || !assetData || assetData.type !== 'video') return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (!videoRef.current) return;

            switch (e.key) {
                case ' ':
                case 'k':
                    e.preventDefault();
                    if (videoRef.current.paused) {
                        videoRef.current.play();
                    } else {
                        videoRef.current.pause();
                    }
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    videoRef.current.currentTime = Math.min(videoRef.current.duration, videoRef.current.currentTime + 10);
                    break;
                case 'f':
                    e.preventDefault();
                    if (videoRef.current.requestFullscreen) {
                        videoRef.current.requestFullscreen();
                    }
                    break;
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, assetData?.type]);

    const formatDuration = (duration?: number) => {
        if (!duration) return 'Unknown';
        const minutes = Math.floor(duration / 60);
        const seconds = Math.floor(duration % 60);
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    };

    const formatFileSize = (size?: number) => {
        if (!size) return 'Unknown';
        const mb = size / (1024 * 1024);
        if (mb < 1) {
            const kb = size / 1024;
            return `${kb.toFixed(1)} KB`;
        }
        return `${mb.toFixed(2)} MB`;
    };

    const handleDownload = () => {
        if (!assetData) return;
        const link = document.createElement('a');
        link.href = assetData!.url;
        link.download = assetData!.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleFullscreen = () => {
        if (videoRef.current && videoRef.current.requestFullscreen) {
            videoRef.current.requestFullscreen();
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50">
            {!assetData ? (
                <div className="bg-zinc-900 rounded-xl shadow-2xl mx-4 p-8 border border-zinc-800">
                    <div className="flex items-center justify-center text-zinc-300">
                        <Loader2 className="h-6 w-6 animate-spin mr-2" />
                        <span>Loading asset...</span>
                    </div>
                </div>
            ) : (
                <div className={cn(
                    "bg-zinc-900 rounded-xl shadow-2xl mx-4 max-h-[90vh] overflow-hidden border border-zinc-800",
                    isVideo ? 'max-w-5xl w-full' : 'max-w-3xl w-full'
                )}>
                    {/* Header */}
                    <div className="flex items-center justify-between p-4 border-b border-zinc-800">
                        <div className="flex items-center gap-3">
                            {isVideo ? (
                                <Video className="h-6 w-6 text-blue-400" />
                            ) : isAudio ? (
                                <AudioLines className="h-6 w-6 text-green-400" />
                            ) : (
                                <Image className="h-6 w-6 text-purple-400" />
                            )}
                            <h2 className="text-xl font-semibold text-zinc-100 truncate">
                                {assetData!.name}
                            </h2>
                        </div>
                        <div className="flex items-center gap-2">
                            {isVideo && (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={handleFullscreen}
                                    className="text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                                    title="Fullscreen (F)"
                                >
                                    <Maximize className="h-5 w-5" />
                                </Button>
                            )}
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onClose}
                                className="text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                            >
                                <X className="h-5 w-5" />
                            </Button>
                        </div>
                    </div>

                    {/* Content */}
                    <ScrollArea className="h-[calc(90vh-140px)]">
                        <div className="p-6 space-y-6">
                            {/* Preview */}
                            <div className="space-y-3">
                                <h3 className="text-lg font-medium text-zinc-100">Preview</h3>
                                <div className={cn(
                                    "rounded-lg overflow-hidden",
                                    isVideo ? 'bg-black' : isAudio ? 'bg-zinc-900' : 'bg-zinc-800'
                                )}>
                                    {isVideo ? (
                                        <video
                                            ref={videoRef}
                                            src={assetData!.url}
                                            controls
                                            className="w-full max-h-[500px] object-contain"
                                            preload="metadata"
                                        />
                                    ) : isAudio ? (
                                        <div className="p-8 flex flex-col items-center gap-4">
                                            <AudioLines className="h-16 w-16 text-green-400" />
                                            <audio
                                                src={assetData!.url}
                                                controls
                                                className="w-full max-w-md"
                                                preload="metadata"
                                            />
                                        </div>
                                    ) : (
                                        <img
                                            src={assetData!.url}
                                            alt={assetData!.name}
                                            className="w-full max-h-96 object-contain"
                                        />
                                    )}
                                </div>
                                {isVideo && (
                                    <div className="text-sm text-zinc-500 text-center space-y-1">
                                        <p>Keyboard shortcuts: Space/K (play/pause), ← → (seek), F (fullscreen)</p>
                                    </div>
                                )}
                            </div>

                            {/* Metadata */}
                            <div className="space-y-3">
                                <h3 className="text-lg font-medium text-zinc-100">Details</h3>
                                <div className="grid grid-cols-2 gap-4 text-sm">
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <FileText className="h-4 w-4 text-zinc-500" />
                                            <span className="font-medium text-zinc-300">Type:</span>
                                            <span className="text-zinc-400">{assetData!.metadata?.mimeType || 'Unknown'}</span>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <span className="font-medium text-zinc-300">Size:</span>
                                            <span className="text-zinc-400">{formatFileSize(assetData!.metadata?.size)}</span>
                                        </div>

                                        {assetData!.metadata?.width && assetData!.metadata?.height && (
                                            <div className="flex items-center gap-2">
                                                <span className="font-medium text-zinc-300">Dimensions:</span>
                                                <span className="text-zinc-400">
                                                    {assetData!.metadata.width} × {assetData!.metadata.height}px
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-2">
                                        {assetData!.type === 'video' && assetData!.metadata?.duration && (
                                            <div className="flex items-center gap-2">
                                                <Clock className="h-4 w-4 text-zinc-500" />
                                                <span className="font-medium text-zinc-300">Duration:</span>
                                                <span className="text-zinc-400">{formatDuration(assetData!.metadata.duration)}</span>
                                            </div>
                                        )}

                                        <div className="flex items-center gap-2">
                                            <span className="font-medium text-zinc-300">Asset ID:</span>
                                            <span className="text-zinc-500 font-mono text-xs">{assetData!._id}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Analysis Status */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-lg font-medium text-zinc-100 flex items-center gap-2">
                                        <Brain className="h-5 w-5 text-purple-400" />
                                        AI Analysis
                                    </h3>
                                    {!hasAnalysis && (isVideo || assetData?.type === 'image') && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={handleAnalyze}
                                            disabled={isAnalyzing || !!isAnalysisInProgress}
                                            className="flex items-center gap-2 border-zinc-700 hover:bg-zinc-800 text-zinc-300"
                                        >
                                            {(isAnalyzing || isAnalysisInProgress) ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <Play className="h-4 w-4" />
                                            )}
                                            {(isAnalyzing || isAnalysisInProgress) ? 'Analyzing...' : 'Analyze'}
                                        </Button>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-4 text-sm">
                                    {/* Visual Analysis Status */}
                                    <div className="flex items-start gap-3 p-3 bg-zinc-800/50 rounded-lg border border-zinc-700">
                                        {hasAnalysis ? (
                                            <CheckCircle className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                                        ) : (
                                            <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
                                        )}
                                        <div className="flex-1">
                                            <div className="font-medium text-zinc-100">
                                                Visual Content Analysis
                                            </div>
                                            {hasAnalysis ? (
                                                <div className="space-y-2 mt-2">
                                                    <div className="text-zinc-400">
                                                        <span className="font-medium">Status:</span> Analysis complete
                                                    </div>
                                                    {assetData!.metadata?.analysis?.quickSummary && (
                                                        <div className="text-zinc-400">
                                                            <span className="font-medium">Summary:</span>{' '}
                                                            {assetData!.metadata.analysis.quickSummary}
                                                        </div>
                                                    )}
                                                    {assetData!.metadata?.analysis?.detailedSummary && (
                                                        <div className="text-zinc-400 text-xs bg-zinc-900 p-2 rounded border border-zinc-700 max-h-20 overflow-y-auto">
                                                            <span className="font-medium">Detailed:</span>{' '}
                                                            {assetData!.metadata.analysis.detailedSummary}
                                                        </div>
                                                    )}
                                                    <div className="text-xs text-zinc-500">
                                                        Analyzed {assetData!.metadata?.analysis?.analyzedAt ? 
                                                            new Date(assetData!.metadata.analysis.analyzedAt).toLocaleString() : 
                                                            'recently'}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="text-zinc-400 mt-1">
                                                    {(isAnalyzing || isAnalysisInProgress) ? 'AI is analyzing visual content...' : 'Click "Analyze" to enable AI understanding of this asset'}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Transcriptions for Videos and Audio */}
                                    {(isVideo || isAudio) && (hasVideoTranscriptions || hasAudioTranscriptions) && (
                                        <div className="space-y-3">
                                            <div className="flex items-center gap-4 border-b border-zinc-700">
                                                <button
                                                    className={cn(
                                                        "pb-2 px-1 text-sm font-medium transition-colors relative",
                                                        selectedTranscriptionTab === 'video' 
                                                            ? "text-zinc-100 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-purple-500" 
                                                            : "text-zinc-400 hover:text-zinc-200"
                                                    )}
                                                    onClick={() => setSelectedTranscriptionTab('video')}
                                                >
                                                    <Eye className="h-4 w-4 inline mr-1" />
                                                    Video Content ({assetData?.videoTranscriptions?.length || 0})
                                                </button>
                                                <button
                                                    className={cn(
                                                        "pb-2 px-1 text-sm font-medium transition-colors relative",
                                                        selectedTranscriptionTab === 'audio' 
                                                            ? "text-zinc-100 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-purple-500" 
                                                            : "text-zinc-400 hover:text-zinc-200"
                                                    )}
                                                    onClick={() => setSelectedTranscriptionTab('audio')}
                                                >
                                                    <AudioLines className="h-4 w-4 inline mr-1" />
                                                    Audio Transcript ({assetData?.audioTranscriptions?.length || 0})
                                                </button>
                                            </div>

                                            <div className="bg-zinc-800/50 rounded-lg border border-zinc-700 p-4 max-h-64 overflow-y-auto">
                                                {selectedTranscriptionTab === 'video' && hasVideoTranscriptions ? (
                                                    <div className="space-y-3">
                                                        {assetData!.videoTranscriptions!.map((transcript, index) => (
                                                            <div key={index} className="space-y-1">
                                                                <div className="flex items-center gap-2 text-xs text-zinc-500">
                                                                    <span className="font-mono">{transcript.startTime}s - {transcript.endTime}s</span>
                                                                </div>
                                                                <p className="text-sm text-zinc-300">{transcript.content}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : selectedTranscriptionTab === 'audio' && hasAudioTranscriptions ? (
                                                    <div className="space-y-3">
                                                        {assetData!.audioTranscriptions!.map((transcript, index) => (
                                                            <div key={index} className="space-y-1">
                                                                <div className="flex items-center gap-2 text-xs text-zinc-500">
                                                                    <span className="font-mono">{transcript.startTime}s - {transcript.endTime}s</span>
                                                                </div>
                                                                <p className="text-sm text-zinc-300">{transcript.content}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <p className="text-sm text-zinc-500">No transcriptions available</p>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {/* Transcription Status (if not analyzed yet) */}
                                    {isVideo && !hasAnalysis && (
                                        <div className="flex items-start gap-3 p-3 bg-zinc-800/50 rounded-lg border border-zinc-700">
                                            <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
                                            <div className="flex-1">
                                                <div className="font-medium text-zinc-100">
                                                    Video & Audio Transcription
                                                </div>
                                                <div className="text-zinc-400 mt-1">
                                                    {(isAnalyzing || isAnalysisInProgress) ? 'AI is processing video content and audio...' : 'Will be transcribed when you click "Analyze"'}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    
                                    {/* Audio Transcription for standalone audio files */}
                                    {isAudio && hasAudioTranscriptions && (
                                        <div className="flex items-start gap-3 p-3 bg-zinc-800/50 rounded-lg border border-zinc-700">
                                            <CheckCircle className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                                            <div className="flex-1">
                                                <div className="font-medium text-zinc-100">
                                                    Audio Transcription
                                                </div>
                                                <div className="mt-2 bg-zinc-900 rounded-lg p-3 max-h-48 overflow-y-auto">
                                                    <div className="space-y-2">
                                                        {assetData!.audioTranscriptions!.map((transcript, index) => (
                                                            <span key={index} className="text-sm text-zinc-300">
                                                                {transcript.content}{' '}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </ScrollArea>

                    {/* Footer */}
                    <div className="flex items-center justify-between p-4 border-t border-zinc-800 bg-zinc-900/50">
                        <div className="text-sm text-zinc-500">
                            {isVideo ? 'Use keyboard shortcuts for easy video control' : 'Double-click nodes to view details'}
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleDownload}
                                className="flex items-center gap-2 border-zinc-700 hover:bg-zinc-800 text-zinc-300"
                            >
                                <Download className="h-4 w-4" />
                                Download
                            </Button>
                            <Button
                                variant="outline"
                                onClick={onClose}
                                className="border-zinc-700 hover:bg-zinc-800 text-zinc-300"
                            >
                                Close
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}