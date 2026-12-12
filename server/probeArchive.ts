import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

interface SealedProbeArchive {
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export function sealProbeArchive(zip: Buffer, probeKey: string): SealedProbeArchive {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', scryptSync(probeKey, salt, 32), iv);
  const ciphertext = Buffer.concat([cipher.update(zip), cipher.final()]);
  return {
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function openProbeArchive(archive: SealedProbeArchive, probeKey: string): Buffer {
  const key = scryptSync(probeKey, Buffer.from(archive.salt, 'base64'), 32);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(archive.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(archive.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(archive.ciphertext, 'base64')), decipher.final()]);
}
