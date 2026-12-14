import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import * as http from 'http';
import * as https from 'https';
import { StorageDownloadTarget } from '../attachments/domain/attachment.types';
import { StorageStreamTarget, StreamableStoragePort } from './storage.types';

export interface S3StorageConfig {
  endpoint: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  region: string;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function encodeS3PathSegment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

@Injectable()
export class S3StorageAdapter implements StreamableStoragePort, OnModuleInit {
  private readonly logger = new Logger(S3StorageAdapter.name);
  private readonly config: S3StorageConfig;
  private readonly baseUrl: URL;
  private bucketEnsured = false;
  private ensureBucketPromise: Promise<void> | null = null;

  constructor(config?: Partial<S3StorageConfig>) {
    this.config = {
      endpoint:
        config?.endpoint || process.env.S3_ENDPOINT || 'http://127.0.0.1:9000',
      accessKey:
        config?.accessKey || process.env.S3_ACCESS_KEY || 'rustfsadmin',
      secretKey:
        config?.secretKey || process.env.S3_SECRET_KEY || 'rustfsadmin123',
      bucket:
        config?.bucket || process.env.S3_BUCKET || 'nit-help-media',
      region:
        config?.region || process.env.S3_REGION || 'us-east-1',
    };
    this.baseUrl = new URL(this.config.endpoint);
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureBucket();
    } catch (error) {
      this.logger.warn(
        `S3 bucket "${this.config.bucket}" initialization deferred: ${(error as Error).message}`,
      );
    }
  }

  private buildObjectPath(storageKey?: string): string {
    const bucketPart = `/${encodeS3PathSegment(this.config.bucket)}`;
    if (!storageKey) {
      return bucketPart;
    }
    const cleanKey = storageKey.replace(/^\/+/, '');
    const encodedKey = cleanKey
      .split('/')
      .filter(Boolean)
      .map(encodeS3PathSegment)
      .join('/');
    return `${bucketPart}/${encodedKey}`;
  }

  private signHeaders(
    method: string,
    canonicalUri: string,
    payloadHash: string,
    extraHeaders: Record<string, string> = {},
  ): Record<string, string> {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);

    const headersToSign: Record<string, string> = {
      host: this.baseUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };

    const sortedKeys = Object.keys(headersToSign).sort();
    const canonicalHeaders = sortedKeys
      .map((k) => `${k}:${headersToSign[k].trim()}\n`)
      .join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method.toUpperCase(),
      canonicalUri,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${this.config.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmacSha256(`AWS4${this.config.secretKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.config.region);
    const kService = hmacSha256(kRegion, 's3');
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto
      .createHmac('sha256', kSigning)
      .update(stringToSign, 'utf8')
      .digest('hex');

    return {
      ...extraHeaders,
      Host: this.baseUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${this.config.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  private sendRequest(
    method: string,
    objectPath: string,
    body?: Buffer,
    extraHeaders: Record<string, string> = {},
  ): Promise<http.IncomingMessage> {
    const basePrefix =
      this.baseUrl.pathname === '/' ? '' : this.baseUrl.pathname.replace(/\/+$/, '');
    const fullPath = `${basePrefix}${objectPath}`;
    const payloadHash = sha256Hex(body ?? '');
    const headers = this.signHeaders(method, fullPath, payloadHash, extraHeaders);
    if (body) {
      headers['Content-Length'] = String(body.length);
    }

    const transport = this.baseUrl.protocol === 'https:' ? https : http;
    const port = this.baseUrl.port
      ? Number(this.baseUrl.port)
      : this.baseUrl.protocol === 'https:'
        ? 443
        : 80;

    return new Promise((resolve, reject) => {
      const req = transport.request(
        {
          protocol: this.baseUrl.protocol,
          hostname: this.baseUrl.hostname,
          port,
          path: fullPath,
          method,
          headers,
        },
        (res) => resolve(res),
      );
      req.on('error', reject);
      if (body && body.length > 0) {
        req.write(body);
      }
      req.end();
    });
  }

  private async readResponseBuffer(res: http.IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of res) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async ensureBucket(): Promise<void> {
    if (this.bucketEnsured) {
      return;
    }
    if (!this.ensureBucketPromise) {
      this.ensureBucketPromise = (async () => {
        const bucketPath = this.buildObjectPath();
        const headRes = await this.sendRequest('HEAD', bucketPath);
        headRes.resume();
        if (headRes.statusCode === 200) {
          this.bucketEnsured = true;
          return;
        }
        if (headRes.statusCode !== 404) {
          throw new Error(`S3 HEAD bucket failed with status ${headRes.statusCode}`);
        }

        const createRes = await this.sendRequest('PUT', bucketPath);
        const body = await this.readResponseBuffer(createRes);
        if (
          createRes.statusCode === 200 ||
          createRes.statusCode === 201 ||
          createRes.statusCode === 409
        ) {
          this.bucketEnsured = true;
          return;
        }
        throw new Error(
          `S3 create bucket failed (${createRes.statusCode}): ${body.toString('utf8')}`,
        );
      })().finally(() => {
        this.ensureBucketPromise = null;
      });
    }
    await this.ensureBucketPromise;
  }

  async save(
    storageKey: string,
    content: Buffer,
    contentType = 'application/octet-stream',
  ): Promise<void> {
    await this.ensureBucket();
    const res = await this.sendRequest('PUT', this.buildObjectPath(storageKey), content, {
      'Content-Type': contentType,
    });
    const body = await this.readResponseBuffer(res);
    if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(
        `S3 upload failed (${res.statusCode}): ${body.toString('utf8')}`,
      );
    }
  }

  async getDownloadTarget(storageKey: string): Promise<StorageDownloadTarget | null> {
    await this.ensureBucket();
    const res = await this.sendRequest('GET', this.buildObjectPath(storageKey));
    if (res.statusCode === 404) {
      res.resume();
      return null;
    }
    const buffer = await this.readResponseBuffer(res);
    if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(
        `S3 download failed (${res.statusCode}): ${buffer.toString('utf8')}`,
      );
    }
    return { kind: 'buffer', buffer };
  }

  async getStreamTarget(
    storageKey: string,
    rangeHeader?: string,
  ): Promise<StorageStreamTarget | null> {
    await this.ensureBucket();
    const extraHeaders: Record<string, string> = {};
    if (rangeHeader) {
      extraHeaders.Range = rangeHeader;
    }

    const res = await this.sendRequest(
      'GET',
      this.buildObjectPath(storageKey),
      undefined,
      extraHeaders,
    );

    if (res.statusCode === 404) {
      res.resume();
      return null;
    }

    if (res.statusCode === 416) {
      res.resume();
      return {
        stream: res,
        statusCode: 416,
        contentRange: res.headers['content-range'],
      };
    }

    if (!res.statusCode || (res.statusCode !== 200 && res.statusCode !== 206)) {
      const errBody = await this.readResponseBuffer(res);
      throw new Error(
        `S3 stream failed (${res.statusCode}): ${errBody.toString('utf8')}`,
      );
    }

    const contentLengthHeader = res.headers['content-length'];
    const contentLength = contentLengthHeader ? Number(contentLengthHeader) : undefined;

    return {
      stream: res,
      statusCode: res.statusCode,
      contentLength: Number.isFinite(contentLength) ? contentLength : undefined,
      contentRange: res.headers['content-range'],
      contentType: res.headers['content-type'],
    };
  }

  async delete(storageKey: string): Promise<void> {
    await this.ensureBucket();
    const res = await this.sendRequest('DELETE', this.buildObjectPath(storageKey));
    const body = await this.readResponseBuffer(res);
    if (
      res.statusCode &&
      res.statusCode !== 200 &&
      res.statusCode !== 204 &&
      res.statusCode !== 404
    ) {
      throw new Error(
        `S3 delete failed (${res.statusCode}): ${body.toString('utf8')}`,
      );
    }
  }
}
