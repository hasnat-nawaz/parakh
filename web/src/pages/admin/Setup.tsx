// Admin "Setup" page: checks that Netlify + AWS are connected, tests the AI,
// lets you chat with the bot brain without WhatsApp, and adds/removes demo laptops.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBox, PageLoader, Section, Spinner, toast } from '../../components/ui';
import { api } from '../../lib/api';

interface Check {
  mode: string;
  region: string;
  table: string;
  bucket: string | null;
  chatModel: string;
  botNumberSet: boolean;
  siteUrl: string;
  missingEnv: string[];
  dynamodb: { ok: boolean; cards?: number; error?: string };
  s3: { ok: boolean; error?: string };
}

function Row({ ok, label, detail }: { ok: boolean | null; label: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3 py-2 text-sm">
      <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs text-white ${ok === null ? 'bg-zinc-300' : ok ? 'bg-emerald-600' : 'bg-red-600'}`}>
        {ok === null ? '?' : ok ? '✓' : '✕'}
      </span>
      <div className="min-w-0">
        <div className="font-medium">{label}</div>
        {detail && <div className="break-words text-xs text-zinc-500">{detail}</div>}
      </div>
    </div>
  );
}

export function Setup() {
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ai, setAi] = useState<{ ok: boolean; reply?: string; error?: string; ms?: number; model: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [chat, setChat] = useState<{ role: 'me' | 'bot'; text: string }[]>([]);
  const [msg, setMsg] = useState('');
  const chatEnd = useRef<HTMLDivElement>(null);
  const testUser = useRef(`website-test-${Math.random().toString(36).slice(2, 7)}`);

  const load = useCallback(() => {
    setError(null);
    api<Check>('/api/admin/check', { admin: true })
      .then(setCheck)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: 'smooth' }); }, [chat]);

  async function testAi() {
    setBusy('ai');
    try {
      setAi(await api('/api/admin/check-ai', { method: 'POST', admin: true }));
    } catch (e) {
      setAi({ ok: false, error: (e as Error).message, model: '' });
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    const text = msg.trim();
    if (!text) return;
    setMsg('');
    setChat((c) => [...c, { role: 'me', text }]);
    setBusy('chat');
    try {
      const r = await api<{ reply: string; handoff?: { reason: string; summary: string } | null }>('/api/admin/test-chat', { admin: true, body: { text, from: testUser.current }, timeoutMs: 20_000 });
      setChat((c) => [...c, { role: 'bot', text: r.reply }]);
      // On real WhatsApp the bot would now message the owner with the buyer's number.
      if (r.handoff) toast(`Owner would be alerted: ${r.handoff.summary}`);
    } catch (e) {
      setChat((c) => [...c, { role: 'bot', text: `⚠ ${(e as Error).message}` }]);
    } finally {
      setBusy(null);
    }
  }

  async function clearChats() {
    if (!confirm('Delete the chat memory of ALL WhatsApp buyers? The bot will treat everyone as a new customer. Cards are not touched.')) return;
    setBusy('clear');
    try {
      const r = await api<{ deleted: number }>('/api/admin/chats', { method: 'DELETE', admin: true, timeoutMs: 40_000 });
      testUser.current = `website-test-${Math.random().toString(36).slice(2, 7)}`;
      setChat([]);
      toast(`Chat memory cleared (${r.deleted} chat${r.deleted === 1 ? '' : 's'})`);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function seed(add: boolean) {
    if (!add && !confirm('Delete all demo laptops (only the ones marked "demo")?')) return;
    setBusy(add ? 'seed' : 'unseed');
    try {
      const r = await api<{ created?: string[]; deleted?: number }>('/api/admin/seed', { method: add ? 'POST' : 'DELETE', admin: true, timeoutMs: 40_000 });
      toast(add ? `${r.created?.length ?? 0} demo laptops added` : `${r.deleted ?? 0} demo laptops deleted`);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Setup check</h1>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!check && !error && <PageLoader text="Checking AWS connection…" />}
      {check && (
        <Section title="Connections" subtitle={`Mode: ${check.mode} · region ${check.region}`} right={<button className="btn-secondary px-3 py-1.5 text-xs" onClick={load}>Re-check</button>}>
          <div className="divide-y divide-zinc-100">
            <Row ok={check.missingEnv.length === 0} label="Netlify environment variables" detail={check.missingEnv.length ? `Missing: ${check.missingEnv.join(', ')}` : 'All required variables are set'} />
            <Row ok={check.dynamodb.ok} label={`DynamoDB table "${check.table}"`} detail={check.dynamodb.ok ? `${check.dynamodb.cards} card(s) in the table` : check.dynamodb.error} />
            <Row ok={check.s3.ok} label={`S3 bucket ${check.bucket ? `"${check.bucket}"` : ''}`} detail={check.s3.ok ? 'Upload + delete test passed' : check.s3.error} />
            <Row ok={check.botNumberSet} label="WhatsApp bot number" detail={check.botNumberSet ? 'Set (used in WhatsApp links and QR codes)' : 'BOT_WHATSAPP_NUMBER missing'} />
            <Row ok={!!check.siteUrl} label="Site address" detail={check.siteUrl || 'PUBLIC_SITE_URL missing'} />
            <Row ok={ai ? ai.ok : null} label={`AI (Bedrock) · ${check.chatModel}`} detail={ai ? (ai.ok ? `Answered "${ai.reply}" in ${ai.ms} ms` : ai.error) : 'Press "Test AI" (costs a fraction of a cent)'} />
          </div>
          <button className="btn-secondary mt-3" disabled={busy === 'ai'} onClick={testAi}>
            {busy === 'ai' && <Spinner />} Test AI
          </button>
          <p className="mt-3 text-xs text-zinc-500">
            The photo AI (vision Lambda) is checked by uploading one photo on a card: it should turn from "AI check chal raha hai" to boxes within ~10 seconds.
          </p>
        </Section>
      )}

      <Section title="Test the WhatsApp bot (without WhatsApp)" subtitle='Same brain as the real bot. Try: "hi", then "I need a laptop for office work under 1 lakh", then "send me the link for the lenovo", then "can I talk to the owner?"'
        right={
          <button className="btn-danger px-3 py-1.5 text-xs" disabled={!!busy} onClick={clearChats}>
            {busy === 'clear' && <Spinner />} Clear all chat memory
          </button>
        }
      >
        <div className="h-72 overflow-y-auto rounded-xl bg-[#efeae2] p-3">
          {chat.length === 0 && <p className="mt-24 text-center text-xs text-zinc-500">Send a message to start</p>}
          {chat.map((m, i) => (
            <div key={i} className={`mb-2 flex ${m.role === 'me' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm shadow-sm ${m.role === 'me' ? 'bg-[#d9fdd3]' : 'bg-white'}`}>{m.text}</div>
            </div>
          ))}
          {busy === 'chat' && <div className="text-xs text-zinc-500">typing…</div>}
          <div ref={chatEnd} />
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input className="field" placeholder="Message…" value={msg} onChange={(e) => setMsg(e.target.value)} />
          <button className="btn-green" disabled={busy === 'chat' || !msg.trim()}>
            Send
          </button>
        </form>
      </Section>

      <Section title="Demo data" subtitle='4 synthetic laptops with sample photos for "Parakh (SYNTHETIC)". Marked as demo; your real cards are never touched.'>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy} onClick={() => seed(true)}>
            {busy === 'seed' && <Spinner />} Add 4 demo laptops
          </button>
          <button className="btn-danger" disabled={!!busy} onClick={() => seed(false)}>
            {busy === 'unseed' && <Spinner />} Delete demo laptops
          </button>
        </div>
      </Section>
    </div>
  );
}
