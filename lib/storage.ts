/**
 * Where uploaded product images live. The database only stores the URL.
 *  - VercelBlobStorage: used when BLOB_READ_WRITE_TOKEN is set (production on Vercel).
 *  - LocalStorage: files in ./uploads, served by app/uploads/[...path]/route.ts
 *    (local development / self-hosting). Vercel's filesystem is read-only, so
 *    production on Vercel needs a Blob store.
 * To move to S3/R2 later, add another class implementing StorageService.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { UserFacingError } from './db';

export interface StorageService {
  upload(file: File, folder: string): Promise<string>;
  remove(url: string): Promise<void>;
}

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const EXT_BY_TYPE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
type ImageType = keyof typeof EXT_BY_TYPE;

/** Trust the file's bytes, not the browser-supplied MIME type. */
function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function readValidatedImage(file: File): Promise<{ bytes: Uint8Array; type: ImageType }> {
  if (file.size === 0) throw new UserFacingError('Empty file');
  if (file.size > MAX_IMAGE_BYTES) throw new UserFacingError(`${file.name}: image must be 4 MB or smaller`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) throw new UserFacingError(`${file.name}: only JPEG, PNG or WebP images are allowed`);
  return { bytes, type };
}

// Paths are written as path.join(process.cwd(), 'uploads', ...) so the
// bundler only traces the uploads folder, not the whole project.
class LocalStorage implements StorageService {
  async upload(file: File, folder: string): Promise<string> {
    if (!/^[a-z0-9-]+$/.test(folder)) throw new Error('Invalid upload folder');
    const { bytes, type } = await readValidatedImage(file);
    const name = `${randomUUID()}.${EXT_BY_TYPE[type]}`;
    await mkdir(path.join(process.cwd(), 'uploads', folder), { recursive: true });
    await writeFile(path.join(process.cwd(), 'uploads', folder, name), bytes);
    return `/uploads/${folder}/${name}`;
  }

  async remove(url: string): Promise<void> {
    if (!url.startsWith('/uploads/')) return; // bundled /assets images are never deleted
    const root = path.join(process.cwd(), 'uploads');
    const target = path.join(process.cwd(), 'uploads', path.normalize(url.slice('/uploads/'.length)));
    if (!target.startsWith(root + path.sep)) return;
    await unlink(target).catch(() => undefined);
  }
}

class VercelBlobStorage implements StorageService {
  async upload(file: File, folder: string): Promise<string> {
    const { bytes, type } = await readValidatedImage(file);
    const { put } = await import('@vercel/blob');
    const blob = await put(`${folder}/${randomUUID()}.${EXT_BY_TYPE[type]}`, Buffer.from(bytes), { access: 'public', contentType: type });
    return blob.url;
  }

  async remove(url: string): Promise<void> {
    if (!url.includes('.blob.vercel-storage.com/')) return;
    const { del } = await import('@vercel/blob');
    await del(url).catch(() => undefined);
  }
}

export function getStorage(): StorageService {
  if (process.env.BLOB_READ_WRITE_TOKEN) return new VercelBlobStorage();
  if (process.env.VERCEL) {
    throw new UserFacingError('Image upload needs a Vercel Blob store: Vercel → Storage → Create Blob store, then redeploy.');
  }
  return new LocalStorage();
}
