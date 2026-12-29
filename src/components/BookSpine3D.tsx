import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BookItem } from '../types/museum';
import { derivePhysicals, faceFont } from './bookFaces';

interface BookSpine3DProps {
  book: BookItem;
  onOpen: (book: BookItem, rect: DOMRect) => void;
  registerEl?: (el: HTMLSpanElement | null) => void;
  isPulledOut?: boolean;
  isAlone?: boolean;
  baseZIndex?: number;
}

/** Balanced side cover depth: gives real cover artwork peek without obscuring neighboring spines */
const SHELF_SIDE_DEPTH = 38;

const FINISH_SHEEN: Record<'cloth' | 'gloss' | 'matte', string> = {
  cloth:
    'linear-gradient(90deg, rgba(0,0,0,0.18) 0%, rgba(255,255,255,0.22) 16%, rgba(255,255,255,0.08) 42%, rgba(0,0,0,0.02) 72%, rgba(0,0,0,0.22) 100%)',
  gloss:
    'linear-gradient(90deg, rgba(0,0,0,0.20) 0%, rgba(255,255,255,0.34) 15%, rgba(255,255,255,0.10) 34%, rgba(0,0,0,0.02) 60%, rgba(255,255,255,0.20) 80%, rgba(0,0,0,0.22) 100%)',
  matte:
    'linear-gradient(90deg, rgba(0,0,0,0.15) 0%, rgba(255,255,255,0.20) 16%, rgba(255,255,255,0.05) 48%, rgba(0,0,0,0.18) 100%)',
};

const CLOTH_TEXTURE =
  'repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 2px), repeating-linear-gradient(90deg, rgba(0,0,0,0.03) 0px, rgba(0,0,0,0.03) 1px, transparent 1px, transparent 2px)';

const HEADBAND_PATTERN =
  'repeating-linear-gradient(90deg, #a6342a 0px, #a6342a 2px, #ede6d8 2px, #ede6d8 4px)';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(28, 26, 24, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Gently lifts mid-tone spine colors while keeping very dark spines rich and crisp */
function lightenHex(hex: string, mix = 0.2): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r0 = parseInt(clean.slice(0, 2), 16);
  const g0 = parseInt(clean.slice(2, 4), 16);
  const b0 = parseInt(clean.slice(4, 6), 16);
  const lum = (r0 * 299 + g0 * 587 + b0 * 114) / 1000;
  const effectiveMix = lum < 36 ? 0.05 : mix;
  const r = Math.min(255, Math.round(r0 + (255 - r0) * effectiveMix));
  const g = Math.min(255, Math.round(g0 + (255 - g0) * effectiveMix));
  const b = Math.min(255, Math.round(b0 + (255 - b0) * effectiveMix));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function isLightInk(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 135;
}

function getTitleFontSize(title: string, width: number, height: number): number {
  const len = title.length;
  const availableH = height - 64;
  let base = width >= 40 ? 16.5 : width >= 34 ? 14.5 : 13;
  if (len > 36) base = Math.min(base, 10);
  else if (len > 28) base = Math.min(base, 11);
  else if (len > 22) base = Math.min(base, 12);
  else if (len > 16) base = Math.min(base, 13.5);
  if (len * (base * 0.56) > availableH) {
    base = Math.max(9.5, Math.min(base, Math.floor((availableH / (len * 0.56)) * 2) / 2));
  }
  return base;
}

export const BookSpine3D: React.FC<BookSpine3DProps> = ({
  book,
  onOpen,
  registerEl,
  isPulledOut = false,
  isAlone = false,
  baseZIndex = 10,
}) => {
  const phys = useMemo(() => derivePhysicals(book), [book]);
  const btnRef = useRef<HTMLButtonElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const leaveTimerRef = useRef<number | null>(null);

  const [hovered, setHovered] = useState(false);
  const [cardPos, setCardPos] = useState<{ left: number; top: number } | null>(null);
  const [frontCoverFailed, setFrontCoverFailed] = useState(false);
  const [wrapFailed, setWrapFailed] = useState(false);

  const setInnerRef = useCallback(
    (node: HTMLSpanElement | null) => {
      innerRef.current = node;
      registerEl?.(node);
    },
    [registerEl]
  );

  const updateCardPosition = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rawCenter = rect.left + rect.width / 2;
    const clampedCenter = Math.max(136, Math.min(window.innerWidth - 136, rawCenter));
    setCardPos({
      left: clampedCenter,
      top: Math.max(12, rect.top - 12),
    });
  }, []);

  const handleEnter = () => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    updateCardPosition();
    if (btnRef.current) btnRef.current.style.zIndex = '80';
    setHovered(true);
  };

  const handleLeave = () => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = window.setTimeout(() => {
      if (btnRef.current) {
        btnRef.current.style.zIndex = btnRef.current.dataset.restZ || '10';
      }
      setHovered(false);
    }, 90);
  };

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
    };
  }, []);

  const pull = hovered ? 68 : 0;
  const lift = hovered ? -20 : 0;
  const restingLean = isAlone ? 0 : phys.lean;
  const lean = hovered ? 0 : restingLean;
  const isHardcover = phys.binding === 'hardcover';
  const showAuthorCol = phys.width >= 32;
  const showPublisher = phys.width >= 28;
  const titleText = phys.caps ? book.title.toUpperCase() : book.title;
  const firstAuthor = book.author.split('&')[0].trim().toUpperCase();
  const hasRealCover = Boolean(book.coverUrl && !wrapFailed);
  const lightText = isLightInk(phys.ink);
  const titleFontSize = getTitleFontSize(titleText, phys.width, phys.height);
  const luminousSpine = useMemo(() => lightenHex(phys.spine, 0.2), [phys.spine]);

  const leanPadLeft = !isAlone && restingLean < -0.5 ? Math.min(8, Math.round(Math.abs(restingLean) * 1.8)) : 0;
  const leanPadRight = !isAlone && restingLean > 0.5 ? Math.min(8, Math.round(Math.abs(restingLean) * 1.8)) : 0;

  return (
    <>
      {/* Stationary outer button hit-target so hovering never jitters */}
      <button
        ref={btnRef}
        type="button"
        data-hovered={hovered && !isPulledOut ? 'true' : 'false'}
        data-lean={String(restingLean)}
        onMouseEnter={isPulledOut ? undefined : handleEnter}
        onMouseLeave={handleLeave}
        onFocus={isPulledOut ? undefined : handleEnter}
        onBlur={handleLeave}
        onClick={() => {
          const rect = btnRef.current?.getBoundingClientRect();
          if (rect) onOpen(book, rect);
        }}
        style={{
          width: `${phys.width}px`,
          height: `${phys.height}px`,
          marginLeft: leanPadLeft ? `${leanPadLeft}px` : undefined,
          marginRight: leanPadRight ? `${leanPadRight}px` : undefined,
          opacity: isPulledOut ? 0 : 1,
          transition: isPulledOut ? 'opacity 100ms ease' : 'none',
        }}
        className="relative flex-shrink-0 bg-transparent border-0 p-0 cursor-pointer select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#121417]/40"
        aria-label={`${book.title} by ${book.author}`}
      >
        {/* 3D moving spine assembly */}
        <span
          ref={setInnerRef}
          style={
            {
              width: `${phys.width}px`,
              height: `${phys.height}px`,
              transformStyle: 'preserve-3d',
              transformOrigin: 'center bottom',
              '--ry': '0deg',
              transform: hovered
                ? `rotateY(0deg) rotateZ(0deg) translateZ(${pull + phys.depth}px) translateY(${lift}px)`
                : `rotateY(var(--ry)) rotateZ(${lean}deg) translateZ(${phys.depth}px)`,
              transition:
                'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 420ms cubic-bezier(0.22, 1, 0.36, 1)',
            } as React.CSSProperties
          }
          className="relative block"
        >
          {/* ── 1. SPINE FACE (luminous tone, delicate thin 1px inset bands) ── */}
          <span
            style={{
              backgroundColor: luminousSpine,
              color: phys.ink,
              backfaceVisibility: 'hidden',
              boxShadow: hovered
                ? '0 26px 40px -12px rgba(20,16,12,0.42), 0 0 0 1px rgba(0,0,0,0.06)'
                : '0 4px 10px -6px rgba(20,16,12,0.26)',
            }}
            className="absolute inset-0 overflow-hidden flex flex-col items-center justify-between pt-[16px] pb-[10px] px-[2px]"
          >
            {/* Atmospheric wrap of the real cover image */}
            {hasRealCover && (
              <img
                src={book.coverUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setWrapFailed(true)}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalWidth <= 10) {
                    setWrapFailed(true);
                  }
                }}
                style={{
                  width: `${Math.max(phys.width * 2.2, 92)}px`,
                  maxWidth: 'none',
                  left: '50%',
                  transform: 'translateX(-50%)',
                }}
                className="pointer-events-none absolute top-0 h-full object-cover object-center opacity-45"
              />
            )}

            {/* Lighter, airy tonal scrim matching image_1af9e47f.png */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: hasRealCover
                  ? `linear-gradient(180deg, ${hexToRgba(luminousSpine, 0.78)} 0%, ${hexToRgba(
                      luminousSpine,
                      0.58
                    )} 28%, ${hexToRgba(luminousSpine, 0.44)} 54%, ${hexToRgba(
                      luminousSpine,
                      0.36
                    )} 76%, ${hexToRgba(luminousSpine, 0.74)} 100%)`
                  : `linear-gradient(180deg, ${luminousSpine} 0%, ${hexToRgba(
                      '#0d0f12',
                      0.14
                    )} 100%)`,
              }}
            />

            {/* Delicate thin 1px inset top accent hairline matching image_1af9e47f.png */}
            <span
              aria-hidden="true"
              className="relative z-10 w-[82%] h-px shrink-0 opacity-85"
              style={{ backgroundColor: phys.band }}
            />

            {/* Subtle Reading tag strictly for The Book of Wisdom */}
            {book.status === 'reading' && (
              <span
                className="relative z-10 mt-1 text-[5px] uppercase tracking-[0.14em] px-1 py-[1px] bg-black/45 text-amber-100 leading-none shrink-0"
                style={{ fontFamily: faceFont.mono }}
              >
                Reading
              </span>
            )}

            {/* TWO SIDE-BY-SIDE VERTICAL TRACKS (author slim left, full title centered) */}
            <span className="relative z-10 flex-1 w-full min-h-0 my-2 flex flex-row items-stretch justify-center overflow-hidden px-[1px] gap-[1px]">
              {showAuthorCol && (
                <span
                  className="shrink-0 flex items-start justify-start pt-0.5 overflow-hidden opacity-85"
                  style={{
                    writingMode: 'vertical-rl',
                    fontFamily: faceFont.sans,
                    fontSize: '6.5px',
                    letterSpacing: '0.07em',
                    lineHeight: 1,
                    width: '10px',
                    textShadow: lightText ? '0 1px 2px rgba(0,0,0,0.45)' : undefined,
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
                  fontSize: `${titleFontSize}px`,
                  letterSpacing: phys.caps ? '0.08em' : '0.01em',
                  lineHeight: 1.05,
                  fontWeight: phys.face === 'serif' ? 500 : 400,
                  textShadow: lightText
                    ? '0 1px 2px rgba(0,0,0,0.5)'
                    : '0 1px 1px rgba(255,255,255,0.4)',
                }}
              >
                <span className="truncate max-h-full">{titleText}</span>
              </span>
            </span>

            {/* Thin 1px bottom hairline above subtle publisher mark matching image_1af9e47f.png */}
            <span className="relative z-10 w-full flex flex-col items-center gap-[9px] shrink-0">
              <span
                aria-hidden="true"
                className="w-[82%] h-px opacity-85"
                style={{ backgroundColor: phys.band }}
              />
              {showPublisher ? (
                <span
                  className="uppercase tracking-[0.1em] opacity-75 leading-none truncate max-w-full"
                  style={{
                    fontFamily: faceFont.mono,
                    fontSize: '5.5px',
                    textShadow: lightText ? '0 1px 2px rgba(0,0,0,0.4)' : undefined,
                  }}
                >
                  {phys.publisherMark}
                </span>
              ) : (
                <span className="h-[5px]" aria-hidden="true" />
              )}
            </span>

            {/* Material cloth/grain texture OVER the lettering */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: phys.finish === 'cloth' ? CLOTH_TEXTURE : undefined,
                opacity: phys.finish === 'cloth' ? 0.55 : 0,
              }}
            />

            {/* Luminous cylindrical spine lighting sheen */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{ background: FINISH_SHEEN[phys.finish] }}
            />

            {/* Subtle edge wear */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255,250,238,0.22) 0%, transparent 14%, transparent 86%, rgba(255,250,238,0.18) 100%), linear-gradient(90deg, rgba(255,250,238,0.22) 0%, transparent 8%, transparent 92%, rgba(255,250,238,0.18) 100%)',
                opacity: phys.wear,
              }}
            />
          </span>

          {/* ── 2a. LEFT 3D SIDE COVER PEEK (shows real cover artwork for books left of center) ── */}
          <span
            aria-hidden="true"
            style={{
              width: `${SHELF_SIDE_DEPTH}px`,
              height: `${phys.height}px`,
              right: '100%',
              top: 0,
              transformOrigin: 'right center',
              transform: 'rotateY(-90deg)',
              backfaceVisibility: 'hidden',
              backgroundColor: phys.spine,
              boxShadow: 'inset -3px 0 8px rgba(0,0,0,0.34)',
            }}
            className="absolute overflow-hidden"
          >
            {book.coverUrl && !frontCoverFailed ? (
              <img
                src={book.coverUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setFrontCoverFailed(true)}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalWidth <= 10) {
                    setFrontCoverFailed(true);
                  }
                }}
                className="w-full h-full object-cover object-right opacity-92"
              />
            ) : (
              <span className="block w-full h-full bg-black/15" />
            )}
          </span>

          {/* ── 2b. RIGHT 3D SIDE COVER PEEK (shows real cover artwork for books right of center) ── */}
          <span
            aria-hidden="true"
            style={{
              width: `${SHELF_SIDE_DEPTH}px`,
              height: `${phys.height}px`,
              left: '100%',
              top: 0,
              transformOrigin: 'left center',
              transform: 'rotateY(90deg)',
              backfaceVisibility: 'hidden',
              backgroundColor: phys.spine,
              boxShadow: 'inset 3px 0 8px rgba(0,0,0,0.34)',
            }}
            className="absolute overflow-hidden"
          >
            {book.coverUrl && !frontCoverFailed ? (
              <img
                src={book.coverUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setFrontCoverFailed(true)}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalWidth <= 10) {
                    setFrontCoverFailed(true);
                  }
                }}
                className="w-full h-full object-cover object-left opacity-92"
              />
            ) : (
              <span className="block w-full h-full bg-black/15" />
            )}
          </span>

          {/* ── 3. TRUE BACKWARD-FACING TOP PAGE BLOCK (bottom: 100%, rotateX(90deg) into -Z) ── */}
          <span
            aria-hidden="true"
            style={{
              width: `${phys.width - (isHardcover ? 2 : 0)}px`,
              height: `${SHELF_SIDE_DEPTH}px`,
              left: isHardcover ? '1px' : 0,
              bottom: '100%',
              transformOrigin: 'center bottom',
              transform: 'rotateX(90deg)',
              backgroundColor: '#ebe3d3',
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(110,92,70,0.12) 0px, rgba(110,92,70,0.12) 1px, transparent 1px, transparent 3px)',
              boxShadow: 'inset 0 -4px 10px rgba(0,0,0,0.16)',
            }}
            className="pointer-events-none absolute"
          >
            {isHardcover && (
              <span
                className="absolute inset-x-0 bottom-0 h-[3px]"
                style={{ background: HEADBAND_PATTERN }}
              />
            )}
          </span>
        </span>
      </button>

      {/* Clean ivory floating hover metadata card matching image_63115f72.png */}
      {hovered &&
        cardPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: `${cardPos.left}px`,
              top: `${cardPos.top}px`,
              transform: 'translate(-50%, -100%)',
            }}
            className="pointer-events-none z-[100] w-[248px] bg-[#fbfaf7] border border-[#dad6cd] shadow-[0_14px_34px_-10px_rgba(32,24,18,0.22)] rounded-[2px] px-4 py-3.5 text-left"
          >
            <div
              className="text-[20px] leading-[1.15] text-[#241f19] font-normal"
              style={{ fontFamily: faceFont.serif }}
            >
              {book.title}
            </div>
            <div
              className="text-[11px] uppercase tracking-[0.14em] text-[#5e564d] mt-1.5"
              style={{ fontFamily: faceFont.sans }}
            >
              {book.author}
            </div>
            <div
              className="text-[12px] text-[#524a42] mt-1.5"
              style={{ fontFamily: faceFont.mono }}
            >
              {book.year} · {phys.binding}
              {book.status === 'reading' ? ' · reading' : ''}
            </div>
            <div
              className="text-[12px] text-[#6a6157] mt-1"
              style={{ fontFamily: faceFont.sans }}
            >
              {book.genres[0]}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
