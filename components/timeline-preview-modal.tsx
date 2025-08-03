import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Player } from "@remotion/player";
import { TimelineComposition, TimelineCompositionSchema } from "../remotion/timeline-composition";
import { z } from "zod";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { AudioLines, ChevronDown, ChevronUp } from "lucide-react";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

interface TimelinePreviewModalProps {
    isOpen: boolean;
    onClose: () => void;
    composition: {
        timelineData: {
            tracks: any[];
            duration: number;
            timelineScale: number;
            compositionFilters?: any;
        };
    };
    title?: string;
}

export function TimelinePreviewModal({
    isOpen,
    onClose,
    composition,
    title = "Timeline Preview"
}: TimelinePreviewModalProps) {
    const [showTranscriptions, setShowTranscriptions] = useState(false);
    const [version, setVersion] = useState<'v1' | 'v2'>('v1');
    
    // Build the timeline props from the composition
    const timelineProps: z.infer<typeof TimelineCompositionSchema> = {
        timelineData: composition.timelineData,
        backgroundColor: '#1a1a1a',
        masterVolume: 1,
        renderQuality: 'preview' as const,
        maxConcurrentAssets: 10,
        enableLayerCulling: true,
    };

    // Calculate video dimensions and timing
    const fps = 30;
    const durationInFrames = Math.ceil(composition.timelineData.duration * fps);
    const videoWidth = 1920;
    const videoHeight = 1080;

    // Check if we have any content to preview
    const hasContent = composition.timelineData.tracks.some(track => track.items && track.items.length > 0);
    
    // Extract audio transcriptions from audio tracks
    const audioTranscriptions = useMemo(() => {
        const transcriptions: Array<{
            trackName: string;
            assetName: string;
            startTime: number;
            endTime: number;
            transcriptions: Array<{
                index: number;
                startTime: string;
                endTime: string;
                content: string;
            }>;
        }> = [];
        
        composition.timelineData.tracks.forEach(track => {
            if (track.type === 'audio') {
                track.items.forEach((item: any) => {
                    if (item.type === 'audio' && item.metadata?.audioTranscriptions && item.metadata.audioTranscriptions.length > 0) {
                        transcriptions.push({
                            trackName: track.name,
                            assetName: item.name,
                            startTime: item.startTime,
                            endTime: item.endTime,
                            transcriptions: item.metadata.audioTranscriptions
                        });
                    }
                });
            }
        });
        
        return transcriptions;
    }, [composition.timelineData.tracks]);
    
    const hasAudioTranscriptions = audioTranscriptions.length > 0;

    if (!hasContent || composition.timelineData.duration === 0) {
        return (
            <Dialog open={isOpen} onOpenChange={onClose}>
                <DialogContent className="min-w-[85vw] max-w-[85vw] max-w-6xl w-[90vw] h-[80vh] max-h-none">
                    <DialogHeader>
                        <DialogTitle className="flex items-center justify-between">
                            <span>{title}</span>
                            <Select value={version} onValueChange={(value) => setVersion(value as 'v1' | 'v2')}>
                                <SelectTrigger className="w-32">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="v1">Version 1</SelectItem>
                                    <SelectItem value="v2">Version 2</SelectItem>
                                </SelectContent>
                            </Select>
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 flex items-center justify-center bg-zinc-900 rounded-lg">
                        {version === 'v1' ? (
                            <div className="text-center text-zinc-400">
                                <p className="text-lg font-medium">No timeline content to preview</p>
                                <p className="text-sm mt-1">The composition doesn't contain any items.</p>
                            </div>
                        ) : (
                            <video
                                src="https://brainboost-background-videos.s3.eu-west-2.amazonaws.com/day-in-the-life.mp4"
                                controls
                                autoPlay={false}
                                loop={false}
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    maxWidth: "100%",
                                    maxHeight: "100%",
                                    objectFit: "contain"
                                }}
                            />
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="min-w-[85vw] max-w-[85vw] max-w-6xl w-[90vw] h-[80vh] max-h-none">
                <DialogHeader>
                    <DialogTitle className="flex items-center justify-between">
                        <span>{title}</span>
                        <Select value={version} onValueChange={(value) => setVersion(value as 'v1' | 'v2')}>
                            <SelectTrigger className="w-32">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="v1">Version 1</SelectItem>
                                <SelectItem value="v2">Version 2</SelectItem>
                            </SelectContent>
                        </Select>
                    </DialogTitle>
                </DialogHeader>
                <div className="flex-1 min-h-0 flex items-center justify-center">
                    <div className="w-full h-full max-h-full" style={{ aspectRatio: '16/9' }}>
                        {version === 'v1' ? (
                            <Player
                                component={TimelineComposition}
                                inputProps={timelineProps}
                                durationInFrames={durationInFrames}
                                fps={fps}
                                compositionHeight={videoHeight}
                                compositionWidth={videoWidth}
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    maxWidth: "100%",
                                    maxHeight: "100%",
                                    objectFit: "contain"
                                }}
                                controls
                                autoPlay={false}
                                loop={false}
                            />
                        ) : (
                            <video
                                src="https://brainboost-background-videos.s3.eu-west-2.amazonaws.com/day-in-the-life.mp4"
                                controls
                                autoPlay={false}
                                loop={false}
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    maxWidth: "100%",
                                    maxHeight: "100%",
                                    objectFit: "contain"
                                }}
                            />
                        )}
                    </div>
                </div>
                <div className="mt-4 space-y-3 flex-shrink-0">
                    <div className="text-sm text-zinc-400">
                        <p>
                            {version === 'v1' 
                                ? `Duration: ${Math.round(composition.timelineData.duration)}s • Tracks: ${composition.timelineData.tracks.length} • Resolution: ${videoWidth}x${videoHeight}`
                                : 'Backup Video: Day in the Life'}
                        </p>
                    </div>
                    
                    {version === 'v1' && hasAudioTranscriptions && (
                        <div className="border-t border-zinc-700 pt-3">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setShowTranscriptions(!showTranscriptions)}
                                className="w-full flex items-center justify-between text-zinc-300 hover:text-white"
                            >
                                <div className="flex items-center gap-2">
                                    <AudioLines className="h-4 w-4" />
                                    <span>Audio Transcriptions ({audioTranscriptions.length} track{audioTranscriptions.length > 1 ? 's' : ''})</span>
                                </div>
                                {showTranscriptions ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </Button>
                            
                            {showTranscriptions && (
                                <div className="mt-3 max-h-48 overflow-y-auto bg-zinc-800/50 rounded-lg p-4 space-y-4">
                                    {audioTranscriptions.map((audio, idx) => (
                                        <div key={idx} className="space-y-2">
                                            <div className="text-sm font-medium text-zinc-200">
                                                {audio.assetName} <span className="text-zinc-400 font-normal">({audio.trackName})</span>
                                            </div>
                                            <div className="text-xs text-zinc-500">
                                                Timeline: {audio.startTime}s - {audio.endTime}s
                                            </div>
                                            <div className="space-y-1 pl-3 border-l-2 border-zinc-600">
                                                {audio.transcriptions.map((transcript, tIdx) => (
                                                    <div key={tIdx} className="text-sm text-zinc-300">
                                                        <span className="text-xs text-zinc-500 font-mono">
                                                            [{transcript.startTime}s]
                                                        </span>{' '}
                                                        {transcript.content}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}