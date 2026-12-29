import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { BookItem } from '../types/museum';
import { derivePhysicals, faceFont } from './bookFaces';

interface BookDetailProps {
  book: BookItem;
  originRect: DOMRect;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export const BookDetail: React.FC<BookDetailProps> = ({
  book,
  originRect,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
}) => {
  const phys = useMemo(() => derivePhysicals(book), [book]);
  const [phase, setPhase] = useState<'shelf' | 'open' | 'closing'>('shelf');
  const [coverFailed, setCoverFailed] = useState(false);
  const [vp, setVp] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    setCoverFailed(false);
  }, [book.id, book.coverUrl]);

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Measure the live shelf slot, curve angle (--ry), and resting lean so shelve-in lands seamlessly
  const measureLiveSlot = useCallback((): { rect: DOMRect; ry: string; lean: number } => {
    if (typeof document !== 'undefined') {
      const wrapper = document.querySelector(`[data-book-id="${book.id}"]`);
      const btn = wrapper?.querySelector('button');
      if (btn) {
        const r = btn.getBoundingClientRect();
        const inner = btn.firstElementChild as HTMLElement | null;
        const ry = inner?.style.getPropertyValue('--ry')?.trim() || '0deg';
        const lean = Number(btn.dataset.lean ?? phys.lean);
        if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth) {
          return { rect: r, ry, lean: Number.isFinite(lean) ? lean : phys.lean };
        }
      }
    }
    return { rect: originRect, ry: '0deg', lean: phys.lean };
  }, [book.id, originRect, phys.lean]);

  const [slot, setSlot] = useState<{ rect: DOMRect; ry: string; lean: number }>(() => ({
    rect: originRect,
    ry: '0deg',
    lean: phys.lean,
  }));

  useEffect(() => {
    setSlot(measureLiveSlot());
  }, [book.id, measureLiveSlot]);

  // Smooth pull-out from the exact shelf slot on the next animation frame
  useEffect(() => {
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase('open');
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, []);

  const handleClose = useCallback(() => {
    if (phase === 'closing') return;
    setSlot(measureLiveSlot());
    setPhase('closing');
    window.setTimeout(() => {
      onClose();
    }, 640);
  }, [phase, measureLiveSlot, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowLeft' && hasPrev && phase === 'open') {
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext && phase === 'open') {
        onNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose, hasPrev, hasNext, onPrev, onNext, phase]);

  // ── Guaranteed non-overlapping 2-face hinged book geometry ─────────────────
  // Book wrapper sits directly on the exact shelf slot (spine face).
  // Front cover is hinged tightly to the spine's right edge at rotateY(90deg)
  // so there is NEVER a detached cover, hollow white gap, or flickering face.
  const slotRect = slot.rect;
  const coverAtShelfW = Math.round(slotRect.height * 0.667);

  const isMobile = vp.w < 768;
  const targetCoverH = isMobile
    ? Math.min(Math.round(vp.h * 0.36), 270)
    : Math.min(Math.round(vp.h * 0.62), 420);
  const openScale = targetCoverH / Math.max(1, slotRect.height);
  const targetCoverW = Math.round(coverAtShelfW * openScale);

  const gap = 52;
  const panelW = isMobile
    ? Math.min(vp.w - 40, 460)
    : Math.min(430, Math.max(290, vp.w - targetCoverW - gap - 96));
  const totalGroupW = isMobile ? targetCoverW : targetCoverW + gap + panelW;

  const finalCoverLeft = isMobile
    ? Math.round((vp.w - targetCoverW) / 2)
    : Math.round((vp.w - totalGroupW) / 2);
  const finalCoverTop = isMobile ? 28 : Math.round((vp.h - targetCoverH) / 2);

  const panelLeft = isMobile ? Math.round((vp.w - panelW) / 2) : finalCoverLeft + targetCoverW + gap;
  const panelTop = isMobile ? finalCoverTop + targetCoverH + 24 : finalCoverTop;

  // Hinge anchor is the spine's exact right-center coordinate in viewport space
  const hingeX = slotRect.left + slotRect.width;
  const hingeY = slotRect.top + slotRect.height / 2;
  const dx = Math.round(finalCoverLeft - hingeX);
  const dy = Math.round(finalCoverTop + targetCoverH / 2 - hingeY);

  const isOut = phase === 'open';
  const showAuthor = phys.width >= 30;
  const titleText = phys.caps ? book.title.toUpperCase() : book.title;
  const firstAuthor = book.author.split('&')[0].trim().toUpperCase();

  const renderStatus = () => {
    if (book.status === 'reading') return 'CURRENTLY READING';
    if (book.status === 'want-to-read') {
      return book.recommenderName
        ? `RECOMMENDED BY ${book.recommenderName.toUpperCase()}`
        : 'ON MY TO-READ SHELF';
    }
    return book.dateRead ? `FINISHED ${book.dateRead.toUpperCase()}` : `READ · ${book.year}`;
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shelfportrait-detail-title"
    >
      {/* Clean white blurred backdrop */}
      <div
        onClick={handleClose}
        style={{
          opacity: isOut ? 1 : 0,
          transition: isOut
            ? 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'opacity 360ms ease 180ms',
        }}
        className="fixed inset-0 bg-white/92 backdrop-blur-md"
      />

      {/* Seamlessly Hinged 2-Face 3D Book: Spine ↔ Front Cover (zero gaps possible) */}
      <div
        className="pointer-events-none fixed inset-0 z-20"
        style={{ perspective: '1600px' }}
      >
        <div
          style={{
            position: 'fixed',
            left: `${slotRect.left}px`,
            top: `${slotRect.top}px`,
            width: `${slotRect.width}px`,
            height: `${slotRect.height}px`,
            transformStyle: 'preserve-3d',
            transformOrigin: 'right center',
            transform: isOut
              ? `translate3d(${dx}px, ${dy}px, 0px) scale(${openScale}) rotateY(-84deg) rotateZ(0deg)`
              : `translate3d(0px, 0px, 0px) scale(1) rotateY(${slot.ry}) rotateZ(${slot.lean}deg)`,
            transition: isOut
              ? 'transform 700ms cubic-bezier(0.16, 1, 0.3, 1)'
              : 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Face 1: Spine Face (matches shelf spine 1-to-1 when seated) */}
          <div
            style={{
              backgroundColor: phys.spine,
              color: phys.ink,
              backfaceVisibility: 'hidden',
              boxShadow: 'inset -2px 0 6px rgba(0,0,0,0.22)',
            }}
            className="absolute inset-0 overflow-hidden flex flex-col items-center justify-between pt-[16px] pb-[10px] px-[2px]"
          >
            <span
              className="w-[82%] h-px shrink-0 opacity-85"
              style={{ backgroundColor: phys.band }}
            />
            <span className="flex-1 w-full min-h-0 my-2 flex flex-row items-stretch justify-center overflow-hidden px-[1px] gap-[1px]">
              {showAuthor && (
                <span
                  className="shrink-0 flex items-start justify-start pt-0.5 overflow-hidden opacity-85"
                  style={{
                    writingMode: 'vertical-rl',
                    fontFamily: faceFont.sans,
                    fontSize: '6.5px',
                    letterSpacing: '0.07em',
                    lineHeight: 1,
                    width: '10px',
                  }}
                >
                  <span className="truncate max-h-full">{firstAuthor}</span>
                </span>
              )}
              <span
                className="flex-1 min-w-0 flex items-center justify-center overflow-hidden"
                style={{
                  writingMode: 'vertical-rl',
                  fontFamily: faceFont[phys.face],
                  fontSize: '13px',
                  letterSpacing: phys.caps ? '0.08em' : '0.01em',
                }}
              >
                <span className="truncate max-h-full">{titleText}</span>
              </span>
            </span>
            <span className="w-full flex flex-col items-center gap-[9px] shrink-0">
              <span
                className="w-[82%] h-px opacity-85"
                style={{ backgroundColor: phys.band }}
              />
              <span
                className="uppercase tracking-[0.1em] opacity-75 leading-none"
                style={{ fontFamily: faceFont.mono, fontSize: '5.5px' }}
              >
                {phys.publisherMark}
              </span>
            </span>
          </div>

          {/* Face 2: Front Cover Face (tightly hinged at spine's right edge x = 100%) */}
          <div
            style={{
              left: '100%',
              top: 0,
              width: `${coverAtShelfW}px`,
              height: '100%',
              transformOrigin: 'left center',
              transform: 'rotateY(90deg)',
              backfaceVisibility: 'hidden',
              backgroundColor: phys.spine,
              boxShadow: isOut
                ? '16px 26px 42px -12px rgba(24, 20, 16, 0.30)'
                : '0 4px 10px -6px rgba(24, 20, 16, 0.22)',
              transition: 'box-shadow 450ms ease',
            }}
            className="absolute overflow-hidden rounded-r-[3px]"
          >
            {book.coverUrl && !coverFailed ? (
              <img
                src={book.coverUrl}
                alt={`${book.title} cover`}
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalWidth <= 10) {
                    setCoverFailed(true);
                  }
                }}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full p-4 flex flex-col justify-between"
                style={{ color: phys.ink }}
              >
                <span
                  className="text-[7px] uppercase tracking-[0.2em] opacity-75"
                  style={{ fontFamily: faceFont.mono }}
                >
                  {book.genres[0]}
                </span>
                <div className="space-y-1">
                  <div
                    className="text-sm leading-[1.15] font-medium"
                    style={{ fontFamily: faceFont.serif }}
                  >
                    {book.title}
                  </div>
                  <div
                    className="text-[8px] uppercase tracking-[0.14em] opacity-80"
                    style={{ fontFamily: faceFont.sans }}
                  >
                    {book.author}
                  </div>
                </div>
                <span
                  className="text-[7px] opacity-65"
                  style={{ fontFamily: faceFont.mono }}
                >
                  {book.year} · {phys.binding}
                </span>
              </div>
            )}

            {/* Subtle crease shadow right along the spine seam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-3"
              style={{
                background:
                  'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.12) 40%, transparent 100%)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Right-hand Editorial Details Panel (explicitly placed right of cover — ZERO overlap) */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          left: `${panelLeft}px`,
          top: isMobile ? `${panelTop}px` : '50%',
          width: `${panelW}px`,
          transform: isMobile
            ? isOut
              ? 'translateY(0)'
              : 'translateY(14px)'
            : isOut
            ? 'translateY(-50%)'
            : 'translateY(calc(-50% + 14px))',
          opacity: isOut ? 1 : 0,
          pointerEvents: isOut ? 'auto' : 'none',
          transition: isOut
            ? 'opacity 380ms ease 200ms, transform 440ms cubic-bezier(0.22, 1, 0.36, 1) 200ms'
            : 'opacity 160ms ease, transform 180ms ease',
          fontFamily: faceFont.sans,
        }}
        className="fixed z-30 text-[#28241e] space-y-4 pb-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div
            className="text-[11px] uppercase tracking-[0.18em] text-[#6d6459]"
            style={{ fontFamily: faceFont.mono }}
          >
            {renderStatus()}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Shelve book"
            className="p-1 text-[#5e564d] hover:text-[#241f19] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h2
            id="shelfportrait-detail-title"
            className="text-3xl sm:text-[40px] font-light leading-[1.08] text-[#241f19]"
            style={{ fontFamily: faceFont.serif }}
          >
            {book.title}
          </h2>
          <p className="text-[17px] text-[#5e564d]">{book.author}</p>
        </div>

        <div
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] uppercase tracking-[0.08em] text-[#6e6459] border-y border-[#e3e0da] py-2.5"
          style={{ fontFamily: faceFont.mono }}
        >
          <span>{book.year}</span>
          <span aria-hidden="true">·</span>
          <span>{phys.binding}</span>
          <span aria-hidden="true">·</span>
          <span>{book.pages} pages</span>
          <span aria-hidden="true">·</span>
          <span>{book.rating > 0 ? '★'.repeat(book.rating) : 'Unrated'}</span>
        </div>

        <p className="text-[15px] leading-relaxed text-[#3c362f]">
          {book.myNote || book.whyIReadIt}
        </p>

        {book.whyIReadIt && book.myNote !== book.whyIReadIt && (
          <p className="text-[13.5px] italic text-[#5e564d] leading-relaxed">
            {book.whyIReadIt}
          </p>
        )}

        <div
          className="text-[11px] text-[#6e6459] tracking-[0.04em]"
          style={{ fontFamily: faceFont.mono }}
        >
          {book.genres.join(' · ')}
        </div>

        {/* Navigation: Previous / Next / Shelve it */}
        <div className="pt-2 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={onPrev}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[11px] uppercase tracking-[0.12em] rounded-full border border-[#c9c5bd] text-[#3c362f] hover:border-[#241f19] hover:text-[#241f19] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            style={{ fontFamily: faceFont.mono }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={onNext}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[11px] uppercase tracking-[0.12em] rounded-full border border-[#c9c5bd] text-[#3c362f] hover:border-[#241f19] hover:text-[#241f19] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            style={{ fontFamily: faceFont.mono }}
          >
            Next
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="ml-auto px-5 py-2 text-[11px] uppercase tracking-[0.14em] rounded-full bg-[#241f19] text-[#faf7f0] hover:bg-black transition-colors cursor-pointer"
            style={{ fontFamily: faceFont.mono }}
          >
            Shelve it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
