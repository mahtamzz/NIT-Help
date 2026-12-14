import * as http from 'http';
import { AddressInfo } from 'net';
import { S3StorageAdapter } from './s3-storage.adapter';

describe('S3StorageAdapter (RustFS / S3-compatible)', () => {
  let server: http.Server;
  let objects: Map<string, { body: Buffer; contentType: string }>;
  let bucketCreated = false;
  let lastAuthHeader = '';

  beforeAll(async () => {
    objects = new Map();
    server = http.createServer((req, res) => {
      lastAuthHeader = String(req.headers.authorization || '');
      const urlPath = req.url || '/';

      if (urlPath === '/test-bucket' && req.method === 'HEAD') {
        res.statusCode = bucketCreated ? 200 : 404;
        res.end();
        return;
      }

      if (urlPath === '/test-bucket' && req.method === 'PUT') {
        bucketCreated = true;
        res.statusCode = 200;
        res.end();
        return;
      }

      const key = urlPath.replace(/^\/test-bucket\//, '');
      if (req.method === 'PUT') {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          objects.set(key, {
            body: Buffer.concat(chunks),
            contentType: String(req.headers['content-type'] || 'application/octet-stream'),
          });
          res.statusCode = 200;
          res.end();
        });
        return;
      }

      if (req.method === 'GET') {
        const obj = objects.get(key);
        if (!obj) {
          res.statusCode = 404;
          res.end();
          return;
        }
        const range = req.headers.range;
        if (typeof range === 'string' && range.startsWith('bytes=')) {
          const [s, e] = range.replace('bytes=', '').split('-').map(Number);
          const slice = obj.body.subarray(s, e + 1);
          res.statusCode = 206;
          res.setHeader('Content-Type', obj.contentType);
          res.setHeader('Content-Length', String(slice.length));
          res.setHeader('Content-Range', `bytes ${s}-${e}/${obj.body.length}`);
          res.end(slice);
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', obj.contentType);
        res.setHeader('Content-Length', String(obj.body.length));
        res.end(obj.body);
        return;
      }

      if (req.method === 'DELETE') {
        objects.delete(key);
        res.statusCode = 204;
        res.end();
        return;
      }

      res.statusCode = 400;
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('creates bucket, signs requests with AWS4-HMAC-SHA256, uploads, streams ranges, and deletes', async () => {
    const port = (server.address() as AddressInfo).port;
    const adapter = new S3StorageAdapter({
      endpoint: `http://127.0.0.1:${port}`,
      accessKey: 'rustfsadmin',
      secretKey: 'rustfsadmin123',
      bucket: 'test-bucket',
      region: 'us-east-1',
    });

    await adapter.save('videos/demo.mp4', Buffer.from('0123456789'), 'video/mp4');
    expect(bucketCreated).toBe(true);
    expect(lastAuthHeader).toContain('AWS4-HMAC-SHA256');
    expect(lastAuthHeader).toContain('Credential=rustfsadmin/');

    const streamTarget = await adapter.getStreamTarget('videos/demo.mp4', 'bytes=2-5');
    expect(streamTarget).not.toBeNull();
    expect(streamTarget!.statusCode).toBe(206);
    expect(streamTarget!.contentRange).toBe('bytes 2-5/10');

    const chunks: Buffer[] = [];
    for await (const chunk of streamTarget!.stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe('2345');

    const dl = await adapter.getDownloadTarget('videos/demo.mp4');
    expect(dl).toEqual({ kind: 'buffer', buffer: Buffer.from('0123456789') });

    await adapter.delete('videos/demo.mp4');
    expect(await adapter.getStreamTarget('videos/demo.mp4')).toBeNull();
  });
});
