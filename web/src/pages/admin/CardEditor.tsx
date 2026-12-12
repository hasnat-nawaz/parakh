// Card editor: the shopkeeper's main screen for one laptop.
// 1) device summary (from the probe)  2) 6 guided photos  3) AI results with editable boxes
// 4) price / warranty / notes + listing text  5) Publish (human approval)  6) QR codes + links
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deviceTitle, formatPkr } from '../../../../shared/format';
import { sidesWithoutPhoto } from '../../../../shared/grading';
import { DEFECT_LABEL, STEPS, STEP_INFO, type AdminCard, type Box, type DefectType, type FrameView, type Severity, type Step } from '../../../../shared/types';
import { FullSpecs, HealthBlock, KeySpecs, NotCheckedList } from '../../components/DeviceSpecs';
import { PhotoView } from '../../components/PhotoView';
import { QrBlock } from '../../components/QrBlock';
import { CopyButton, ErrorBox, PageLoader, ScoreChip, Section, Spinner, StatusChip, toast } from '../../components/ui';
import { api, putToS3 } from '../../lib/api';
import { prepareFile } from '../../lib/image';

const STUCK_MS = 150_000; // the photo AI retries by itself for up to ~2 min

export function CardEditor() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const [card, setCardRaw] = useState<AdminCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slot, setSlot] = useState<Partial<Record<Step, string>>>({});
  const [sel, setSel] = useState<Step | null>(null);
  // One hidden file picker for the side list: clicking a side with no real photo opens it.
  const pickRef = useRef<HTMLInputElement>(null);
  const pickStep = useRef<Step | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ price: '', warranty: '', notes: '', listingText: '' });
  const formLoaded = useRef(false);
  // Background blur (web/src/lib/image.ts) is switched off and hidden. Set to true to use it again.
  const cleanBg = false;
  // S3 gives a new signed photo URL on every load. Keep the first one (valid 1 hour) so the
  // 3-second polling doesn't re-download every photo.
  const urlCache = useRef(new Map<string, { url: string; at: number }>());
  const setCard = useCallback((c: AdminCard) => {
    const now = Date.now();
    const frames = c.frames.map((f) => {
      if (!f.imageUrl || !f.s3Key) return f;
      const key = `${f.frameId}|${f.s3Key}`;
      const hit = urlCache.current.get(key);
      if (hit && now - hit.at < 45 * 60_000) return { ...f, imageUrl: hit.url };
      urlCache.current.set(key, { url: f.imageUrl, at: now });
      return f;
    });
    setCardRaw({ ...c, frames });
  }, []);

  const load = useCallback(async () => {
    try {
      const c = await api<AdminCard>(`/api/cards/${id}`, { admin: true });
      setCard(c);
      setError(null);
      if (!formLoaded.current) {
        formLoaded.current = true;
        setForm({
          price: c.listing.pricePkr ? String(c.listing.pricePkr) : '',
          warranty: c.listing.warrantyTerms,
          notes: c.listing.notes,
          listingText: c.listing.listingText,
        });
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id, setCard]);

  useEffect(() => {
    formLoaded.current = false;
    load();
  }, [load]);

  // Poll every 3 s while the AI is still checking photos.
  const pending = card?.frames.some((f) => f.status === 'pending') ?? false;
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [pending, load]);

  if (error && !card) return <ErrorBox message={error} onRetry={load} />;
  if (!card) return <PageLoader />;

  const d = card.device;
  const v = card.visual;
  const framesByStep = (s: Step) => card.frames.filter((f) => f.step === s);
  // The photo shown for a side: a real uploaded one first (newest), else the sample.
  const frameFor = (s: Step): FrameView | undefined => {
    const list = framesByStep(s);
    return list.filter((f) => f.s3Key).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? list[0];
  };
  const doneFrames = card.frames.filter((f) => f.status === 'done');
  const selStep: Step = sel ?? doneFrames[0]?.step ?? card.frames[0]?.step ?? STEPS[0];
  const selectedFrame = frameFor(selStep) ?? null;
  const selBusy = slot[selStep];
  const isStuck = (f: FrameView) => f.status === 'pending' && Date.now() - new Date(f.updatedAt).getTime() > STUCK_MS;
  const photoCount = STEPS.filter((s) => framesByStep(s).some((f) => f.status !== 'failed')).length;
  const posterPhoto = (card.frames.find((f) => f.step === 'screen' && f.imageUrl) ?? card.frames.find((f) => f.imageUrl))?.imageUrl ?? null;

  async function upload(step: Step, file: File) {
    const old = framesByStep(step);
    setSlot((s) => ({ ...s, [step]: file.type.startsWith('video/') ? 'Finding the clearest frame…' : 'Preparing the photo…' }));
    let newFrameId: string | null = null;
    try {
      const prepared = await prepareFile(file, {
        onProgress: (pct) => setSlot((s) => ({ ...s, [step]: `Finding the clearest frame… ${pct}%` })),
        onStage: (message) => setSlot((s) => ({ ...s, [step]: message })),
        findOutline: cleanBg
          ? (image, width, height) =>
              api<{ points: [number, number][] | null }>(`/api/cards/${id}/outline`, { admin: true, body: { image, width, height }, timeoutMs: 15_000 })
                .then((r) => r.points)
                .catch(() => null)
          : undefined,
      });
      setSlot((s) => ({ ...s, [step]: 'Uploading…' }));
      const { uploads } = await api<{ uploads: { frameId: string; uploadUrl: string }[] }>(`/api/cards/${id}/upload-urls`, {
        admin: true,
        body: { files: [{ step, contentType: 'image/jpeg', width: prepared.width, height: prepared.height }] },
      });
      newFrameId = uploads[0].frameId;
      await putToS3(uploads[0].uploadUrl, prepared.blob);
      // Replace: remove the older photo(s) of this side only after the new one is safely uploaded.
      for (const f of old) await api(`/api/cards/${id}/frames/${f.frameId}`, { method: 'DELETE', admin: true }).catch(() => undefined);
      setSel(step);
      toast(
        cleanBg && !prepared.cleaned
          ? `${STEP_INFO[step].short}: could not find the laptop, so the photo was uploaded without blur. AI check started.`
          : `${STEP_INFO[step].short}: photo uploaded. AI check started.`,
      );
    } catch (err) {
      if (newFrameId) await api(`/api/cards/${id}/frames/${newFrameId}`, { method: 'DELETE', admin: true }).catch(() => undefined);
      toast((err as Error).message, 'error');
    } finally {
      setSlot((s) => ({ ...s, [step]: undefined }));
      load();
    }
  }

  async function deleteFrame(f: FrameView) {
    if (!confirm(`Delete the ${STEP_INFO[f.step].short} photo?`)) return;
    try {
      setCard(await api<AdminCard>(`/api/cards/${id}/frames/${f.frameId}`, { method: 'DELETE', admin: true }));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function retry(f: FrameView) {
    try {
      setCard(await api<AdminCard>(`/api/cards/${id}/frames/${f.frameId}/retry`, { method: 'POST', admin: true }));
      toast('AI check started again');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function patch(body: unknown, okMsg?: string) {
    try {
      setCard(await api<AdminCard>(`/api/cards/${id}`, { method: 'PATCH', admin: true, body }));
      if (okMsg) toast(okMsg);
    } catch (err) {
      toast((err as Error).message, 'error');
      load();
    }
  }

  const toggleDefect = (frameId: string, defectId: string, removed: boolean) =>
    patch(removed ? { removeDefects: [{ frameId, defectId }] } : { restoreDefects: [{ frameId, defectId }] });
  const addDefect = (frameId: string, x: { type: DefectType; severity: Severity; box: Box }) => patch({ addDefects: [{ frameId, ...x }] }, 'Box added');

  const priceNum = Number(form.price.replace(/[^\d]/g, ''));
  const noPhoto = sidesWithoutPhoto(card.frames);

  async function saveListing() {
    setSaving(true);
    await patch(
      { listing: { pricePkr: priceNum || null, warrantyTerms: form.warranty, notes: form.notes, listingText: form.listingText } },
      'Saved',
    );
    setSaving(false);
  }

  async function generateListing() {
    setBusy('listing');
    try {
      const r = await api<{ listingText: string }>(`/api/cards/${id}/listing`, { method: 'POST', admin: true, timeoutMs: 40_000 });
      setForm((f) => ({ ...f, listingText: r.listingText }));
      toast('Listing text ready');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (noPhoto.length) {
      toast(`Upload all 6 photos first. Missing: ${noPhoto.map((s) => STEP_INFO[s].short).join(', ')}`, 'error');
      return;
    }
    if (!priceNum) {
      toast('Enter a price first.', 'error');
      return;
    }
    const issues = [
      ...v.missingSides.map((s) => `• ${STEP_INFO[s].short}: photo missing`),
      ...(v.pendingCount ? [`• ${v.pendingCount} photo(s) still being checked by AI`] : []),
      ...(v.failedCount ? [`• ${v.failedCount} photo(s) failed AI check`] : []),
    ];
    const msg =
      `Publish ${deviceTitle(d)} for ${formatPkr(priceNum)}?\n\n` +
      `You confirm the condition score (${v.score ?? 'not checked'}/10) and the photo boxes are correct.` +
      (issues.length ? `\n\nHeads up:\n${issues.join('\n')}` : '');
    if (!confirm(msg)) return;
    setBusy('publish');
    try {
      const r = await api<{ card: AdminCard }>(`/api/cards/${id}/publish`, {
        admin: true,
        body: { pricePkr: priceNum, warrantyTerms: form.warranty, notes: form.notes },
      });
      setCard(r.card);
      toast('Published! QR codes are ready below.');
      setTimeout(() => document.getElementById('qr')?.scrollIntoView({ behavior: 'smooth' }), 200);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function unpublish() {
    const sold = card!.status === 'sold';
    if (!confirm(sold ? 'Mark this laptop as NOT sold? The sale record is removed and you can publish it again.' : 'Hide this card from the public? (QR will show "not available")')) return;
    try {
      setCard(await api<AdminCard>(`/api/cards/${id}/unpublish`, { method: 'POST', admin: true }));
      toast('Hidden from public');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function deleteCard() {
    if (!confirm(`Delete card ${card!.id} and all its photos? This cannot be undone.`)) return;
    try {
      await api(`/api/cards/${id}`, { method: 'DELETE', admin: true });
      toast('Card deleted');
      nav('/admin');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  return (
    <div className="space-y-4 pb-16">
      {/* Title bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/admin" className="text-sm text-muted hover:text-ink">
            ← All cards
          </Link>
          <h1 className="wd mt-2 text-[2.75rem]">{deviceTitle(d)}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono text-muted">{card.id}</span>
            <StatusChip status={card.status} />
            {card.demo && <span className="rounded bg-ink/5 px-1.5 text-[10px] font-medium uppercase text-muted">demo</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {card.status === 'published' && (
            <a href={`/c/${card.id}`} target="_blank" rel="noreferrer" className="btn-secondary">
              Open public page ↗
            </a>
          )}
          <button className="btn-danger" onClick={deleteCard}>
            Delete
          </button>
        </div>
      </div>

      {card.status === 'sold' && card.sale && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-fir p-5 text-white">
          <div className="text-sm">
            <div className="text-base font-semibold text-sulu">Sold through WhatsApp</div>
            {formatPkr(card.sale.amountPkr)} by Easypaisa · Transaction ID <span className="font-mono">{card.sale.transactionId}</span> ·{' '}
            {card.sale.buyerPhone ? (
              <a className="underline" href={`https://wa.me/${card.sale.buyerPhone}`} target="_blank" rel="noreferrer">
                buyer +{card.sale.buyerPhone}
              </a>
            ) : (
              'buyer number not shared'
            )}
          </div>
          <button className="btn-secondary bg-white" onClick={unpublish}>
            Mark as not sold
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {/* Photos + AI check on one screen: sides on the left, the chosen photo on the right, the AI notes under it */}
          <Section
            title={`Photos & AI check · ${photoCount}/6`}
            subtitle="Add 6 photos or clips, one per side."
            right={<ScoreChip score={v.score} />}
          >
            <div className="grid gap-4 md:grid-cols-[12.5rem_minmax(0,1fr)]">
              {/* Sides */}
              <ul className="grid content-start grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-1">
                {STEPS.map((step) => {
                  const f = frameFor(step);
                  const busyText = slot[step];
                  const on = step === selStep;
                  const issues = f ? f.defects.filter((x) => !x.removed).length : 0;
                  return (
                    <li key={step}>
                      <button
                        type="button"
                        onClick={() => {
                          setSel(step);
                          if (!f?.imageUrl && !busyText && pickRef.current) {
                            pickStep.current = step;
                            pickRef.current.value = '';
                            pickRef.current.click();
                          }
                        }}
                        aria-pressed={on}
                        className={`flex w-full items-center gap-2.5 rounded-xl border p-1.5 text-left transition-colors ${on ? 'border-fir bg-fir/[.05]' : 'border-ink/10 hover:bg-ink/[.03]'}`}
                      >
                        <span className="relative grid aspect-[4/3] w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-ink/5 text-faint">
                          {f?.imageUrl ? <img src={f.imageUrl} alt="" className="h-full w-full object-cover" /> : <span className="text-lg leading-none">+</span>}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{STEP_INFO[step].label}</span>
                          <span className="flex items-center gap-1 truncate text-xs">
                            {busyText ? (
                              <>
                                <Spinner className="h-3 w-3" /> <span className="text-muted">Uploading</span>
                              </>
                            ) : !f ? (
                              <span className="text-faint">No photo</span>
                            ) : f.status === 'pending' ? (
                              isStuck(f) ? <span className="text-accent">AI is slow</span> : <span className="text-muted">AI checking…</span>
                            ) : f.status === 'failed' ? (
                              <span className="text-danger">AI check failed</span>
                            ) : issues ? (
                              <span className="text-accent">{issues} {issues === 1 ? 'issue' : 'issues'}</span>
                            ) : (
                              <span className="text-fir">✓ No damage</span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <input
                ref={pickRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && pickStep.current) upload(pickStep.current, file);
                }}
              />

              {/* Chosen side */}
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold">{STEP_INFO[selStep].label}</div>
                  {selectedFrame && !selBusy && (
                    <div className="flex flex-wrap gap-1">
                      <label className="cursor-pointer rounded-lg border border-ink/10 px-2.5 py-1 text-xs font-medium hover:bg-ink/[.03]">
                        Replace
                        <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(selStep, e.target.files[0])} />
                      </label>
                      {(selectedFrame.status === 'failed' || isStuck(selectedFrame)) && selectedFrame.s3Key && (
                        <button className="rounded-lg border border-ink/10 px-2.5 py-1 text-xs font-medium hover:bg-ink/[.03]" onClick={() => retry(selectedFrame)}>
                          Retry AI
                        </button>
                      )}
                      <button className="rounded-lg px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/8" onClick={() => deleteFrame(selectedFrame)}>
                        Delete
                      </button>
                    </div>
                  )}
                </div>

                {selectedFrame ? (
                  <PhotoView
                    key={selectedFrame.frameId}
                    frame={selectedFrame}
                    editable
                    onToggle={(defectId, removed) => toggleDefect(selectedFrame.frameId, defectId, removed)}
                    onAdd={(x) => addDefect(selectedFrame.frameId, x)}
                  />
                ) : (
                  <label
                    className={`flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink/15 p-4 text-center hover:border-ink/30 ${selBusy ? 'pointer-events-none opacity-60' : ''}`}
                  >
                    {selBusy ? (
                      <span className="flex items-center gap-2 text-sm text-muted">
                        <Spinner className="h-4 w-4" /> {selBusy}
                      </span>
                    ) : (
                      <>
                        <span className="text-3xl text-faint">+</span>
                        <span className="text-sm font-semibold">Add the {STEP_INFO[selStep].short} photo</span>
                        <span className="text-xs text-muted">{STEP_INFO[selStep].en}</span>
                      </>
                    )}
                    <input type="file" accept="image/*,video/*" className="hidden" disabled={!!selBusy} onChange={(e) => e.target.files?.[0] && upload(selStep, e.target.files[0])} />
                  </label>
                )}

                {/* What the AI said about this photo */}
                {selectedFrame && (
                  <div className="mt-3 rounded-xl bg-ink/[.03] p-3 text-sm">
                    {selBusy ? (
                      <span className="flex items-center gap-2 text-muted">
                        <Spinner className="h-3 w-3" /> {selBusy}
                      </span>
                    ) : selectedFrame.status === 'pending' ? (
                      <span className="text-muted">{isStuck(selectedFrame) ? 'The AI is slow. Press Retry AI.' : 'The AI is checking this photo…'}</span>
                    ) : selectedFrame.status === 'failed' ? (
                      <span className="text-danger">AI check failed{selectedFrame.error ? `: ${selectedFrame.error.slice(0, 120)}` : ''}</span>
                    ) : (
                      <>
                        <div>
                          <span className="font-semibold">AI: </span>
                          {selectedFrame.note ?? (selectedFrame.defects.length ? 'Damage found.' : 'No damage found in this photo.')}
                        </div>
                        {selectedFrame.side && selectedFrame.side !== selectedFrame.step && selectedFrame.side !== 'unknown' && (
                          <p className="mt-1 text-xs text-accent">The AI thinks this photo shows the "{selectedFrame.side}" side.</p>
                        )}
                        {selectedFrame.defects.length > 0 && (
                          <ul className="mt-2 divide-y divide-ink/8">
                            {selectedFrame.defects.map((x) => (
                              <li key={x.id} className="flex items-center justify-between gap-3 py-1.5">
                                <span className={x.removed ? 'text-faint line-through' : ''}>
                                  <span className="font-medium">{DEFECT_LABEL[x.type]}</span> · {x.severity}
                                  {x.where ? ` · ${x.where}` : ''}
                                  <span className="ml-1 text-xs text-faint">
                                    {x.source === 'manual' ? '(added by you)' : x.confidence !== null ? `(AI ${Math.round(x.confidence * 100)}%)` : ''}
                                  </span>
                                </span>
                                <button className="shrink-0 text-xs font-medium text-muted underline" onClick={() => toggleDefect(selectedFrame.frameId, x.id, !x.removed)}>
                                  {x.removed ? 'Restore' : 'Remove (wrong)'}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {v.warnings.length > 0 && (
              <ul className="mt-4 space-y-1 rounded-xl bg-accent/10 p-3 text-sm text-[#9a3b07]">
                {v.warnings.map((w) => (
                  <li key={w}>⚠ {w}</li>
                ))}
              </ul>
            )}
            {v.reasons.length > 0 && (
              <div className="mt-4 rounded-xl bg-ink/[.03] p-3 text-sm">
                <div className="mb-1 font-medium">Summary (shown to buyers)</div>
                {v.reasons.map((r) => (
                  <div key={r}>• {r}</div>
                ))}
              </div>
            )}
          </Section>

          {/* Price, listing, publish */}
          <Section title="Price & publish" subtitle="Publishing means you have checked the photos and the boxes (human approval).">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="field-label">Price (PKR) *</label>
                <input className="field" inputMode="numeric" placeholder="e.g. 145000" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
              <div>
                <label className="field-label">Warranty</label>
                <input className="field" placeholder="e.g. 7 day checking warranty" value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="field-label">Private notes (only you see this)</label>
                <textarea className="field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between">
                <label className="field-label mb-0">Listing text (OLX / Facebook)</label>
                <div className="flex gap-2">
                  <button className="btn-secondary px-3 py-1.5 text-xs" disabled={busy === 'listing'} onClick={generateListing}>
                    {busy === 'listing' && <Spinner className="h-3 w-3" />} Generate with AI
                  </button>
                  {form.listingText && <CopyButton text={form.listingText} className="btn-secondary px-3 py-1.5 text-xs" />}
                </div>
              </div>
              <textarea className="field font-mono text-xs" rows={7} placeholder="The listing text appears here" value={form.listingText} onChange={(e) => setForm({ ...form, listingText: e.target.value })} />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-secondary" disabled={saving} onClick={saveListing}>
                {saving && <Spinner />} Save
              </button>
              <button className="btn-green flex-1" disabled={busy === 'publish' || noPhoto.length > 0 || card.status === 'sold'} onClick={publish}>
                {busy === 'publish' && <Spinner />} {card.status === 'published' ? 'Update published card' : 'Approve & Publish'}
              </button>
              {card.status === 'published' && (
                <button className="btn-secondary" onClick={unpublish}>
                  Hide
                </button>
              )}
            </div>
            {noPhoto.length > 0 && (
              <p className="mt-3 rounded-2xl bg-accent/10 p-3 text-sm">
                <span className="font-semibold">Publishing is locked:</span> upload all 6 photos first. Missing: {noPhoto.map((s) => STEP_INFO[s].short).join(', ')}.
              </p>
            )}
          </Section>

          {card.status === 'published' && (
            <div id="qr">
              <Section title="QR codes & links" subtitle="The Card QR opens the website. The WhatsApp QR opens a chat with the question already typed.">
                <QrBlock card={card} photoUrl={posterPhoto} />
              </Section>
            </div>
          )}
        </div>

        {/* Right column: device facts */}
        <div className="space-y-4">
          <Section title="Device (from probe)" subtitle={d.collectedAt ? `Read on ${new Date(d.collectedAt).toLocaleString()}` : 'No probe data'}>
            <KeySpecs device={d} compact />
            <div className="mt-4">
              <HealthBlock device={d} />
            </div>
            {d.notes.map((n) => (
              <p key={n} className="mt-3 rounded-xl bg-danger/8 p-3 text-sm font-medium text-danger">
                ⚠ {n}
              </p>
            ))}
          </Section>
          <Section title="All specs">
            <FullSpecs device={d} showSerial />
            <div className="mt-4">
              <div className="mb-2 text-sm font-medium">Not checked</div>
              <NotCheckedList device={d} />
            </div>
          </Section>
          {card.rawProbe != null && (
            <details className="panel p-4 text-sm">
              <summary className="cursor-pointer font-medium">Raw probe report (private)</summary>
              <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-ink/[.03] p-3 text-[11px]">{JSON.stringify(card.rawProbe, null, 2)}</pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
