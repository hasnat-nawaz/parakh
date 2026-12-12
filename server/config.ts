// All settings come from environment variables (set them in Netlify -> Site configuration -> Environment variables).
// Read lazily so a changed env var is picked up on the next cold start.

export function cfg() {
  const e = process.env;
  return {
    mock: e.PARAKH_MOCK === '1',
    region: e.PARAKH_AWS_REGION || 'ap-southeast-2',
    accessKeyId: e.PARAKH_AWS_ACCESS_KEY_ID || '',
    secretAccessKey: e.PARAKH_AWS_SECRET_ACCESS_KEY || '',
    table: e.PARAKH_TABLE || 'parakh',
    bucket: e.PARAKH_BUCKET || '',
    chatModel: e.PARAKH_CHAT_MODEL || 'apac.amazon.nova-lite-v1:0',
    // Finds the laptop's edges so the photo background can be made white. Defaults to the chat model.
    outlineModel: e.PARAKH_OUTLINE_MODEL || e.PARAKH_CHAT_MODEL || 'apac.amazon.nova-lite-v1:0',
    adminUser: e.ADMIN_USERNAME || 'admin',
    adminPassword: e.ADMIN_PASSWORD || (e.PARAKH_MOCK === '1' ? 'local-demo' : ''),
    probeKey: e.PROBE_KEY || '',
    botKey: e.BOT_KEY || '',
    botNumber: (e.BOT_WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    publicSiteUrl: (e.PUBLIC_SITE_URL || e.URL || '').replace(/\/+$/, ''),
    shopName: e.SHOP_NAME || 'Parakh (SYNTHETIC)',
    // Easypaisa payments through the bot. Off until EASYPAISA_NUMBER is set.
    easypaisaNumber: (e.EASYPAISA_NUMBER || '').replace(/[^\d]/g, ''),
    easypaisaName: (e.EASYPAISA_NAME || '').trim().slice(0, 60),
    // Secret the SMS forwarder app sends in the X-Sms-Key header.
    smsKey: (e.SMS_KEY || '').trim(),
  };
}

export type Config = ReturnType<typeof cfg>;

/** Names of required env vars that are missing (values are never returned). */
export function missingEnv(): string[] {
  const c = cfg();
  if (c.mock) return [];
  const need: [string, string][] = [
    ['PARAKH_AWS_ACCESS_KEY_ID', c.accessKeyId],
    ['PARAKH_AWS_SECRET_ACCESS_KEY', c.secretAccessKey],
    ['PARAKH_BUCKET', c.bucket],
    ['PROBE_KEY', c.probeKey],
    ['BOT_KEY', c.botKey],
    ['BOT_WHATSAPP_NUMBER', c.botNumber],
  ];
  return need.filter(([, v]) => !v).map(([k]) => k);
}
