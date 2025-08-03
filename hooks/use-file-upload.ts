import { useCallback, useState } from 'react';
import { Id } from '@/convex/_generated/dataModel';
import { useAuthToken } from '@convex-dev/auth/react';
import { useAction } from 'convex/react';
import { api } from '@/convex/_generated/api';

interface UseFileUploadProps {
    projectId: Id<"projects">;
}

export interface FileWithDescription {
    file: File;
    description: string;
}

export function useFileUpload({ projectId }: UseFileUploadProps) {
    const [uploading, setUploading] = useState(false);
    const [selectedFiles, setSelectedFiles] = useState<FileWithDescription[]>([]);
    const token = useAuthToken();
    
    // Convex actions
    const getPresignedUrl = useAction(api.directUpload.getPresignedUploadUrl);
    const completeUpload = useAction(api.directUpload.completeUpload);

    // Handle file selection (for showing in UI before upload)
    const handleFileSelection = useCallback((files: FileList) => {
        const filesWithDescriptions: FileWithDescription[] = Array.from(files).map(file => ({
            file,
            description: '', // Start with empty description
        }));
        setSelectedFiles(filesWithDescriptions);
    }, []);

    // Update description for a specific file
    const updateFileDescription = useCallback((index: number, description: string) => {
        setSelectedFiles(prev => prev.map((item, i) =>
            i === index ? { ...item, description } : item
        ));
    }, []);

    // Remove a file from the selection
    const removeFile = useCallback((index: number) => {
        setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    }, []);

    // Clear all selected files
    const clearFiles = useCallback(() => {
        setSelectedFiles([]);
    }, []);

    // Handle file upload with descriptions
    const handleFileUpload = useCallback(async (filesWithDescriptions?: FileWithDescription[]) => {
        const filesToUpload = filesWithDescriptions || selectedFiles;
        if (!filesToUpload.length) return;

        console.log('📁 Starting file upload for', filesToUpload.length, 'files');
        setUploading(true);

        try {
            if (!token) {
                throw new Error('Not authenticated');
            }

            for (let i = 0; i < filesToUpload.length; i++) {
                const { file, description } = filesToUpload[i];

                try {
                    const fileSizeMB = file.size / (1024 * 1024);
                    console.log('📤 Uploading file:', file.name, `(${fileSizeMB.toFixed(2)} MB)`);

                    // Always use presigned URL approach to bypass Convex HTTP limitations
                    console.log('📡 Using presigned URL for direct upload to Tigris');
                    
                    // Get presigned URL from Convex
                    const { uploadUrl, key } = await getPresignedUrl({
                        filename: file.name,
                        mimeType: file.type,
                        fileSize: file.size,
                        projectId,
                        category: "upload",
                        description: description || undefined,
                    });

                    console.log('🔑 Got presigned URL, uploading directly to Tigris...');

                    // Upload directly to Tigris using presigned URL
                    const uploadResponse = await fetch(uploadUrl, {
                        method: 'PUT',
                        body: file,
                        headers: {
                            'Content-Type': file.type,
                            'Content-Length': file.size.toString(),
                        },
                    });

                    if (!uploadResponse.ok) {
                        const errorText = await uploadResponse.text().catch(() => 'No error details');
                        console.error('Tigris upload error:', uploadResponse.status, errorText);
                        throw new Error(`Direct upload failed: ${uploadResponse.statusText}`);
                    }

                    console.log('📦 File uploaded to Tigris, completing upload...');

                    // Complete the upload process
                    await completeUpload({
                        key,
                        filename: file.name,
                        mimeType: file.type,
                        fileSize: file.size,
                        projectId,
                        category: "upload",
                        description: description || undefined,
                    });

                    console.log('✅ File uploaded successfully:', file.name);

                } catch (error) {
                    console.error('❌ Failed to upload file:', file.name, error);
                    throw error;
                }
            }

            setUploading(false);
            setSelectedFiles([]); // Clear after successful upload
            console.log('📁 Upload process completed');
        } catch (error) {
            setUploading(false);
            throw error;
        }
    }, [token, projectId, selectedFiles, getPresignedUrl, completeUpload]);

    // Handle drag and drop (for immediate selection)
    const handleDrop = useCallback((event: React.DragEvent) => {
        event.preventDefault();
        const files = event.dataTransfer.files;
        if (files.length > 0) {
            console.log('🎯 Files dropped:', files.length);
            handleFileSelection(files);
        }
    }, [handleFileSelection]);

    const handleDragOver = useCallback((event: React.DragEvent) => {
        event.preventDefault();
    }, []);

    return {
        uploading,
        selectedFiles,
        handleFileSelection,
        updateFileDescription,
        removeFile,
        clearFiles,
        handleFileUpload,
        handleDrop,
        handleDragOver,
    };
}