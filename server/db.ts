// Data access. One DynamoDB table "parakh":
//   Card : pk=CARD#PK-XXXXX  sk=CARD
//   Frame: pk=CARD#PK-XXXXX  sk=FRAME#<frameId>
//   Chat : pk=WA#<whatsapp id> sk=CHAT   (auto-deleted by TTL on expiresAt)
// A second in-memory implementation is used when PARAKH_MOCK=1 (local testing without AWS).

import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
  BatchWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Card, Frame } from '../shared/types';
import type { PayState } from './payFlow';
import { getDdb } from './aws';
import { cfg } from './config';
import { HttpError } from './http';

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  at: string;
}

export interface Chat {
  userId: string;
  activeCardId: string | null;
  messages: ChatMessage[];
  summary: string;
  lastMessageAt: string;
  expiresAt: number;
  /** When the owner was last told about this buyer (one alert per 30 min). */
  handoffAt?: string | null;
  /** Reply language: English by default, Roman Urdu after 2 Roman Urdu messages in a row. */
  lang?: 'en' | 'roman' | 'urdu' | null;
  romanStreak?: number;
  /** Laptops the bot has shown this buyer (newest first), so "the lenovo" can be understood. */
  shownIds?: string[];
  /** What the buyer told us they need (kept for the whole chat): budget, use, brand. */
  prefs?: BuyerPrefs;
  /** Purchase in progress (Easypaisa). */
  pay?: PayState | null;
  /** How many times the buyer asked for a discount (2nd time goes to the staff). */
  discountAsks?: number;
}

/** One "you have received" Easypaisa SMS, forwarded by the owner's phone. pk=PAY#<transactionId> sk=SMS */
export interface Payment {
  transactionId: string;
  amountPkr: number;
  receivedAt: string;
  sender: string;
  /** The SMS text (trimmed), for the owner to check. */
  text: string;
  /** Set once a buyer's purchase used this transaction (a transaction can be used only once). */
  claimedBy?: string | null;
  claimedCardId?: string | null;
  claimedAt?: string | null;
}

export interface CardBundle {
  card: Card;
  frames: Frame[];
}

export interface BuyerPrefs {
  budgetPkr?: number | null;
  uses?: string[];
  brand?: string | null;
  minRamGb?: number | null;
}

export interface Store {
  getBundle(cardId: string): Promise<CardBundle | null>;
  listBundles(): Promise<CardBundle[]>;
  createCard(card: Card): Promise<void>;
  /** Set top-level fields of a card. Fails with 404 if the card doesn't exist. */
  updateCard(cardId: string, fields: Partial<Card>, onlyIfStatus?: Card['status']): Promise<boolean>;
  deleteCardEverything(cardId: string): Promise<void>;
  putFrame(frame: Frame): Promise<void>;
  /** Replace a frame only if nobody changed it since `expectedUpdatedAt`. */
  replaceFrame(frame: Frame, expectedUpdatedAt: string): Promise<void>;
  getFrame(cardId: string, frameId: string): Promise<Frame | null>;
  deleteFrame(cardId: string, frameId: string): Promise<void>;
  getChat(userId: string): Promise<Chat | null>;
  putChat(chat: Chat): Promise<void>;
  /** Delete every WhatsApp chat memory (fresh start). Returns how many were deleted. */
  deleteAllChats(): Promise<number>;
  /** Save a payment SMS. False if this transaction id is already saved. */
  putPayment(p: Payment): Promise<boolean>;
  getPayment(transactionId: string): Promise<Payment | null>;
  /** Mark a payment as used for a purchase. False if it was already used. */
  claimPayment(transactionId: string, by: string, cardId: string): Promise<boolean>;
}

const payKey = (tid: string) => ({ pk: `PAY#${tid}`, sk: 'SMS' });

const cardPk = (id: string) => `CARD#${id}`;
const strip = <T extends Record<string, unknown>>(item: T) => {
  const { pk: _pk, sk: _sk, kind: _kind, ...rest } = item;
  return rest;
};

function isConditionFail(err: unknown) {
  return (err as { name?: string })?.name === 'ConditionalCheckFailedException';
}

// ------------------------------------------------------------------ DynamoDB
class DynamoStore implements Store {
  async putPayment(p: Payment): Promise<boolean> {
    try {
      await getDdb().send(
        new PutCommand({ TableName: this.t, Item: { ...payKey(p.transactionId), kind: 'payment', ...p }, ConditionExpression: 'attribute_not_exists(pk)' }),
      );
      return true;
    } catch (err) {
      if (isConditionFail(err)) return false;
      throw err;
    }
  }

  async getPayment(tid: string): Promise<Payment | null> {
    const out = await getDdb().send(new GetCommand({ TableName: this.t, Key: payKey(tid) }));
    return out.Item ? (strip(out.Item) as unknown as Payment) : null;
  }

  async claimPayment(tid: string, by: string, cardId: string): Promise<boolean> {
    try {
      await getDdb().send(
        new UpdateCommand({
          TableName: this.t,
          Key: payKey(tid),
          UpdateExpression: 'SET claimedBy = :b, claimedCardId = :c, claimedAt = :t',
          ConditionExpression: 'attribute_exists(pk) AND (attribute_not_exists(claimedBy) OR claimedBy = :null)',
          ExpressionAttributeValues: { ':b': by, ':c': cardId, ':t': new Date().toISOString(), ':null': null },
        }),
      );
      return true;
    } catch (err) {
      if (isConditionFail(err)) return false;
      throw err;
    }
  }

  private get t() {
    return cfg().table;
  }

  async getBundle(cardId: string): Promise<CardBundle | null> {
    const items: Record<string, unknown>[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const out = await getDdb().send(
        new QueryCommand({
          TableName: this.t,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': cardPk(cardId) },
          ExclusiveStartKey: start,
        }),
      );
      items.push(...((out.Items as Record<string, unknown>[]) ?? []));
      start = out.LastEvaluatedKey;
    } while (start);
    const cardItem = items.find((i) => i.sk === 'CARD');
    if (!cardItem) return null;
    const frames = items.filter((i) => String(i.sk).startsWith('FRAME#')).map((i) => strip(i) as unknown as Frame);
    return { card: strip(cardItem) as unknown as Card, frames: sortFrames(frames) };
  }

  async listBundles(): Promise<CardBundle[]> {
    const items: Record<string, unknown>[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const out = await getDdb().send(
        new ScanCommand({
          TableName: this.t,
          FilterExpression: 'begins_with(pk, :p)',
          ExpressionAttributeValues: { ':p': 'CARD#' },
          ExclusiveStartKey: start,
        }),
      );
      items.push(...((out.Items as Record<string, unknown>[]) ?? []));
      start = out.LastEvaluatedKey;
    } while (start);
    return groupBundles(items);
  }

  async createCard(card: Card): Promise<void> {
    try {
      await getDdb().send(
        new PutCommand({
          TableName: this.t,
          Item: { pk: cardPk(card.id), sk: 'CARD', kind: 'card', ...card },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
    } catch (err) {
      if (isConditionFail(err)) throw new HttpError(409, 'Card id already exists', 'id_taken');
      throw err;
    }
  }

  async updateCard(cardId: string, fields: Partial<Card>, onlyIfStatus?: Card['status']): Promise<boolean> {
    const entries = Object.entries(fields).filter(([, v]) => v !== undefined);
    if (!entries.length) return true;
    const names: Record<string, string> = { '#pk': 'pk' };
    const values: Record<string, unknown> = {};
    const sets = entries.map(([k, v], i) => {
      names[`#f${i}`] = k;
      values[`:v${i}`] = v;
      return `#f${i} = :v${i}`;
    });
    let condition = 'attribute_exists(#pk)';
    if (onlyIfStatus) {
      names['#st'] = 'status';
      values[':st'] = onlyIfStatus;
      condition += ' AND #st = :st';
    }
    try {
      await getDdb().send(
        new UpdateCommand({
          TableName: this.t,
          Key: { pk: cardPk(cardId), sk: 'CARD' },
          UpdateExpression: 'SET ' + sets.join(', '),
          ConditionExpression: condition,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        }),
      );
      return true;
    } catch (err) {
      if (isConditionFail(err)) {
        if (onlyIfStatus) return false;
        throw new HttpError(404, 'Card not found', 'not_found');
      }
      throw err;
    }
  }

  async deleteCardEverything(cardId: string): Promise<void> {
    const out = await getDdb().send(
      new QueryCommand({
        TableName: this.t,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': cardPk(cardId) },
        ProjectionExpression: 'pk, sk',
      }),
    );
    const keys = (out.Items ?? []).map((i) => ({ pk: i.pk, sk: i.sk }));
    for (let i = 0; i < keys.length; i += 25) {
      let req = { [this.t]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) } as Record<string, any>;
      for (let attempt = 0; attempt < 5 && req && Object.keys(req).length; attempt++) {
        const res = await getDdb().send(new BatchWriteCommand({ RequestItems: req }));
        req = res.UnprocessedItems ?? {};
        if (Object.keys(req).length) await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
      }
    }
  }

  async putFrame(frame: Frame): Promise<void> {
    await getDdb().send(
      new PutCommand({
        TableName: this.t,
        Item: { pk: cardPk(frame.cardId), sk: `FRAME#${frame.frameId}`, kind: 'frame', ...frame },
      }),
    );
  }

  async replaceFrame(frame: Frame, expectedUpdatedAt: string): Promise<void> {
    try {
      await getDdb().send(
        new PutCommand({
          TableName: this.t,
          Item: { pk: cardPk(frame.cardId), sk: `FRAME#${frame.frameId}`, kind: 'frame', ...frame },
          ConditionExpression: 'attribute_exists(pk) AND updatedAt = :u',
          ExpressionAttributeValues: { ':u': expectedUpdatedAt },
        }),
      );
    } catch (err) {
      if (isConditionFail(err)) throw new HttpError(409, 'This photo was just updated (AI finished?). Refresh and try again.', 'conflict');
      throw err;
    }
  }

  async getFrame(cardId: string, frameId: string): Promise<Frame | null> {
    const out = await getDdb().send(new GetCommand({ TableName: this.t, Key: { pk: cardPk(cardId), sk: `FRAME#${frameId}` } }));
    return out.Item ? (strip(out.Item) as unknown as Frame) : null;
  }

  async deleteFrame(cardId: string, frameId: string): Promise<void> {
    await getDdb().send(new DeleteCommand({ TableName: this.t, Key: { pk: cardPk(cardId), sk: `FRAME#${frameId}` } }));
  }

  async getChat(userId: string): Promise<Chat | null> {
    const out = await getDdb().send(new GetCommand({ TableName: this.t, Key: { pk: `WA#${userId}`, sk: 'CHAT' } }));
    if (!out.Item) return null;
    const chat = strip(out.Item) as unknown as Chat;
    // TTL deletion can lag up to ~48h; treat expired chats as gone.
    if (chat.expiresAt && chat.expiresAt < Date.now() / 1000) return null;
    return chat;
  }

  async putChat(chat: Chat): Promise<void> {
    await getDdb().send(
      new PutCommand({ TableName: this.t, Item: { pk: `WA#${chat.userId}`, sk: 'CHAT', kind: 'chat', ...chat } }),
    );
  }

  async deleteAllChats(): Promise<number> {
    const keys: { pk: unknown; sk: unknown }[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const out = await getDdb().send(
        new ScanCommand({
          TableName: this.t,
          FilterExpression: 'begins_with(pk, :p)',
          ExpressionAttributeValues: { ':p': 'WA#' },
          ProjectionExpression: 'pk, sk',
          ExclusiveStartKey: start,
        }),
      );
      keys.push(...(out.Items ?? []).map((i) => ({ pk: i.pk, sk: i.sk })));
      start = out.LastEvaluatedKey;
    } while (start);
    for (let i = 0; i < keys.length; i += 25) {
      let req = { [this.t]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) } as Record<string, any>;
      for (let attempt = 0; attempt < 5 && req && Object.keys(req).length; attempt++) {
        const res = await getDdb().send(new BatchWriteCommand({ RequestItems: req }));
        req = res.UnprocessedItems ?? {};
        if (Object.keys(req).length) await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
      }
    }
    return keys.length;
  }
}

// ------------------------------------------------------------------ In-memory (mock mode)
const mem = new Map<string, Record<string, unknown>>();
const k = (pk: string, sk: string) => `${pk}|${sk}`;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

class MemoryStore implements Store {
  async putPayment(p: Payment) {
    const key = k(payKey(p.transactionId).pk, 'SMS');
    if (mem.has(key)) return false;
    mem.set(key, clone({ ...payKey(p.transactionId), ...p }));
    return true;
  }
  async getPayment(tid: string) {
    const v = mem.get(k(payKey(tid).pk, 'SMS'));
    return v ? (strip(clone(v)) as unknown as Payment) : null;
  }
  async claimPayment(tid: string, by: string, cardId: string) {
    const v = mem.get(k(payKey(tid).pk, 'SMS'));
    if (!v || v.claimedBy) return false;
    Object.assign(v, { claimedBy: by, claimedCardId: cardId, claimedAt: new Date().toISOString() });
    return true;
  }
  async getBundle(cardId: string) {
    const items = [...mem.values()].filter((i) => i.pk === cardPk(cardId));
    const c = items.find((i) => i.sk === 'CARD');
    if (!c) return null;
    const frames = items.filter((i) => String(i.sk).startsWith('FRAME#')).map((i) => strip(clone(i)) as unknown as Frame);
    return { card: strip(clone(c)) as unknown as Card, frames: sortFrames(frames) };
  }
  async listBundles() {
    return groupBundles([...mem.values()].filter((i) => String(i.pk).startsWith('CARD#')).map(clone));
  }
  async createCard(card: Card) {
    if (mem.has(k(cardPk(card.id), 'CARD'))) throw new HttpError(409, 'Card id already exists', 'id_taken');
    mem.set(k(cardPk(card.id), 'CARD'), clone({ pk: cardPk(card.id), sk: 'CARD', ...card }));
  }
  async updateCard(cardId: string, fields: Partial<Card>, onlyIfStatus?: Card['status']) {
    const cur = mem.get(k(cardPk(cardId), 'CARD'));
    if (!cur) {
      if (onlyIfStatus) return false;
      throw new HttpError(404, 'Card not found', 'not_found');
    }
    if (onlyIfStatus && cur.status !== onlyIfStatus) return false;
    for (const [key, v] of Object.entries(fields)) if (v !== undefined) cur[key] = clone(v);
    return true;
  }
  async deleteCardEverything(cardId: string) {
    for (const [key, v] of mem) if (v.pk === cardPk(cardId)) mem.delete(key);
  }
  async putFrame(frame: Frame) {
    mem.set(k(cardPk(frame.cardId), `FRAME#${frame.frameId}`), clone({ pk: cardPk(frame.cardId), sk: `FRAME#${frame.frameId}`, ...frame }));
  }
  async replaceFrame(frame: Frame, expectedUpdatedAt: string) {
    const cur = mem.get(k(cardPk(frame.cardId), `FRAME#${frame.frameId}`));
    if (!cur || cur.updatedAt !== expectedUpdatedAt) throw new HttpError(409, 'This photo was just updated. Refresh and try again.', 'conflict');
    await this.putFrame(frame);
  }
  async getFrame(cardId: string, frameId: string) {
    const f = mem.get(k(cardPk(cardId), `FRAME#${frameId}`));
    return f ? (strip(clone(f)) as unknown as Frame) : null;
  }
  async deleteFrame(cardId: string, frameId: string) {
    mem.delete(k(cardPk(cardId), `FRAME#${frameId}`));
  }
  async getChat(userId: string) {
    const c = mem.get(k(`WA#${userId}`, 'CHAT'));
    return c ? (strip(clone(c)) as unknown as Chat) : null;
  }
  async putChat(chat: Chat) {
    mem.set(k(`WA#${chat.userId}`, 'CHAT'), clone({ pk: `WA#${chat.userId}`, sk: 'CHAT', ...chat }));
  }
  async deleteAllChats() {
    let n = 0;
    for (const [key, v] of mem) if (String(v.pk).startsWith('WA#')) (mem.delete(key), n++);
    return n;
  }
}

// ------------------------------------------------------------------ helpers
const STEP_ORDER = ['lid', 'screen', 'keyboard', 'bottom', 'left', 'right'];
function sortFrames(frames: Frame[]): Frame[] {
  return frames.sort((a, b) => STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step) || a.createdAt.localeCompare(b.createdAt));
}

function groupBundles(items: Record<string, unknown>[]): CardBundle[] {
  const byPk = new Map<string, { card?: Card; frames: Frame[] }>();
  for (const i of items) {
    const pk = String(i.pk);
    const entry = byPk.get(pk) ?? { frames: [] };
    if (i.sk === 'CARD') entry.card = strip(i) as unknown as Card;
    else if (String(i.sk).startsWith('FRAME#')) entry.frames.push(strip(i) as unknown as Frame);
    byPk.set(pk, entry);
  }
  return [...byPk.values()]
    .filter((e): e is { card: Card; frames: Frame[] } => !!e.card)
    .map((e) => ({ card: e.card, frames: sortFrames(e.frames) }))
    .sort((a, b) => b.card.createdAt.localeCompare(a.card.createdAt));
}

let store: Store | null = null;
export function db(): Store {
  if (!store) store = cfg().mock ? new MemoryStore() : new DynamoStore();
  return store;
}
