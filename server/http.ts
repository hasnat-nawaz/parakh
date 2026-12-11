import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders },
  });
}

/** Read a JSON body safely. Throws a clean 400 instead of crashing. */
export async function readJson(req: Request, maxBytes = 300_000): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, 'Request body is too large');
  if (!text.trim()) return {};
  try {
    // Windows PowerShell may add a UTF-8 BOM at the start. Strip it.
    return JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new HttpError(400, 'Body is not valid JSON', 'bad_json');
  }
}

/** Turn any thrown error into a JSON response with a message a non-programmer can act on. */
export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return json({ error: err.message, code: err.code }, err.status);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const where = first?.path?.length ? `${first.path.join('.')}: ` : '';
    return json({ error: `Invalid input. ${where}${first?.message ?? ''}`.trim(), code: 'invalid_input', issues: err.issues }, 400);
  }
  const e = err as { name?: string; message?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  const name = e?.name || e?.Code || 'Error';
  const msg = e?.message || String(err);
  console.error('[parakh] error', name, msg);
  const hints: Record<string, string> = {
    ResourceNotFoundException: 'DynamoDB table not found. Check PARAKH_TABLE and PARAKH_AWS_REGION in Netlify.',
    UnrecognizedClientException: 'AWS access key is wrong. Check PARAKH_AWS_ACCESS_KEY_ID in Netlify.',
    InvalidSignatureException: 'AWS secret key is wrong. Check PARAKH_AWS_SECRET_ACCESS_KEY in Netlify.',
    SignatureDoesNotMatch: 'AWS secret key is wrong. Check PARAKH_AWS_SECRET_ACCESS_KEY in Netlify.',
    InvalidAccessKeyId: 'AWS access key is wrong. Check PARAKH_AWS_ACCESS_KEY_ID in Netlify.',
    AccessDeniedException: 'AWS said "access denied". Check the IAM policy of user parakh-netlify (and Bedrock model access).',
    AccessDenied: 'AWS said "access denied". Check the IAM policy of user parakh-netlify.',
    NoSuchBucket: 'S3 bucket not found. Check PARAKH_BUCKET in Netlify.',
    ValidationException: 'AWS rejected the request (often a wrong Bedrock model id). Check PARAKH_CHAT_MODEL.',
    ThrottlingException: 'AWS is busy (too many requests). Try again in a few seconds.',
    ProvisionedThroughputExceededException: 'DynamoDB is busy. Try again in a few seconds.',
    TimeoutError: 'AI took too long to answer. Try again.',
    AbortError: 'AI took too long to answer. Try again.',
  };
  const hint = hints[name];
  return json({ error: hint ? `${hint} (${name}: ${msg})` : `Server error: ${name}: ${msg}`, code: name }, hint && name.includes('Throttl') ? 503 : 500);
}
