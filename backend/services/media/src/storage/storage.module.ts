import { Inject, Module, OnModuleInit } from '@nestjs/common';
import { STORAGE_PORT } from '../attachments/application/ports/storage.port';
import { LocalDiskStorageAdapter } from '../attachments/infrastructure/storage/local-disk-storage.adapter';
import { S3StorageAdapter } from './s3-storage.adapter';
import { StreamableStoragePort } from './storage.types';

export const STREAMABLE_STORAGE_PORT = Symbol('STREAMABLE_STORAGE_PORT');

export function shouldUseS3Storage(): boolean {
  const driver = (process.env.STORAGE_DRIVER || '').trim().toLowerCase();
  if (driver === 's3' || driver === 'rustfs') {
    return true;
  }
  if (driver === 'local') {
    return false;
  }
  return Boolean(process.env.S3_ENDPOINT);
}

@Module({
  providers: [
    {
      provide: STORAGE_PORT,
      useFactory: (): StreamableStoragePort =>
        shouldUseS3Storage()
          ? new S3StorageAdapter()
          : new LocalDiskStorageAdapter(),
    },
    {
      provide: STREAMABLE_STORAGE_PORT,
      useExisting: STORAGE_PORT,
    },
  ],
  exports: [STORAGE_PORT, STREAMABLE_STORAGE_PORT],
})
export class StorageModule implements OnModuleInit {
  constructor(
    @Inject(STORAGE_PORT) private readonly storage: StreamableStoragePort,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.storage instanceof S3StorageAdapter) {
      await this.storage.onModuleInit();
    }
  }
}
