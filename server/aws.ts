// AWS clients, created once per warm function and reused.
// Netlify reserves AWS_* env names, so we pass PARAKH_AWS_* credentials explicitly.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { cfg } from './config';

let ddb: DynamoDBDocumentClient | null = null;
let s3: S3Client | null = null;
let bedrock: BedrockRuntimeClient | null = null;

function common() {
  const c = cfg();
  return {
    region: c.region,
    credentials: c.accessKeyId && c.secretAccessKey ? { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey } : undefined,
    maxAttempts: 2,
  };
}

export function getDdb(): DynamoDBDocumentClient {
  if (!ddb) {
    ddb = DynamoDBDocumentClient.from(new DynamoDBClient(common()), {
      marshallOptions: { removeUndefinedValues: true, convertClassInstanceToMap: true },
    });
  }
  return ddb;
}

export function getS3(): S3Client {
  if (!s3) {
    s3 = new S3Client({
      ...common(),
      // IMPORTANT: newer SDKs add a CRC32 checksum to presigned URLs, which makes
      // browser uploads fail. Only add checksums when S3 really requires them.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return s3;
}

export function getBedrock(): BedrockRuntimeClient {
  if (!bedrock) bedrock = new BedrockRuntimeClient({ ...common(), maxAttempts: 2 });
  return bedrock;
}
