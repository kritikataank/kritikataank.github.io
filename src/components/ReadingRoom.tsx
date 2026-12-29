import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { READING_ROOM_BOOKS, INITIAL_RECOMMENDED_SHELF } from '../data/books';
import { BookItem, BookRecommendation, MuseumRoomId } from '../types/museum';
import { RecommendBookModal } from './RecommendBookModal';
import { TypedTitle } from './TypedTitle';
import { ShelfRail } from './ShelfRail';
import { BookDetail } from './BookDetail';
import { ArrowDown, X } from 'lucide-react';

interface ReadingRoomProps {
  onNavigateToExhibit?: (roomId: MuseumRoomId, exhibitId: string) => void;
  selectedBookId?: string | null;
}

const STORAGE_KEY = 'museum_reading_room_recommendations_v4';

type ShelfCategory = 'All' | 'Fiction' | 'Nonfiction';

const NONFICTION_GENRES = new Set([
  'nonfiction',
  'self-help',
  'spirituality',
  'personal growth',
  'science',
  'cosmology',
  'psychology',
]);

function getShelfCategory(genres: string[]): 'Fiction' | 'Nonfiction' {
  return genres.some((g) => NONFICTION_GENRES.has(g.toLowerCase()))
    ? 'Nonfiction'
    : 'Fiction';
}

function recToBookItem(rec: BookRecommendation): BookItem {
  return {
    id: rec.id,
    title: rec.title,
    author: rec.author,
    year: Number(rec.year) || 2024,
    coverUrl: rec.coverUrl,
    spineColor: rec.spineColor,
    textColor: rec.textColor,
    coverAccent: '#D9735D',
    widthMm: rec.widthMm,
    leanAngle: 0,
    status: 'want-to-read',
    rating: 0,
    pages: rec.pages,
    genres: rec.genres,
    whyIReadIt:
      rec.recommenderName === 'To-Read'
        ? 'On my personal To-Read Shelf'
        : `Recommended by ${rec.recommenderName}`,
    myNote: rec.note,
    recommenderName:
      rec.recommenderName === 'To-Read' ? undefined : rec.recommenderName,
    relatedExhibits: [],
  };
}

interface DetailState {
  shelf: 'library' | 'to-read';
  index: number;
  rect: DOMRect;
}

export const ReadingRoom: React.FC<ReadingRoomProps> = ({ selectedBookId }) => {
  const [selectedCategory, setSelectedCategory] = useState<ShelfCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRecommendModalOpen, setIsRecommendModalOpen] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [detailState, setDetailState] = useState<DetailState | null>(null);
  const recommendationsSectionRef = useRef<HTMLDivElement>(null);

  // Recommendations backed by localStorage
  const [recommendations, setRecommendations] = useState<BookRecommendation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_RECOMMENDED_SHELF;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(recommendations));
    } catch (e) {
      console.error(e);
    }
  }, [recommendations]);

  const toReadBooks = useMemo<BookItem[]>(
    () => recommendations.map(recToBookItem),
    [recommendations]
  );

  const filteredMainBooks = useMemo<BookItem[]>(() => {
    const q = searchQuery.toLowerCase().trim();
    return READING_ROOM_BOOKS.filter((book) => {
      if (selectedCategory !== 'All' && getShelfCategory(book.genres) !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return `${book.title} ${book.author} ${book.genres.join(' ')} ${book.myNote} ${book.whyIReadIt}`
        .toLowerCase()
        .includes(q);
    });
  }, [searchQuery, selectedCategory]);

  const filteredToReadBooks = useMemo<BookItem[]>(() => {
    const q = searchQuery.toLowerCase().trim();
    return toReadBooks.filter((book) => {
      if (selectedCategory !== 'All' && getShelfCategory(book.genres) !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return `${book.title} ${book.author} ${book.genres.join(' ')} ${book.myNote} ${book.recommenderName ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [toReadBooks, searchQuery, selectedCategory]);

  // Honor optional initial selectedBookId prop
  useEffect(() => {
    if (!selectedBookId) return;
    const idx = filteredMainBooks.findIndex((b) => b.id === selectedBookId);
    if (idx !== -1 && typeof window !== 'undefined') {
      setDetailState({
        shelf: 'library',
        index: idx,
        rect: new DOMRect(window.innerWidth / 2 - 22, window.innerHeight / 2 - 120, 44, 240),
      });
    }
  }, [selectedBookId, filteredMainBooks]);

  // Clear detail view if underlying list changes out from under it
  useEffect(() => {
    if (!detailState) return;
    const list = detailState.shelf === 'library' ? filteredMainBooks : filteredToReadBooks;
    if (!list[detailState.index]) {
      setDetailState(null);
    }
  }, [detailState, filteredMainBooks, filteredToReadBooks]);

  const handleOpenDetail = useCallback(
    (shelf: 'library' | 'to-read', index: number, rect: DOMRect) => {
      setDetailState({ shelf, index, rect });
    },
    []
  );

  const handleScrollToRecommendations = () => {
    recommendationsSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const handleAddRecommendation = (rec: BookRecommendation) => {
    setRecommendations((prev) => [rec, ...prev]);
    setSelectedCategory('All');
    setSearchQuery('');
    setJustAddedId(rec.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === rec.id ? null : curr));
    }, 1400);
  };

  const activeList = detailState
    ? detailState.shelf === 'library'
      ? filteredMainBooks
      : filteredToReadBooks
    : [];
  const activeBook = detailState ? activeList[detailState.index] ?? null : null;

  const isFiltered = selectedCategory !== 'All' || searchQuery.trim().length > 0;
  const toReadCountLabel = isFiltered
    ? `${filteredToReadBooks.length} OF ${toReadBooks.length} ON MY TO-READ SHELF`
    : `${toReadBooks.length} ON MY TO-READ SHELF`;

  return (
    <section className="relative bg-white text-[#121417] pt-1 pb-6 overflow-hidden">
      {/* ── SHELF 1: MY LIBRARY HEADER ────────────────────────────────────── */}
      <header className="px-4 sm:px-8 text-center flex flex-col items-center">
        <TypedTitle />

        {/* Centered underline search input */}
        <div className="relative w-full max-w-md mt-4">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search my ${READING_ROOM_BOOKS.length} books, eg: "Harry Potter"`}
            aria-label="Search library books"
            className="w-full bg-transparent border-0 border-b border-[#d5d1c9] focus:border-[#121417] pb-1.5 px-7 text-center text-sm sm:text-base text-[#121417] placeholder-[#8c959f] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-0 top-1 p-1 text-[#586069] hover:text-[#121417] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filter pills strictly limited to All, Fiction, Nonfiction + Recommendations jump button */}
        <div
          className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-full pb-1"
          role="group"
          aria-label="Filter books by category"
        >
          {(['All', 'Fiction', 'Nonfiction'] as ShelfCategory[]).map((cat) => {
            const isActive = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(isActive && cat !== 'All' ? 'All' : cat)}
                className={`flex-shrink-0 px-3 sm:px-4 py-1 rounded-full border text-[11px] sm:text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#121417] text-white border-[#121417]'
                    : 'bg-white text-[#586069] border-[#d1d5db] hover:border-[#121417] hover:text-[#121417]'
                }`}
              >
                {cat}
              </button>
            );
          })}

          <span aria-hidden="true" className="hidden sm:block h-4 w-px bg-[#d1d5db] mx-1 shrink-0" />

          <button
            type="button"
            onClick={handleScrollToRecommendations}
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 sm:px-4 py-1 rounded-full border border-[#d1d5db] bg-white text-[#121417] hover:border-[#121417] hover:bg-[#121417] hover:text-white text-[11px] sm:text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer"
          >
            <span>Recommendations</span>
            <ArrowDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Curved 3D Shelf */}
      <div className="mt-0">
        <ShelfRail
          books={filteredMainBooks}
          hiddenBookId={detailState?.shelf === 'library' ? activeBook?.id ?? null : null}
          onOpenBook={(book, rect, idx) => handleOpenDetail('library', idx, rect)}
          disabled={Boolean(detailState) || isRecommendModalOpen}
          emptyText="No books in your library match your filter."
        />
      </div>

      {/* ── SHELF 2: WHAT SHOULD I READ NEXT? (TO-READ / RECOMMENDATIONS) ─── */}
      <div ref={recommendationsSectionRef} className="mt-10 sm:mt-12 scroll-mt-24">
        <header className="px-4 sm:px-8 text-center flex flex-col items-center">
          <h2 className="text-xl sm:text-3xl font-bold tracking-tight text-[#121417] leading-[1.15]">
            What should I read next?
          </h2>

          <p className="text-xs font-medium uppercase tracking-wider text-[#586069] mt-2">
            {toReadCountLabel}
          </p>

          <button
            type="button"
            onClick={() => setIsRecommendModalOpen(true)}
            className="mt-3.5 px-5 py-2 rounded-full border border-[#d1d5db] bg-white hover:border-[#121417] hover:bg-[#121417] hover:text-white text-[#121417] text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer"
          >
            Add a Recommendation
          </button>
        </header>

        <div className="mt-0">
          <ShelfRail
            books={filteredToReadBooks}
            justAddedId={justAddedId}
            hiddenBookId={detailState?.shelf === 'to-read' ? activeBook?.id ?? null : null}
            onOpenBook={(book, rect, idx) => handleOpenDetail('to-read', idx, rect)}
            disabled={Boolean(detailState) || isRecommendModalOpen}
            emptyText="No To-Read volumes match your filter."
          />
        </div>
      </div>

      {/* ── 3D PULL-OUT BOOK DETAIL VIEW ──────────────────────────────────── */}
      {detailState && activeBook && (
        <BookDetail
          book={activeBook}
          originRect={detailState.rect}
          hasPrev={detailState.index > 0}
          hasNext={detailState.index < activeList.length - 1}
          onPrev={() =>
            setDetailState((prev) =>
              prev && prev.index > 0 ? { ...prev, index: prev.index - 1 } : prev
            )
          }
          onNext={() =>
            setDetailState((prev) =>
              prev && prev.index < activeList.length - 1
                ? { ...prev, index: prev.index + 1 }
                : prev
            )
          }
          onClose={() => setDetailState(null)}
        />
      )}

      {/* ── RECOMMEND A BOOK MODAL ────────────────────────────────────────── */}
      <RecommendBookModal
        isOpen={isRecommendModalOpen}
        onClose={() => setIsRecommendModalOpen(false)}
        onAddRecommendation={handleAddRecommendation}
      />
    </section>
  );
};
