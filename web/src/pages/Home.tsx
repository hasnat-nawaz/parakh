// Home: hero with the sealed card, why it matters, laptops in stock, how it works.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Cpu, Laptop, MessageCircle, RotateCcw, ScanSearch, X } from 'lucide-react';
import type { CardSummary } from '../../../shared/types';
import { C, LogoMark, Select, VerifiedStamp, WaIcon, Words, btnLime, btnOutline, btnSoft, delay, icon, line, pill } from '../components/brand';
import { FlippingCard, HeroNote, ListingTile, PRICE, TileSkeleton, inPrice, type Price } from '../components/Listing';
import { api } from '../lib/api';
import { useLoad } from '../lib/useLoad';

const getCatalog = () => api<{ cards: CardSummary[] }>('/api/public/cards').then((r) => r.cards);

export function Home() {
  const cat = useLoad('catalog', getCatalog);
  const [price, setPrice] = useState<Price>('all');
  const all = cat.state === 'ready' ? cat.data : [];
  const stock = all.filter((c) => inPrice(c.pricePkr, price));
  const sample = all[0] ? `/c/${all[0].id}` : '/shop';
  const withPhoto = all.filter((c) => c.thumbUrl);

  return (
    <div className="text-ink">
      {/* Hero */}
      <section className="mx-auto grid max-w-[80rem] grid-cols-1 items-center gap-12 px-5 pb-16 pt-12 lg:grid-cols-[1fr_26.25rem] lg:gap-20 lg:px-10">
        <div className="hero-away">
          <h1 data-reveal="mask" className="wd text-[3.5rem] sm:text-[5rem] lg:text-[7rem]">
            <Words text="One chat. One laptop. Done." />
          </h1>
          <p data-reveal style={delay(380)} className="mt-6 max-w-[34rem] text-lg text-muted lg:text-xl">
            Parakh evaluates the laptop, answers your questions, checks your payment and places your order, 24/7, without a salesperson.
          </p>
          <div data-reveal style={delay(480)} className="mt-8 flex flex-wrap gap-3">
            <Link to="/shop" className={btnLime}>
              Browse laptops
            </Link>
            <Link to={sample} className={btnOutline}>
              See a sample report
            </Link>
          </div>
        </div>
        <div data-reveal="scale" style={delay(250)} className="flex w-full justify-center justify-self-center pt-8 lg:pt-0">
          {cat.state === 'loading' && (
            <HeroNote>
              <span className="font-semibold">Loading laptops</span>
            </HeroNote>
          )}
          {cat.state === 'error' && (
            <HeroNote>
              <span>{cat.error}</span>
              <button type="button" onClick={cat.retry} className={btnSoft}>
                <RotateCcw size={16} strokeWidth={2} /> Try again
              </button>
            </HeroNote>
          )}
          {cat.state === 'ready' && all.length === 0 && (
            <HeroNote>
              <Laptop size={32} strokeWidth={1.5} />
              <span className="font-semibold">No laptops for sale yet</span>
            </HeroNote>
          )}
          {cat.state === 'ready' && all.length > 0 && <FlippingCard cards={withPhoto.length ? withPhoto : all} />}
        </div>
      </section>

      {/* Trust row */}
      <section className="mx-auto max-w-[80rem] px-5 lg:px-10">
        <div className={`grid grid-cols-1 gap-10 border-t pb-20 pt-10 md:grid-cols-3 ${line}`}>
          {(
            [
              [<Cpu {...icon} />, 'Evaluated automatically', 'Battery, processor, storage and every scratch are checked by our probe and AI, then scored out of 10.'],
              [<WaIcon className="h-[18px] w-[18px]" />, 'Sold on WhatsApp', "Buyers ask questions and get instant answers from the laptop's real report, any time of day."],
              [<BadgeCheck {...icon} />, 'Paid and confirmed', 'Easypaisa payments are verified automatically, the laptop is marked sold and the order is placed.'],
            ] as [ReactNode, string, string][]
          ).map(([ic, t, s], i) => (
            <div key={t} data-reveal style={delay(i * 120)}>
              <span className="grid h-12 w-12 place-items-center rounded-full bg-ink/6 text-fir">{ic}</span>
              <div className="mt-4 text-xl font-semibold">{t}</div>
              <p className="mt-2 text-muted">{s}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Lime band: comparison */}
      <section className="bg-sulu">
        <div className="mx-auto max-w-[80rem] px-5 py-20 text-center lg:px-10 lg:py-28">
          <h2 className="scroll-zoom wd text-[3rem] text-fir sm:text-[4rem] lg:text-[5.5rem]">Never buy blind again</h2>
          <p data-reveal className="mx-auto mt-5 max-w-[36rem] text-lg text-fir">
            No haggling. No guessing. No waiting.
          </p>
          <div data-reveal="scale" className="mx-auto mt-10 flex max-w-[55rem] flex-col gap-3 rounded-[2rem] bg-white p-4 text-left sm:p-8">
            {(
              [
                ['A seller says “like new”', 'No proof', 58],
                ['Photos the seller picked', 'Defects hidden', 70],
                ['Parakh card', 'Every defect, sealed', 100],
                ['Paper warranty slip', 'Easy to lose', 46],
              ] as [string, string, number][]
            ).map(([t, val, w], i) => {
              const hero = t === 'Parakh card';
              return (
                <div
                  key={t}
                  data-reveal="left"
                  style={{ ...delay(200 + i * 130), '--w': `${w}%` } as CSSProperties}
                  className={`flex h-16 w-full items-center justify-between gap-4 rounded-full pl-3 pr-6 sm:w-[var(--w)] ${hero ? 'bg-sulu' : 'bg-ink/6'}`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap font-semibold">
                    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${hero ? 'bg-fir' : 'bg-white'}`}>
                      {hero ? <LogoMark size={22} /> : <X size={18} strokeWidth={2} className="text-faint" />}
                    </span>
                    {t}
                  </span>
                  <span className={hero ? 'wd text-right text-[1.125rem] text-fir sm:text-[1.625rem]' : 'whitespace-nowrap font-medium text-muted'}>{val}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Stock */}
      <section id="stock" className="scroll-mt-[4.5rem]">
        <div className="mx-auto max-w-[80rem] px-5 py-20 lg:px-10 lg:py-28">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h2 data-reveal="mask" className="wd text-[3rem] lg:text-[4.5rem]">
              <Words text="In stock" />
            </h2>
            <div data-reveal style={delay(150)} className="flex flex-wrap gap-2">
              <Select label="Price range" value={price} options={PRICE} onChange={setPrice} />
            </div>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            {cat.state === 'loading' && [0, 1, 2, 3].map((i) => <TileSkeleton key={i} />)}
            {cat.state === 'error' && (
              <div className="col-span-full flex flex-col items-center gap-4 py-12 text-center">
                <p className="text-muted">Could not load laptops. {cat.error}</p>
                <button type="button" onClick={cat.retry} className={btnSoft}>
                  <RotateCcw size={16} strokeWidth={2} /> Try again
                </button>
              </div>
            )}
            {stock.slice(0, 8).map((c, i) => (
              <ListingTile key={c.id} c={c} style={delay((i % 4) * 90)} />
            ))}
            {cat.state === 'ready' && stock.length === 0 && (
              <p className="col-span-full py-12 text-center text-muted">{all.length ? 'Nothing in this price range' : 'No laptops for sale yet'}</p>
            )}
          </div>
          {stock.length > 0 && (
            <div className="mt-10 flex justify-center">
              <Link to="/shop" className={btnOutline}>
                See all {all.length} laptops <ArrowRight size={18} strokeWidth={2} />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-[80rem] scroll-mt-[4.5rem] px-5 pb-20 lg:px-10 lg:pb-28">
        <h2 data-reveal="mask" className="wd text-[3rem] lg:text-[4.5rem]">
          <Words text="Evaluate. Chat. Buy." step={140} />
        </h2>
        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6">
          {(
            [
              [<ScanSearch size={26} strokeWidth={1.75} />, 'Evaluate', 'Our probe and six photos check the laptop and give it a score out of 10.', 'bg-sulu', 'text-fir'],
              [<MessageCircle size={26} strokeWidth={1.75} />, 'Chat', "The WhatsApp assistant answers every question from the laptop's real report.", 'bg-fir', 'text-sulu'],
              [<BadgeCheck size={26} strokeWidth={1.75} />, 'Buy', 'Pay by Easypaisa. Parakh confirms the payment and the order ships by TCS.', 'bg-ink/6', 'text-fir'],
            ] as [ReactNode, string, string, string, string][]
          ).map(([ic, t, s, bg, fg], i) => (
            <div key={t} data-reveal style={delay(i * 140)}>
              <div className={`parallax flex min-h-[20rem] flex-col rounded-[2rem] p-8 ${bg} ${fg}`}>
                <span className={`grid h-14 w-14 place-items-center rounded-full ${t === 'Chat' ? 'bg-sulu text-fir' : 'bg-white text-fir'}`}>{ic}</span>
                <div className="wd mt-auto text-[3.5rem]">{t}</div>
                <p className={`mt-3 text-[1.0625rem] ${t === 'Chat' ? 'text-white/85' : 'text-fir'}`}>{s}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Fir finale */}
      <section className="px-3 pb-5 lg:px-5">
        <div className="scroll-panel relative mt-24 rounded-[2rem] bg-fir px-6 pb-20 pt-36 text-center lg:rounded-[2.5rem] lg:pb-24">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 rotate-[-10deg]">
            <div className="stamp-scroll">
              <VerifiedStamp size={198} color={C.sulu} />
            </div>
          </div>
          <h2 data-reveal="mask" className="wd text-[3rem] text-sulu sm:text-[4.5rem] lg:text-[6.5rem]">
            <Words text="Your next laptop is one chat away." step={90} />
          </h2>
          <p data-reveal style={delay(300)} className="mx-auto mt-6 max-w-[32rem] text-lg text-white/85">
            See its real condition, ask anything, and pay. Parakh handles the rest.
          </p>
          <div data-reveal style={delay(420)} className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/shop" className={btnLime}>
              Browse laptops
            </Link>
            <Link to={sample} className={`${pill} h-12 border-[1.5px] border-sulu px-6 text-sulu hover:bg-sulu/10`}>
              See a sample report
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
