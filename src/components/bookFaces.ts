import type { BookItem } from '../types/museum';

/** Front-cover depth in un-scaled spine space (matches virtual-library-guide) */
export const COVER_W = 178;

export type SpineBinding = 'hardcover' | 'paperback' | 'mass';
export type SpineFinish = 'cloth' | 'gloss' | 'matte';
export type SpineFace = 'serif' | 'sans' | 'mono';

export const faceFont: Record<SpineFace, string> = {
  serif: '"Cormorant Garamond", Georgia, "Times New Roman", serif',
  sans: '"Karla", ui-sans-serif, system-ui, -apple-system, sans-serif',
  mono: '"Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
};

export interface DerivedBookPhysicals {
  binding: SpineBinding;
  finish: SpineFinish;
  face: SpineFace;
  caps: boolean;
  width: number;
  height: number;
  lean: number;
  depth: number;
  wear: number;
  spine: string;
  band: string;
  ink: string;
  publisherMark: string;
}

/** Deterministic integer hash so every book stays physically consistent across renders */
export function hashKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/** Normalized pseudo-random value in [0, 1) */
function unit(seed: number, offset = 0): number {
  const x = Math.sin(seed + offset * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function getPublisherMark(book: BookItem): string {
  const id = book.id;
  if (id.startsWith('book-hp-')) return 'BLB';
  if (id.startsWith('book-twilight-')) return 'L·B';
  if (id.startsWith('book-hg-')) return 'SCH';
  if (id.startsWith('book-dv-')) return 'DV';
  if (id === 'book-fourth-wing' || id === 'book-iron-flame' || id === 'rec-onyx-storm' || id === 'rec-threshing-day') {
    return 'RTB';
  }
  if (id === 'book-of-wisdom-tomorrowland') return 'TML';
  if (id === 'rec-alchemised') return 'DR';
  if (id === 'rec-briefer-history-of-time') return 'BAN';
  if (id === 'rec-thinking-fast-and-slow') return 'FSG';
  if (id === 'rec-the-love-hypothesis') return 'BRK';
  if (id === 'rec-see-you-at-the-top') return 'PEL';
  if (id === 'book-13-reasons-why') return 'RZB';
  if (id === 'book-fault-in-our-stars') return 'DUT';
  if (id === 'book-girl-on-the-train') return 'RVH';
  if (id === 'book-the-secret') return 'ATR';
  return String(book.year).slice(-2);
}

/**
 * Derives physical shelf attributes from page count + deterministic hash
 * tuned to match the calm, curated ShelfPortrait proportions.
 */
export function derivePhysicals(book: BookItem): DerivedBookPhysicals {
  const h = hashKey(book.id || book.title);
  const pages = Math.max(120, book.pages || 300);

  const binding: SpineBinding =
    pages > 420 ? 'hardcover' : pages < 260 ? 'mass' : 'paperback';

  const finish: SpineFinish =
    binding === 'hardcover'
      ? 'cloth'
      : unit(h, 1) > 0.5
      ? 'gloss'
      : 'matte';

  const height =
    binding === 'hardcover'
      ? Math.round(234 + unit(h, 2) * 18) // 234–252px
      : binding === 'mass'
      ? Math.round(202 + unit(h, 2) * 14) // 202–216px
      : Math.round(216 + unit(h, 2) * 16); // 216–232px

  const jitter = (unit(h, 3) - 0.5) * 4;
  const width = Math.max(26, Math.min(46, Math.round(pages * 0.044 + jitter + 14)));

  // Organic lived-in lean: ~25% straight, ~45% leaning left, ~30% leaning right
  const leanRoll = unit(h, 4);
  const lean =
    book.leanAngle !== 0
      ? Number((book.leanAngle * 2.1).toFixed(2))
      : leanRoll < 0.24
      ? 0
      : leanRoll < 0.68
      ? Number((-(1.4 + unit(h, 9) * 3.0)).toFixed(2)) // -1.4° .. -4.4°
      : Number((1.2 + unit(h, 10) * 2.3).toFixed(2)); // +1.2° .. +3.5°

  const depth = Number(((unit(h, 5) - 0.5) * 4).toFixed(1)); // -2..2px subtle variance
  const wear = Number((unit(h, 6) * 0.28).toFixed(2)); // 0..0.28

  const faceRoll = unit(h, 7);
  const face: SpineFace =
    faceRoll < 0.68 ? 'serif' : faceRoll < 0.92 ? 'sans' : 'mono';

  const caps = unit(h, 8) > 0.68;

  return {
    binding,
    finish,
    face,
    caps,
    width,
    height,
    lean,
    depth,
    wear,
    spine: book.spineColor,
    band: book.coverAccent,
    ink: book.textColor,
    publisherMark: getPublisherMark(book),
  };
}
