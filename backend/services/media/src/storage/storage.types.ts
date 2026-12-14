import { StorageDownloadTarget } from '../attachments/domain/attachment.types';

export interface StorageStreamTarget {
  stream: NodeJS.ReadableStream;
  statusCode: number;
  contentLength?: number;
  contentRange?: string;
  contentType?: string;
}

export interface StreamableStoragePort {
  save(storageKey: string, content: Buffer, contentType?: string): Promise<void>;
  getDownloadTarget(storageKey: string): Promise<StorageDownloadTarget | null>;
  getStreamTarget(
    storageKey: string,
    rangeHeader?: string,
  ): Promise<StorageStreamTarget | null>;
  delete(storageKey: string): Promise<void>;
}
