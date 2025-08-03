'use client';

import React, { useState } from 'react';
import { Button } from '../ui/button';
import { Play, Film } from 'lucide-react';
import { TimelinePreviewModal } from '../timeline-preview-modal';

interface VideoCompositionPreviewProps {
    composition: {
        title: string;
        description?: string;
        timelineData: {
            tracks: any[];
            duration: number;
            timelineScale: number;
            compositionFilters?: any;
        };
    };
}

export function VideoCompositionPreview({ composition }: VideoCompositionPreviewProps) {
    const [showPreview, setShowPreview] = useState(false);
    
    return (
        <>
            <div className="border border-zinc-700 rounded-lg p-4 bg-zinc-800/50 space-y-3">
                <div className="flex items-center gap-2 text-white">
                    <Film className="h-5 w-5 text-blue-400" />
                    <h3 className="font-semibold">{composition.title}</h3>
                </div>
                
                {composition.description && (
                    <p className="text-sm text-zinc-300">{composition.description}</p>
                )}
                
                <div className="flex items-center gap-4 text-sm text-zinc-400">
                    <span>Duration: {Math.round(composition.timelineData.duration)}s</span>
                    <span>•</span>
                    <span>Tracks: {composition.timelineData.tracks.length}</span>
                    <span>•</span>
                    <span>
                        Items: {composition.timelineData.tracks.reduce((acc, track) => acc + track.items.length, 0)}
                    </span>
                </div>
                
                <Button
                    onClick={() => setShowPreview(true)}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                >
                    <Play className="h-4 w-4 mr-2" />
                    Preview Video Composition
                </Button>
            </div>
            
            {/* Timeline Preview Modal - now passing composition directly */}
            <TimelinePreviewModal
                isOpen={showPreview}
                onClose={() => setShowPreview(false)}
                composition={composition}
                title={composition.title}
            />
        </>
    );
}