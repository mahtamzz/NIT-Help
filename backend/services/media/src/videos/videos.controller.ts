import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser, Roles } from '@nit-help/microservice-common';
import { UserRole } from '@nit-help/shared';
import { Request, Response } from 'express';
import { MAX_VIDEO_SIZE_BYTES, VideosService } from './videos.service';

@ApiTags('Tutorial Videos')
@ApiBearerAuth()
@Controller('videos')
export class VideosController {
  constructor(private readonly videosService: VideosService) {}

  @Get()
  @ApiOperation({ summary: 'فهرست ویدیوهای آموزشی (با امکان فیلتر بر اساس خدمت)' })
  listVideos(@Query('serviceId') serviceId?: string) {
    return this.videosService.listVideos(serviceId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'مشخصات یک ویدیوی آموزشی' })
  getVideo(@Param('id') id: string) {
    return this.videosService.getVideoById(id);
  }

  @Get(':id/stream')
  @ApiOperation({ summary: 'پخش و استریم ویدیوی آموزشی (با پشتیبانی از Range)' })
  async streamVideo(
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const rangeHeader =
      typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const { video, target } = await this.videosService.getStreamTarget(
      id,
      rangeHeader,
    );

    if (target.statusCode === 416) {
      if (target.contentRange) {
        res.setHeader('Content-Range', target.contentRange);
      }
      if ('destroy' in target.stream && typeof (target.stream as any).destroy === 'function') {
        (target.stream as any).destroy();
      }
      res.status(416).end();
      return;
    }

    res.status(target.statusCode);
    res.setHeader('Content-Type', video.mimeType || target.contentType || 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(video.originalName)}`,
    );
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (target.contentRange) {
      res.setHeader('Content-Range', target.contentRange);
    }
    if (target.contentLength !== undefined) {
      res.setHeader('Content-Length', String(target.contentLength));
    }

    const destroyStream = () => {
      if ('destroy' in target.stream && typeof (target.stream as any).destroy === 'function') {
        (target.stream as any).destroy();
      }
    };

    res.on('close', destroyStream);
    target.stream.on('error', () => {
      destroyStream();
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
    });

    target.stream.pipe(res);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'آپلود ویدیوی آموزشی جدید با عنوان (فقط مدیر سیستم)' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_VIDEO_SIZE_BYTES },
    }),
  )
  uploadVideo(
    @UploadedFile() file: Express.Multer.File,
    @Body('title') title: string,
    @Body('serviceIds') serviceIds: string | string[] | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.videosService.uploadVideo(file, title, serviceIds, user);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'ویرایش عنوان یا خدمات مرتبط با ویدیو (فقط مدیر سیستم)' })
  updateVideo(
    @Param('id') id: string,
    @Body() body: { title?: string; serviceIds?: string[] | string },
  ) {
    return this.videosService.updateVideo(id, body);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'حذف ویدیوی آموزشی (فقط مدیر سیستم)' })
  deleteVideo(@Param('id') id: string) {
    return this.videosService.deleteVideo(id);
  }
}
