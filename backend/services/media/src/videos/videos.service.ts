import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '@nit-help/microservice-common';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { STREAMABLE_STORAGE_PORT } from '../storage/storage.module';
import { StorageStreamTarget, StreamableStoragePort } from '../storage/storage.types';

const ALLOWED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.ogg',
  '.ogv',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_VIDEO_SIZE_BYTES = Number(
  process.env.MAX_VIDEO_SIZE || 100 * 1024 * 1024,
);

export interface UploadedVideoFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class VideosService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STREAMABLE_STORAGE_PORT)
    private readonly storage: StreamableStoragePort,
  ) {}

  static parseServiceIds(raw?: string | string[] | null): string[] {
    if (raw === undefined || raw === null || raw === '') {
      return [];
    }

    let items: string[] = [];
    if (Array.isArray(raw)) {
      items = raw;
    } else if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) {
        return [];
      }
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (!Array.isArray(parsed)) {
            throw new BadRequestException('فهرست خدمات مرتبط معتبر نیست');
          }
          items = parsed.map(String);
        } catch (err) {
          if (err instanceof BadRequestException) throw err;
          throw new BadRequestException('فهرست خدمات مرتبط معتبر نیست');
        }
      } else {
        items = trimmed.split(',');
      }
    }

    const normalized = Array.from(
      new Set(items.map((item) => item.trim()).filter(Boolean)),
    );

    for (const id of normalized) {
      if (!UUID_REGEX.test(id)) {
        throw new BadRequestException('شناسه خدمت مرتبط معتبر نیست');
      }
    }

    return normalized;
  }

  private assertValidVideoFile(file?: UploadedVideoFile): {
    ext: string;
    originalName: string;
    mimeType: string;
  } {
    if (!file || !file.buffer || file.size <= 0) {
      throw new BadRequestException('فایل ویدیویی الزامی است');
    }

    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      const maxMb = Math.round(MAX_VIDEO_SIZE_BYTES / (1024 * 1024));
      throw new BadRequestException(
        `حجم ویدیو نباید بیشتر از ${maxMb} مگابایت باشد`,
      );
    }

    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = path.extname(originalName).toLowerCase();
    const isVideoMime =
      typeof file.mimetype === 'string' && file.mimetype.startsWith('video/');

    if (!ALLOWED_VIDEO_EXTENSIONS.has(ext) && !isVideoMime) {
      throw new BadRequestException(
        'فرمت فایل ویدیویی مجاز نیست. فرمت‌های مجاز: MP4، WebM، MOV، M4V، OGG',
      );
    }

    return {
      ext: ALLOWED_VIDEO_EXTENSIONS.has(ext) ? ext : '.mp4',
      originalName,
      mimeType: isVideoMime ? file.mimetype : 'video/mp4',
    };
  }

  async listVideos(serviceId?: string) {
    if (serviceId && !UUID_REGEX.test(serviceId.trim())) {
      throw new BadRequestException('شناسه خدمت معتبر نیست');
    }

    return this.prisma.tutorialVideo.findMany({
      where: serviceId ? { serviceIds: { has: serviceId.trim() } } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getVideoById(id: string) {
    const video = await this.prisma.tutorialVideo.findUnique({ where: { id } });
    if (!video) {
      throw new NotFoundException('ویدیوی آموزشی مورد نظر یافت نشد');
    }
    return video;
  }

  async uploadVideo(
    file: UploadedVideoFile | undefined,
    title: string,
    rawServiceIds: string | string[] | undefined,
    user: AuthenticatedUser,
  ) {
    const normalizedTitle = typeof title === 'string' ? title.trim() : '';
    if (!normalizedTitle) {
      throw new BadRequestException('عنوان ویدیو الزامی است');
    }
    if (normalizedTitle.length > 200) {
      throw new BadRequestException('عنوان ویدیو نمی‌تواند بیشتر از ۲۰۰ نویسه باشد');
    }

    const serviceIds = VideosService.parseServiceIds(rawServiceIds);
    const { ext, originalName, mimeType } = this.assertValidVideoFile(file);
    const storageKey = `videos/${Date.now()}-${Math.random().toString(36).substring(2, 9)}${ext}`;

    await this.storage.save(storageKey, file!.buffer, mimeType);

    try {
      return await this.prisma.tutorialVideo.create({
        data: {
          title: normalizedTitle,
          serviceIds,
          uploadedById: user.id,
          originalName,
          storageKey,
          mimeType,
          size: file!.size,
        },
      });
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async updateVideo(
    id: string,
    data: { title?: string; serviceIds?: string[] | string },
  ) {
    const existing = await this.getVideoById(id);

    const updateData: { title?: string; serviceIds?: string[] } = {};
    if (data.title !== undefined) {
      const trimmed = data.title.trim();
      if (!trimmed) {
        throw new BadRequestException('عنوان ویدیو نمی‌تواند خالی باشد');
      }
      if (trimmed.length > 200) {
        throw new BadRequestException('عنوان ویدیو نمی‌تواند بیشتر از ۲۰۰ نویسه باشد');
      }
      updateData.title = trimmed;
    }

    if (data.serviceIds !== undefined) {
      updateData.serviceIds = VideosService.parseServiceIds(data.serviceIds);
    }

    if (Object.keys(updateData).length === 0) {
      return existing;
    }

    return this.prisma.tutorialVideo.update({
      where: { id },
      data: updateData,
    });
  }

  async deleteVideo(id: string) {
    const existing = await this.getVideoById(id);
    await this.prisma.tutorialVideo.delete({ where: { id } });
    await this.storage.delete(existing.storageKey).catch(() => undefined);
    return { deleted: true, id };
  }

  async getStreamTarget(
    id: string,
    rangeHeader?: string,
  ): Promise<{
    video: Awaited<ReturnType<VideosService['getVideoById']>>;
    target: StorageStreamTarget;
  }> {
    const video = await this.getVideoById(id);
    const target = await this.storage.getStreamTarget(video.storageKey, rangeHeader);
    if (!target) {
      throw new NotFoundException('فایل ویدیو روی سرور یافت نشد');
    }
    return { video, target };
  }
}
