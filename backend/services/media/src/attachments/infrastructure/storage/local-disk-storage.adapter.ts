import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { StorageStreamTarget, StreamableStoragePort } from '../../../storage/storage.types';
import { StorageDownloadTarget } from '../../domain/attachment.types';

@Injectable()
export class LocalDiskStorageAdapter implements StreamableStoragePort {
  private readonly uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');

  constructor() {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  private resolveSafePath(storageKey: string): string {
    const baseName = path.basename(storageKey);
    return path.join(this.uploadDir, baseName);
  }

  async save(storageKey: string, content: Buffer): Promise<void> {
    await fs.promises.writeFile(this.resolveSafePath(storageKey), content);
  }

  async getDownloadTarget(storageKey: string): Promise<StorageDownloadTarget | null> {
    const filePath = this.resolveSafePath(storageKey);
    if (!fs.existsSync(filePath)) {
      return null;
    }
    return { kind: 'file', filePath };
  }

  async getStreamTarget(
    storageKey: string,
    rangeHeader?: string,
  ): Promise<StorageStreamTarget | null> {
    const filePath = this.resolveSafePath(storageKey);
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      return null;
    }

    const totalSize = stat.size;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
      let start = rawStart ? Number(rawStart) : NaN;
      let end = rawEnd ? Number(rawEnd) : NaN;

      if (Number.isNaN(start) && !Number.isNaN(end)) {
        // Suffix range: bytes=-500
        start = Math.max(0, totalSize - end);
        end = totalSize - 1;
      } else if (!Number.isNaN(start) && Number.isNaN(end)) {
        end = totalSize - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= totalSize ||
        start > end
      ) {
        return {
          stream: fs.createReadStream(filePath, { start: 0, end: 0 }),
          statusCode: 416,
          contentRange: `bytes */${totalSize}`,
        };
      }

      return {
        stream: fs.createReadStream(filePath, { start, end }),
        statusCode: 206,
        contentLength: end - start + 1,
        contentRange: `bytes ${start}-${end}/${totalSize}`,
      };
    }

    return {
      stream: fs.createReadStream(filePath),
      statusCode: 200,
      contentLength: totalSize,
    };
  }

  async delete(storageKey: string): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  }
}
