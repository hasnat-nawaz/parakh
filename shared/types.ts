// Shared types and constants used by the website AND the API.
// Keep this file free of Node-only or browser-only code.

export const STEPS = ['lid', 'screen', 'keyboard', 'bottom', 'left', 'right'] as const;
export type Step = (typeof STEPS)[number];

export const SIDES = ['lid', 'screen', 'keyboard', 'bottom', 'left', 'right', 'hinges', 'unknown'] as const;
export type Side = (typeof SIDES)[number];

export const DEFECT_TYPES = [
  'scratch',
  'deep_scratch',
  'crack',
  'chip',
  'dent',
  'dead_pixels',
  'screen_burn',
  'missing_part',
  'worn_keys',
  'broken_hinge',
] as const;
export type DefectType = (typeof DEFECT_TYPES)[number];

export const SEVERITIES = ['light', 'medium', 'heavy'] as const;
export type Severity = (typeof SEVERITIES)[number];

export type CardStatus = 'draft' | 'review' | 'published' | 'sold';

/** Set only when the bot matched a real Easypaisa SMS (same Transaction ID, exact price). */
export interface Sale {
  soldAt: string;
  amountPkr: number;
  method: 'easypaisa';
  transactionId: string;
  /** Buyer's WhatsApp number (digits, e.g. 923001234567), sent by the bot. Admin only. */
  buyerPhone: string | null;
  /** Hashed chat id of the buyer. */
  buyerId: string;
}
export type FrameStatus = 'pending' | 'done' | 'failed';
export type Grade = 'A' | 'B' | 'C';

/** Box is [x1, y1, x2, y2] on a 0-1000 scale (not pixels). */
export type Box = [number, number, number, number];

export interface Defect {
  id: string;
  type: DefectType;
  severity: Severity;
  box: Box;
  confidence: number | null;
  where?: string | null;
  source: 'ai' | 'manual';
  removed: boolean;
}

export interface Frame {
  cardId: string;
  frameId: string;
  s3Key: string | null;
  step: Step;
  side: Side | null;
  width: number | null;
  height: number | null;
  status: FrameStatus;
  error: string | null;
  note: string | null;
  defects: Defect[];
  createdAt: string;
  updatedAt: string;
  analyzedAt?: string | null;
}

export interface DiskInfo {
  type: string | null;
  sizeGb: number | null;
  bus: string | null;
  model: string | null;
  health: string | null;
  wearPct: number | null;
  powerOnHours: number | null;
}

export interface Device {
  type: string;
  make: string | null;
  model: string | null;
  serialLast4: string | null;
  cpu: string | null;
  cores: number | null;
  threads: number | null;
  ramGb: number | null;
  ramType: string | null;
  ramSpeedMTs: number | null;
  ramModules: number | null;
  gpu: string | null;
  os: string | null;
  windowsLicensed: boolean | null;
  screen: {
    sizeInches: number | null;
    resolution: string | null;
    refreshHz: number | null;
    touch: boolean | null;
  };
  battery: {
    healthPct: number | null;
    designMWh: number | null;
    fullMWh: number | null;
    cycles: number | null;
    note: string | null;
  } | null;
  disks: DiskInfo[];
  hardware: {
    camera: boolean | null;
    wifi: boolean | null;
    bluetooth: boolean | null;
    audio: boolean | null;
    tpm: boolean | null;
  };
  userAccountsLeft: number | null;
  notChecked: string[];
  notes: string[];
  probeVersion: string | null;
  collectedAt: string | null;
}

export interface Listing {
  pricePkr: number | null;
  warrantyTerms: string;
  notes: string;
  listingText: string;
}

export interface Card {
  id: string;
  status: CardStatus;
  synthetic: boolean;
  demo: boolean;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  shop: { name: string };
  fingerprint: string;
  device: Device;
  rawProbe?: unknown;
  listing: Listing;
  sale?: Sale | null;
}

export interface Visual {
  grade: Grade | null;
  score: number | null;
  points: number;
  reasons: string[];
  requiredSides: Step[];
  coveredSides: Step[];
  missingSides: Step[];
  warnings: string[];
  pendingCount: number;
  failedCount: number;
  defectCount: number;
}

export interface Links {
  cardUrl: string;
  whatsappUrl: string | null;
  whatsappText: string;
}

/** A photo as the website sees it (with a short-lived image URL). */
export interface FrameView extends Frame {
  imageUrl: string | null;
}

/** What anyone (no login) can see. Never contains serial, raw probe or private notes. */
export interface PublicCard {
  id: string;
  status: CardStatus;
  synthetic: boolean;
  demo: boolean;
  shopName: string;
  publishedAt: string | null;
  device: Omit<Device, 'serialLast4'>;
  visual: Visual;
  listing: { pricePkr: number | null; warrantyTerms: string; listingText: string };
  links: Links;
  frames: FrameView[];
}

/** What the admin sees. */
export interface AdminCard extends Omit<PublicCard, 'device' | 'listing'> {
  createdAt: string;
  updatedAt: string;
  device: Device;
  listing: Listing;
  rawProbe: unknown;
  sale: Sale | null;
}

/** Short row for lists (catalog and admin list). */
export interface CardSummary {
  id: string;
  status: CardStatus;
  demo: boolean;
  title: string;
  cpu: string | null;
  ramGb: number | null;
  storage: string | null;
  screen: string | null;
  batteryPct: number | null;
  grade: Grade | null;
  score: number | null;
  pricePkr: number | null;
  photoCount: number;
  /** Admin list only. */
  sale?: Sale | null;
  pendingCount: number;
  thumbUrl: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  links: Links;
}

export const STEP_INFO: Record<Step, { label: string; short: string; ur: string; en: string }> = {
  lid: { label: 'Lid (back)', short: 'Lid', ur: 'Laptop band karke upar (lid) ki photo lein', en: 'Close the laptop, photo of the lid' },
  screen: { label: 'Screen', short: 'Screen', ur: 'Screen on karke seedhi photo lein', en: 'Turn the screen on, straight photo' },
  keyboard: { label: 'Keyboard', short: 'Keyboard', ur: 'Keyboard aur touchpad ki upar se photo', en: 'Keyboard and touchpad from above' },
  bottom: { label: 'Bottom', short: 'Bottom', ur: 'Laptop ulta karke neeche ki photo', en: 'Flip it over, photo of the bottom' },
  left: { label: 'Left side', short: 'Left side', ur: 'Baayein (left) side ke ports ki photo', en: 'Left side with ports' },
  right: { label: 'Right side', short: 'Right side', ur: 'Daayein (right) side ke ports ki photo', en: 'Right side with ports' },
};

export const DEFECT_LABEL: Record<DefectType, string> = {
  scratch: 'Scratch',
  deep_scratch: 'Deep scratch',
  crack: 'Crack',
  chip: 'Chip',
  dent: 'Dent',
  dead_pixels: 'Dead pixels',
  screen_burn: 'Screen burn',
  missing_part: 'Missing part',
  worn_keys: 'Worn keys',
  broken_hinge: 'Broken hinge',
};

export const CARD_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CARD_ID_RE = /^PK-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
export const CARD_ID_IN_TEXT_RE = /PK-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}/i;
