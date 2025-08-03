import React from 'react';
import { NodeProps, Handle, Position } from '@xyflow/react';
import { Edit2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StickyNoteNode {
    id: string;
    type: 'stickyNote';
    position: { x: number; y: number };
    data: {
        content: string;
        color?: 'yellow' | 'blue' | 'green' | 'red' | 'purple' | 'orange';
        title?: string;
        width?: number;
        height?: number;
        createdAt?: string;
    };
}

const colorClasses = {
    yellow: 'bg-yellow-200 border-yellow-400 text-gray-800',
    blue: 'bg-blue-200 border-blue-400 text-gray-800',
    green: 'bg-green-200 border-green-400 text-gray-800',
    red: 'bg-red-200 border-red-400 text-gray-800',
    purple: 'bg-purple-200 border-purple-400 text-gray-800',
    orange: 'bg-orange-200 border-orange-400 text-gray-800',
};

const StickyNoteNode: React.FC<NodeProps<StickyNoteNode['data']>> = ({
    data,
    selected,
}) => {
    const color = data.color || 'yellow';
    const width = data.width || 250;
    const height = data.height || 200;

    return (
        <div
            className={cn(
                'rounded-lg shadow-lg border-2 p-4 cursor-move transition-all duration-200',
                colorClasses[color],
                selected && 'ring-2 ring-offset-2 ring-gray-600 shadow-xl',
                'hover:shadow-xl'
            )}
            style={{
                width: `${width}px`,
                minHeight: `${height}px`,
                fontFamily: 'var(--font-kalam), cursive',
            }}
        >
            {/* Hidden handles for connections */}
            <Handle
                type="source"
                position={Position.Right}
                className="opacity-0"
            />
            <Handle
                type="target"
                position={Position.Left}
                className="opacity-0"
            />

            {/* Title */}
            {data.title && (
                <div className="font-bold text-lg mb-2 border-b border-current/20 pb-1">
                    {data.title}
                </div>
            )}

            {/* Content */}
            <div className="text-sm whitespace-pre-wrap">
                {data.content}
            </div>

            {/* Timestamp */}
            {data.createdAt && (
                <div className="text-xs opacity-50 mt-4">
                    {new Date(data.createdAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                    })}
                </div>
            )}

            {/* Edit indicator */}
            <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-50 transition-opacity">
                <Edit2 className="h-3 w-3" />
            </div>
        </div>
    );
};

export default StickyNoteNode;