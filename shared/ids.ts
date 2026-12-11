import { CARD_ID_ALPHABET } from './types';

function randomFrom(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** PK- + 5 characters with no look-alikes (no 0/O, 1/I/L). */
export function newCardId(): string {
  return 'PK-' + randomFrom(CARD_ID_ALPHABET, 5);
}

const ID_ALPHABET = '0123456789abcdefghijkmnpqrstuvwxyz';

export function newFrameId(): string {
  return 'f_' + randomFrom(ID_ALPHABET, 8);
}

export function newDefectId(): string {
  return 'd_' + randomFrom(ID_ALPHABET, 6);
}
