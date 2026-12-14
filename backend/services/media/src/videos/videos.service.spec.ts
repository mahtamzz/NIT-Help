import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '@nit-help/microservice-common';
import { UserRole } from '@nit-help/shared';
import { Readable } from 'stream';
import { StreamableStoragePort } from '../storage/storage.types';
import { VideosService } from './videos.service';

describe('VideosService', () => {
  const mockPrisma = {
    tutorialVideo: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  const mockStorage: jest.Mocked<StreamableStoragePort> = {
    save: jest.fn(),
    getDownloadTarget: jest.fn(),
    getStreamTarget: jest.fn(),
    delete: jest.fn(),
  };

  const admin: AuthenticatedUser = {
    id: '10000000-0000-4000-8000-000000000001',
    nationalId: '0010000001',
    email: 'admin@nit.ac.ir',
    fullName: 'مدیر سامانه',
    role: UserRole.ADMIN,
    departmentId: null,
  };

  let service: VideosService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new VideosService(mockPrisma as any, mockStorage);
  });

  it('uploads a valid video with title and linked serviceIds', async () => {
    const serviceId = '8a000001-0000-4000-8000-000000000020';
    mockStorage.save.mockResolvedValue(undefined);
    mockPrisma.tutorialVideo.create.mockResolvedValue({
      id: 'vid-1',
      title: 'آموزش تصویری و اطلاعیه انتخاب اتاق خوابگاه',
      serviceIds: [serviceId],
      uploadedById: admin.id,
      originalName: 'dorm.mp4',
      storageKey: 'videos/123.mp4',
      mimeType: 'video/mp4',
      size: 1024,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.uploadVideo(
      {
        originalname: 'dorm.mp4',
        mimetype: 'video/mp4',
        size: 1024,
        buffer: Buffer.from('fake-video-bytes'),
      },
      '  آموزش تصویری و اطلاعیه انتخاب اتاق خوابگاه  ',
      JSON.stringify([serviceId]),
      admin,
    );

    expect(mockStorage.save).toHaveBeenCalledWith(
      expect.stringMatching(/^videos\/.*\.mp4$/),
      expect.any(Buffer),
      'video/mp4',
    );
    expect(mockPrisma.tutorialVideo.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: 'آموزش تصویری و اطلاعیه انتخاب اتاق خوابگاه',
        serviceIds: [serviceId],
        uploadedById: admin.id,
        mimeType: 'video/mp4',
      }),
    });
    expect(result.id).toBe('vid-1');
  });

  it('compensates storage upload if DB create fails', async () => {
    mockStorage.save.mockResolvedValue(undefined);
    mockStorage.delete.mockResolvedValue(undefined);
    mockPrisma.tutorialVideo.create.mockRejectedValue(new Error('DB error'));

    await expect(
      service.uploadVideo(
        {
          originalname: 'behestan.mp4',
          mimetype: 'video/mp4',
          size: 512,
          buffer: Buffer.from('video'),
        },
        'راهنمای تصویری انتخاب واحد در سامانه بهستان',
        undefined,
        admin,
      ),
    ).rejects.toThrow('DB error');

    expect(mockStorage.delete).toHaveBeenCalledTimes(1);
  });

  it('rejects empty title or non-video files', async () => {
    await expect(
      service.uploadVideo(
        {
          originalname: 'video.mp4',
          mimetype: 'video/mp4',
          size: 10,
          buffer: Buffer.from('1234'),
        },
        '   ',
        undefined,
        admin,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.uploadVideo(
        {
          originalname: 'malware.exe',
          mimetype: 'application/x-msdownload',
          size: 10,
          buffer: Buffer.from('1234'),
        },
        'عنوان آزمایشی',
        undefined,
        admin,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(mockStorage.save).not.toHaveBeenCalled();
  });

  it('filters videos by serviceId when provided', async () => {
    const serviceId = '8a000001-0000-4000-8000-000000000006';
    mockPrisma.tutorialVideo.findMany.mockResolvedValue([]);

    await service.listVideos(serviceId);

    expect(mockPrisma.tutorialVideo.findMany).toHaveBeenCalledWith({
      where: { serviceIds: { has: serviceId } },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('throws NotFoundException when streaming a missing video', async () => {
    mockPrisma.tutorialVideo.findUnique.mockResolvedValue(null);
    await expect(service.getStreamTarget('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns stream target when video exists in storage', async () => {
    mockPrisma.tutorialVideo.findUnique.mockResolvedValue({
      id: 'vid-1',
      title: 'ویدیو',
      serviceIds: [],
      uploadedById: admin.id,
      originalName: 'v.mp4',
      storageKey: 'videos/v.mp4',
      mimeType: 'video/mp4',
      size: 100,
    });
    mockStorage.getStreamTarget.mockResolvedValue({
      stream: Readable.from([Buffer.from('abc')]),
      statusCode: 206,
      contentLength: 3,
      contentRange: 'bytes 0-2/100',
    });

    const { video, target } = await service.getStreamTarget('vid-1', 'bytes=0-2');
    expect(video.id).toBe('vid-1');
    expect(target.statusCode).toBe(206);
    expect(mockStorage.getStreamTarget).toHaveBeenCalledWith(
      'videos/v.mp4',
      'bytes=0-2',
    );
  });

  it('deletes video record and removes object from storage', async () => {
    mockPrisma.tutorialVideo.findUnique.mockResolvedValue({
      id: 'vid-1',
      storageKey: 'videos/v.mp4',
    });
    mockPrisma.tutorialVideo.delete.mockResolvedValue({ id: 'vid-1' });
    mockStorage.delete.mockResolvedValue(undefined);

    const res = await service.deleteVideo('vid-1');
    expect(res).toEqual({ deleted: true, id: 'vid-1' });
    expect(mockStorage.delete).toHaveBeenCalledWith('videos/v.mp4');
  });
});
