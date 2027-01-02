import { qaExpose } from '../utils/qaExpose';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { albumBackdropStyle, albumSheetHasExited, albumSheetStyle } from '../utils/albumSheetMotion';
import { t } from '../utils/locale';
import { nativePlugin } from '../utils/nativeBridge';
import { lifetimeMembership } from '../utils/lifetimeMembership';
import './MembershipPlans.css';

const PRO_FEATURES = ['日常修圖、拼圖與批量編輯', '直接編輯 RAW 原檔', '細調曝光、白平衡與明暗'] as const;
type PlanFrame = { x: number; y: number; width: number; height: number };
type NativePlanBridge = {
  showPlanCTA(o: { token: string; priceReady: boolean; waveNote?: PlanFrame; subscribe?: PlanFrame & { title: string; claimedTitle: string; loadingTitle: string; hint: string; enabled: boolean; claimed: boolean } }): Promise<{ shown: boolean }>;
  hidePlanCTA(o: { token: string }): Promise<void>;
  addListener(name: 'planClaim', f: (e: { token: string }) => void): Promise<{ remove(): Promise<void> }>;
};

const REFERENCE_PRICES = ['NT$149', 'NT$990'] as const;
const CLAIM_SPIN_MS = 560;
const PRICE_HOLD_MS = 650;
const PRICE_STRIKE_MS = 380;
const PRICE_PAUSE_MS = 90;
const PRICE_FADE_MS = 160;
const PRICE_REVEAL_MS = PRICE_HOLD_MS + PRICE_STRIKE_MS + PRICE_PAUSE_MS + PRICE_FADE_MS + 20;
// Private QA artwork from the existing four-photo diagonal cover.
const planPhotos = import.meta.env.VITE_PRIVATE_TEMPLATE_PREVIEWS === '1'
  ? [1, 2, 3, 4, 2, 1, 4, 3].map(i => `${import.meta.env.BASE_URL}qa-template-previews/photo-${i}.jpg`) : [];
type BillingView = 'monthly' | 'yearly';

export function MembershipPlans({ onDismiss, reducedMotion, lifetime, onLifetimeChange }: {
  onDismiss: () => void;
  reducedMotion: boolean;
  lifetime: boolean;
  onLifetimeChange: (active: boolean) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const subscribeRef = useRef<HTMLButtonElement>(null);
  const [nativeSubscribe, setNativeSubscribe] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openingFrame = useRef(0);
  const closeRequested = useRef(false);
  const [shown, setShown] = useState(false);
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [priceSettled, setPriceSettled] = useState(false);
  const priceReady = reducedMotion || priceSettled;
  const priceReadyRef = useRef(priceReady);
  priceReadyRef.current = priceReady;
  const [priceSelection, setPriceSelection] = useState<BillingView | null>(null);
  const claimBusy = useRef(false);
  const [claimPending, setClaimPending] = useState(false);
  const activeRef = useRef(lifetime);
  const refreshNative = useRef<(() => Promise<void>) | null>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const [claimError, setClaimError] = useState(false);
  qaExpose({ planError: setClaimError });
  const ctaTitle = lifetime ? '已解鎖終身會員' : '免費解鎖終身會員';
  activeRef.current = lifetime;
  const onLifetimeChangeRef = useRef(onLifetimeChange);
  onLifetimeChangeRef.current = onLifetimeChange;
  const showQAReset = import.meta.env.VITE_QA_MEMBERSHIP_RESET === '1';
  const writeMembership = async (action: 'claim' | 'reset', showSpinner = false) => {
    const expected = action === 'claim';
    if (activeRef.current === expected || claimBusy.current || closeRequested.current) return;
    claimBusy.current = true;
    setClaimError(false);
    try {
      if (expected && showSpinner) {
        setClaimPending(true);
        await new Promise<void>(resolve => window.setTimeout(resolve, CLAIM_SPIN_MS));
        if (closeRequested.current) return;
      }
      const next = await lifetimeMembership(action);
      if (next !== expected) throw new Error('Membership state not saved');
      activeRef.current = next;
      onLifetimeChangeRef.current(next);
    } catch {
      if (!closeRequested.current) setClaimError(true);
    } finally {
      claimBusy.current = false;
      if (expected && showSpinner && !closeRequested.current) setClaimPending(false);
    }
  };
  const claimRef = useRef(writeMembership);
  claimRef.current = writeMembership;
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const priorFocus = document.activeElement;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    // Establish the offscreen style before the first transition, just as the
    // album does before opening its already-mounted sheet.
    void sheetRef.current?.getBoundingClientRect();
    openingFrame.current = requestAnimationFrame(() => {
      if (!closeRequested.current) setShown(true);
    });
    return () => {
      cancelAnimationFrame(openingFrame.current);
      if (dialog.open) dialog.close();
      if (priorFocus instanceof HTMLElement && priorFocus.isConnected) priorFocus.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    if (!shown || closing) return;
    const sheet = sheetRef.current;
    const token = globalThis.crypto?.randomUUID?.() ?? String(performance.now());
    let stopped = false;
    let plugin: NativePlanBridge | null = null;
    const listeners: { remove(): Promise<void> }[] = [];
    let resize: ResizeObserver | null = null;
    let fallback = 0;
    let starting = false;

    const place = async () => {
      const cta = subscribeRef.current?.getBoundingClientRect();
      if (!plugin || !cta || stopped || closeRequested.current) return;
      try {
        const note = noteRef.current;
        const text = note ? document.createRange() : null;
        if (text && note) text.selectNodeContents(note);
        const noteBounds = text?.getBoundingClientRect();
        const result = await plugin.showPlanCTA({
          token, priceReady: priceReadyRef.current,
          waveNote: noteBounds ? { x: noteBounds.x, y: noteBounds.y, width: noteBounds.width, height: noteBounds.height } : undefined,
          subscribe: { x: cta.x, y: cta.y, width: cta.width, height: cta.height,
            title: t(activeRef.current ? '已解鎖終身會員' : '免費解鎖終身會員'),
            claimedTitle: t('已解鎖終身會員'),
            loadingTitle: t('解鎖中'),
            hint: t('免費終身使用，不自動扣款。'),
            enabled: !activeRef.current, claimed: activeRef.current },
        });
        if (stopped) await plugin.hidePlanCTA({ token });
        else setNativeSubscribe(result.shown);
      } catch {
        if (!stopped) setNativeSubscribe(false);
      }
    };
    const start = async () => {
      if (starting || stopped || closeRequested.current) return;
      starting = true;
      try {
        plugin = await nativePlugin<NativePlanBridge>('NativeGlass');
        if (stopped) return;
        if (!plugin) return;
        const claimListener = await plugin.addListener('planClaim', event => {
          if (!stopped && event.token === token) void claimRef.current('claim');
        });
        if (stopped) { await claimListener.remove(); return; }
        listeners.push(claimListener);
        refreshNative.current = place;
        await place();
        if (stopped) return;
        resize = new ResizeObserver(() => void place());
        resize.observe(sheet!);
      } catch {
        if (!stopped) setNativeSubscribe(false);
      }
    };
    const finishEntry = () => {
      if (stopped || closeRequested.current) return;
      setEntered(true);
      void start();
    };
    const transitionEnd = (event: TransitionEvent) => {
      if (event.target === sheet && event.propertyName === 'transform') finishEntry();
    };
    sheet?.addEventListener('transitionend', transitionEnd);
    fallback = window.setTimeout(finishEntry, reducedMotion ? 0 : 610);
    return () => {
      stopped = true;
      window.clearTimeout(fallback);
      sheet?.removeEventListener('transitionend', transitionEnd);
      resize?.disconnect();
      refreshNative.current = null;
      for (const listener of listeners) void listener.remove().catch(() => {});
      void plugin?.hidePlanCTA({ token }).catch(() => {});
    };
  }, [shown, closing, reducedMotion]);

  useLayoutEffect(() => {
    setPriceSettled(false);
    if (!entered || closing || reducedMotion) return;
    const timer = window.setTimeout(() => setPriceSettled(true), PRICE_REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [entered, closing, reducedMotion]);

  useLayoutEffect(() => { void refreshNative.current?.(); }, [lifetime, priceSelection, priceReady]);

  function close() {
    if (closeRequested.current) return;
    closeRequested.current = true;
    cancelAnimationFrame(openingFrame.current);
    setNativeSubscribe(false);
    setClosing(true);
    setShown(false);
  }

  useLayoutEffect(() => {
    if (!closing) return;
    let frame = 0;
    function settle() {
      const sheet = sheetRef.current;
      // Safari can programmatically scroll a modal to its focused close button.
      // The transition's lifecycle is authoritative even in that case.
      const busy = sheet?.getAnimations().some(animation =>
        (animation as CSSTransition).transitionProperty === 'transform' &&
        (animation.pending || animation.playState === 'running'));
      if (!busy || albumSheetHasExited(sheet)) dismissRef.current();
      else frame = requestAnimationFrame(settle);
    }
    frame = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(frame);
  }, [closing]);

  return createPortal(
    <dialog className="abai-plan" ref={dialogRef} aria-labelledby="abai-plan-title"
      onCancel={event => { event.preventDefault(); close(); }}>
      <div className="abai-plan-backdrop" aria-hidden="true" style={albumBackdropStyle(shown, reducedMotion)} />
      <div className="abai-plan-screen" data-plan-layout="night-17" ref={sheetRef} inert={closing} style={albumSheetStyle(shown, reducedMotion)}>
        {planPhotos.length > 0 && <div className="abai-plan-hero" aria-hidden="true">
          <div className="abai-plan-hero-grid">
            {planPhotos.map((src, index) => <img key={index} src={src} alt="" draggable={false} />)}
          </div>
        </div>}
        <header className="abai-plan-bar">
          <h1 ref={titleRef} tabIndex={-1} id="abai-plan-title" className="sr-only">{t('方案詳情')}</h1>
          <button type="button" className="abai-plan-close" onClick={close} aria-label={t('關閉')}>
            <X size={23} strokeWidth={1.65} aria-hidden="true" />
          </button>
          {showQAReset && <button type="button" className="abai-plan-reset" disabled={!lifetime}
            onClick={() => void writeMembership('reset')}>{t('重置解鎖')}</button>}
        </header>
        <div className="abai-plan-scroll">
          <section className="abai-plan-content" aria-labelledby="abai-plan-name">
            <div className="abai-plan-details">
              <h2 id="abai-plan-name">ABAI Pro</h2>
              <ul className="abai-plan-features">
                {PRO_FEATURES.map(feature => (
                  <li key={feature}><Check size={13} strokeWidth={2} aria-hidden="true" /><span>{t(feature)}</span></li>
                ))}
              </ul>
            </div>
            <div className="abai-plan-options" data-price-stage={priceReady ? 'complete' : entered ? 'reveal' : 'before'}
              style={{
                '--strike-hold': `${PRICE_HOLD_MS}ms`, '--strike-time': `${PRICE_STRIKE_MS}ms`,
                '--zero-delay': `${PRICE_HOLD_MS + PRICE_STRIKE_MS + PRICE_PAUSE_MS}ms`, '--zero-fade': `${PRICE_FADE_MS}ms`,
              } as React.CSSProperties}
              role="radiogroup" aria-label={t('方案價格')}
              aria-describedby={lifetime ? undefined : 'abai-plan-payment-note'}>
              {(['monthly', 'yearly'] as const).map((period, index) => (
                <label className="abai-plan-status abai-plan-unlock" key={period} data-selected={priceSelection === period}>
                  <input type="radio" name="abai-plan-price-view" value={period}
                    checked={priceSelection === period} onChange={() => setPriceSelection(period)} />
                  <strong>{t(index === 0 ? '每月' : '每年')}</strong>
                  <del className="abai-plan-unlock-value" aria-label={`${t('參考價')} ${REFERENCE_PRICES[index]}`}>{REFERENCE_PRICES[index]}</del>
                  <span className="abai-plan-free-value" aria-hidden={!priceReady}>NT$0</span>
                </label>
              ))}
            </div>
          </section>
        </div>
        <footer className="abai-plan-footer">
          {claimError && <p role="alert" className="abai-plan-claim-error">{t('暫時無法儲存，請再試一次。')}</p>}
          <button ref={subscribeRef} type="button" disabled={lifetime || claimPending} data-native={nativeSubscribe}
            data-claimed={lifetime} aria-label={claimPending ? t('解鎖中') : t(ctaTitle)} aria-busy={claimPending}
            aria-description={lifetime ? undefined : t('免費終身使用，不自動扣款。')} onClick={() => void writeMembership('claim', true)}>
            {claimPending ? <span className="abai-plan-claim-spinner" aria-hidden="true" /> : t(ctaTitle)}
          </button>
          <div className="abai-plan-footer-line">
            {!lifetime && <p ref={noteRef} className="abai-plan-reference-note" id="abai-plan-payment-note">{t('免費終身使用，不自動扣款。')}</p>}
          </div>
        </footer>
      </div>
    </dialog>, document.body,
  );
}
