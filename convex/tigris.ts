import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from 'uuid';

// Tigris S3-compatible client configuration
const tigrisClient = new S3Client({
  region: process.env.AWS_REGION || "auto",
  endpoint: process.env.AWS_ENDPOINT_URL_S3 || "https://t3.storage.dev",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
  forcePathStyle: true, // Required for S3-compatible services
});

// Default bucket name
const BUCKET_NAME = process.env.TIGRIS_BUCKET_NAME || "memories-ai-hack";

export class TigrisStorage {
  private client: S3Client;
  private bucket: string;

  constructor(bucketName?: string) {
    this.client = tigrisClient;
    this.bucket = bucketName || BUCKET_NAME;
  }

  // Generate a unique key for the file
  private generateKey(prefix?: string, filename?: string): string {
    const uuid = uuidv4();
    const timestamp = new Date().toISOString().split('T')[0];
    
    // Sanitize filename if provided
    let extension = '';
    if (filename) {
      // Get extension (everything after the last dot)
      const lastDotIndex = filename.lastIndexOf('.');
      if (lastDotIndex > 0) {
        extension = filename.slice(lastDotIndex + 1).toLowerCase();
        // Sanitize extension - only allow alphanumeric characters
        extension = extension.replace(/[^a-z0-9]/gi, '');
      }
    }
    
    const baseKey = prefix ? `${prefix}/${timestamp}/${uuid}` : `${timestamp}/${uuid}`;
    return extension ? `${baseKey}.${extension}` : baseKey;
  }

  // Store a blob and return the key
  async store(blob: Blob, options?: { type?: string; prefix?: string; filename?: string }): Promise<string> {
    const key = this.generateKey(options?.prefix, options?.filename);
    const arrayBuffer = await blob.arrayBuffer();
    // Convert ArrayBuffer to Uint8Array instead of using Buffer
    const uint8Array = new Uint8Array(arrayBuffer);

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: uint8Array,
      ContentType: options?.type || blob.type || 'application/octet-stream',
    });

    await this.client.send(command);
    return key;
  }

  // Get a public URL for a given key (for public buckets)
  async getUrl(key: string, options?: { expiresIn?: number }): Promise<string> {
    // For public buckets, we can construct the URL directly
    // Format: https://{endpoint}/{bucket}/{key}
    const endpoint = process.env.AWS_ENDPOINT_URL_S3 || "https://t3.storage.dev";
    const cleanEndpoint = endpoint.replace(/\/$/, ''); // Remove trailing slash if any
    
    // Construct public URL
    const publicUrl = `${cleanEndpoint}/${this.bucket}/${key}`;
    
    return publicUrl;
  }

  // Delete an object by key
  async delete(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    await this.client.send(command);
  }

  // Get object metadata
  async getMetadata(key: string): Promise<{ size?: number; contentType?: string }> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    const response = await this.client.send(command);
    return {
      size: response.ContentLength,
      contentType: response.ContentType,
    };
  }
}

// Export a singleton instance
export const tigris = new TigrisStorage();