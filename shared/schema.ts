// zod schemas for every API request body. The API validates all input with these.
import { z } from 'zod';
import { DEFECT_TYPES, SEVERITIES, STEPS } from './types';

const box = z
  .tuple([z.number(), z.number(), z.number(), z.number()])
  .transform((b) => {
    const c = b.map((v) => Math.max(0, Math.min(1000, Math.round(v)))) as [number, number, number, number];
    return [Math.min(c[0], c[2]), Math.min(c[1], c[3]), Math.max(c[0], c[2]), Math.max(c[1], c[3])] as [number, number, number, number];
  })
  .refine((b) => b[2] - b[0] >= 5 && b[3] - b[1] >= 5, 'Box is too small');

export const loginSchema = z.object({
  username: z.string().max(100),
  password: z.string().max(200),
});

export const uploadUrlsSchema = z.object({
  files: z
    .array(
      z.object({
        step: z.enum(STEPS),
        contentType: z.literal('image/jpeg').default('image/jpeg'),
        width: z.number().int().positive().max(10000).optional(),
        height: z.number().int().positive().max(10000).optional(),
      }),
    )
    .min(1)
    .max(12),
});

export const outlineSchema = z.object({
  /** Small JPEG of the photo, base64 (no "data:" prefix). */
  image: z.string().min(100).max(900_000),
  width: z.number().int().min(32).max(2000),
  height: z.number().int().min(32).max(2000),
});

const defectRef = z.object({ frameId: z.string().min(3).max(40), defectId: z.string().min(1).max(40) });

export const patchCardSchema = z.object({
  listing: z
    .object({
      pricePkr: z.number().int().min(0).max(100_000_000).nullable().optional(),
      warrantyTerms: z.string().max(300).optional(),
      notes: z.string().max(1000).optional(),
      listingText: z.string().max(3000).optional(),
    })
    .optional(),
  removeDefects: z.array(defectRef).max(100).optional(),
  restoreDefects: z.array(defectRef).max(100).optional(),
  addDefects: z
    .array(
      z.object({
        frameId: z.string().min(3).max(40),
        type: z.enum(DEFECT_TYPES),
        severity: z.enum(SEVERITIES),
        box,
      }),
    )
    .max(50)
    .optional(),
});

export const publishSchema = z.object({
  pricePkr: z.number().int().min(1, 'Please enter a price').max(100_000_000),
  warrantyTerms: z.string().max(300).default(''),
  notes: z.string().max(1000).default(''),
});

export const chatSchema = z.object({
  from: z.string().min(3).max(120),
  text: z.string().max(4000),
  /** Set by the bot when the buyer sent something that is not text (image, voice note, ...). */
  media: z.string().max(40).nullish(),
  /** The photo itself (base64), when the buyer sent an image. */
  image: z.object({ data: z.string().min(10).max(5_600_000), mime: z.string().max(40) }).nullish(),
  /** Buyer's WhatsApp number, digits only. Used only to record a confirmed sale. */
  phone: z.string().regex(/^\d{6,20}$/).nullish(),
  /** Automatic re-check ~60 s after a payment was not found yet. */
  recheck: z.boolean().optional(),
});

export const testChatSchema = z.object({
  text: z.string().min(1).max(1000),
  from: z.string().max(120).optional(),
});

export type PatchCardBody = z.infer<typeof patchCardSchema>;
