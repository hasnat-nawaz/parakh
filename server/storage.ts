// S3 photo storage. Files never pass through Netlify: the browser uploads straight
// to S3 with a short-lived "presigned" URL, and reads photos with presigned GET URLs.
import { CopyObjectCommand, DeleteObjectsCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getS3 } from './aws';
import { cfg } from './config';
import { HttpError } from './http';

export const frameKey = (cardId: string, frameId: string) => `cards/${cardId}/frames/${frameId}.jpg`;

export async function presignPut(key: string, contentType = 'image/jpeg'): Promise<string> {
  const c = cfg();
  if (c.mock) return `/api/_mock/s3/${key}`;
  if (!c.bucket) throw new HttpError(500, 'PARAKH_BUCKET is not set in Netlify environment variables.', 'config');
  return getSignedUrl(getS3(), new PutObjectCommand({ Bucket: c.bucket, Key: key, ContentType: contentType }), { expiresIn: 900 });
}

export async function presignGet(key: string | null): Promise<string | null> {
  if (!key) return null;
  const c = cfg();
  if (c.mock) return `/api/_mock/s3/${key}`;
  if (!c.bucket) return null;
  return getSignedUrl(getS3(), new GetObjectCommand({ Bucket: c.bucket, Key: key }), { expiresIn: 3600 });
}

export async function deleteObjects(keys: (string | null)[]): Promise<void> {
  const list = keys.filter((x): x is string => !!x);
  if (!list.length) return;
  const c = cfg();
  if (c.mock) {
    for (const key of list) mockObjects.delete(key);
    return;
  }
  for (let i = 0; i < list.length; i += 1000) {
    await getS3().send(
      new DeleteObjectsCommand({ Bucket: c.bucket, Delete: { Objects: list.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } }),
    );
  }
}

/** Re-run the vision Lambda: copying the object onto itself fires a new S3 "ObjectCreated" event. */
export async function retriggerAnalysis(key: string): Promise<void> {
  const c = cfg();
  if (c.mock) return;
  await getS3().send(
    new CopyObjectCommand({
      Bucket: c.bucket,
      Key: key,
      CopySource: `${c.bucket}/${key}`,
      MetadataDirective: 'REPLACE',
      ContentType: 'image/jpeg',
      Metadata: { retriggered: new Date().toISOString() },
    }),
  );
}

// ---- mock mode only: in-memory "S3" so the full flow works on a laptop without AWS
export const mockObjects = new Map<string, Uint8Array>();
