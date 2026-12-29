import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BookItem } from '../types/museum';
import { BookSpine3D } from './BookSpine3D';
import { derivePhysicals } from './bookFaces';

interface ShelfRailProps {
  books: BookItem[];
  onOpenBook: (book: BookItem, rect: DOMRect, index: number) => void;
  disabled?: boolean;
  justAddedId?: string | null;
  hiddenBookId?: string | null;
  emptyText?: string;
}

export const ShelfRail: React.FC<ShelfRailProps> = ({
  books,
  onOpenBook,
  disabled = false,
  justAddedId = null,
  hiddenBookId = null,
  emptyText = 'No books match your filter.',
}) => {
  const railRef = useRef<HTMLDivElement>(null);
  const spineElsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartScrollRef = useRef(0);
  const draggedDistanceRef = useRef(0);
  const [overflowing, setOverflowing] = useState(false);

  const totalEstimatedWidth = useMemo(
    () => books.reduce((sum, b) => sum + derivePhysicals(b).width + 2, 0),
    [books]
  );

  // Seamless 3-copy loop when row width > 2600px, single copy otherwise
  const loopCopies = totalEstimatedWidth > 2600 ? 3 : 1;

  const displayed = useMemo(() => {
    if (loopCopies === 1) {
      return books.map((book, originalIndex) => ({
        book,
        originalIndex,
        copyKey: `0-${book.id}-${originalIndex}`,
      }));
    }
    const items: Array<{ book: BookItem; originalIndex: number; copyKey: string }> = [];
    for (let c = 0; c < loopCopies; c += 1) {
      books.forEach((book, originalIndex) => {
        items.push({
          book,
          originalIndex,
          copyKey: `${c}-${book.id}-${originalIndex}`,
        });
      });
    }
    return items;
  }, [books, loopCopies]);

  spineElsRef.current.length = displayed.length;

  const applyCurve = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;

    const railRect = rail.getBoundingClientRect();
    const center = railRect.left + railRect.width / 2;
    const half = Math.max(1, railRect.width / 2);
    const alone = books.length === 1;

    for (let i = 0; i < spineElsRef.current.length; i += 1) {
      const el = spineElsRef.current[i];
      if (!el) continue;
      if (alone) {
        el.style.setProperty('--ry', '0deg');
        continue;
      }
      const rect = el.getBoundingClientRect();
      const elCenter = rect.left + rect.width / 2;
      const t = Math.max(-1, Math.min(1, (elCenter - center) / half));
      const eased = Math.sign(t) * Math.pow(Math.abs(t), 1.35);
      el.style.setProperty('--ry', `${(-eased * 16).toFixed(2)}deg`);
      const btn = el.parentElement as HTMLElement | null;
      if (btn) {
        const z = String(10 + Math.round(Math.abs(t) * 30));
        btn.dataset.restZ = z;
        if (btn.dataset.hovered !== 'true') {
          btn.style.zIndex = z;
        }
      }
    }
  }, [books.length]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    const measure = () => {
      const isOver = rail.scrollWidth > rail.clientWidth + 4;
      setOverflowing(isOver);
      if (loopCopies === 3 && rail.scrollLeft < 10) {
        rail.scrollLeft = rail.scrollWidth / 3;
      } else if (loopCopies === 1 && !isOver && rail.scrollLeft !== 0) {
        rail.scrollLeft = 0;
      }
      applyCurve();
    };

    const rafId = window.requestAnimationFrame(measure);
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', measure);
      };
    }

    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [displayed.length, loopCopies, applyCurve]);

  useEffect(() => {
    if (!justAddedId || !railRef.current) return;
    const el = railRef.current.querySelector(`[data-book-id="${justAddedId}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [justAddedId]);

  const handleScroll = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    if (loopCopies === 3) {
      const segment = rail.scrollWidth / 3;
      if (rail.scrollLeft < segment * 0.25) {
        rail.scrollLeft += segment;
      } else if (rail.scrollLeft > segment * 1.75) {
        rail.scrollLeft -= segment;
      }
    }
    applyCurve();
  }, [loopCopies, applyCurve]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    const onWheel = (e: WheelEvent) => {
      if (disabled) return;
      if (rail.scrollWidth <= rail.clientWidth + 4) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        rail.scrollLeft += e.deltaY;
      }
    };

    rail.addEventListener('wheel', onWheel, { passive: false });
    return () => rail.removeEventListener('wheel', onWheel);
  }, [disabled, displayed.length]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rail = railRef.current;
    if (!rail) return;
    isDraggingRef.current = true;
    dragStartXRef.current = e.clientX;
    dragStartScrollRef.current = rail.scrollLeft;
    draggedDistanceRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const rail = railRef.current;
    if (!rail) return;
    const dx = e.clientX - dragStartXRef.current;
    draggedDistanceRef.current = Math.abs(dx);
    rail.scrollLeft = dragStartScrollRef.current - dx;
  };

  const handlePointerEnd = () => {
    isDraggingRef.current = false;
  };

  const handleOpen = useCallback(
    (book: BookItem, rect: DOMRect, originalIndex: number) => {
      if (draggedDistanceRef.current > 6) {
        draggedDistanceRef.current = 0;
        return;
      }
      onOpenBook(book, rect, originalIndex);
    },
    [onOpenBook]
  );

  if (books.length === 0) {
    return (
      <div
        className="py-20 text-center text-sm italic text-[#6d655b]"
        style={{ fontFamily: '"Karla", sans-serif' }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div className="relative w-full overflow-hidden">
      {overflowing && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-16 sm:w-24 z-20"
            style={{
              background: 'linear-gradient(90deg, #ffffff 0%, rgba(255,255,255,0) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-14 sm:w-20 z-20"
            style={{
              background: 'linear-gradient(270deg, #ffffff 0%, rgba(255,255,255,0) 100%)',
            }}
          />
        </>
      )}

      <div
        ref={railRef}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          perspective: '1600px',
          perspectiveOrigin: '50% 60%',
          scrollbarWidth: 'none',
        }}
        className={`relative flex items-end gap-[4px] pt-12 pb-5 px-6 sm:px-10 overflow-x-auto cursor-grab active:cursor-grabbing [&::-webkit-scrollbar]:hidden ${
          overflowing ? 'justify-start' : 'justify-center'
        }`}
      >
        {displayed.map(({ book, originalIndex, copyKey }, idx) => (
          <div
            key={copyKey}
            data-book-id={book.id}
            className={`flex-shrink-0 flex items-end ${
              justAddedId === book.id ? 'transition-transform duration-700' : ''
            }`}
          >
            <BookSpine3D
              book={book}
              isAlone={books.length === 1}
              isPulledOut={hiddenBookId === book.id}
              onOpen={(b, rect) => handleOpen(b, rect, originalIndex)}
              registerEl={(el) => {
                spineElsRef.current[idx] = el;
              }}
            />
          </div>
        ))}
      </div>

      {/* Subtle guide center-line rule + soft ground shadow */}
      <div
        aria-hidden="true"
        className="w-full h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(36,31,25,0.14) 18%, rgba(36,31,25,0.22) 50%, rgba(36,31,25,0.14) 82%, transparent 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="h-8 w-full"
        style={{
          background:
            'linear-gradient(180deg, rgba(36,31,25,0.07) 0%, rgba(36,31,25,0) 100%)',
        }}
      />
    </div>
  );
};
