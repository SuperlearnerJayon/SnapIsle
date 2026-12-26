import { Hand, Maximize } from 'lucide-react';
import { dateText } from '@/ui/common';
import './print.css';

// Small hand-lettered figures keep the same pen strokes on phones and desktops.
const digits = [
  'M8 1C4 -1 -2 8 1 10C5 13 13 1 8 1Z',
  'M1 5L8 1L3 11',
  'M1 4C5 -2 13 1 8 5L0 10Q5 10 9 11',
  'M1 3Q10 -2 9 2Q9 4 4 6C15 5 5 14 0 10',
  'M6 1L0 8L10 7M9 3L5 11',
  'M11 1L5 1L2 6C12 2 10 12 0 10',
  'M10 1C4 2 -3 11 3 11C9 11 13 3 2 7',
  'M1 2L11 1L2 11',
  'M4 5C12 11 -3 13 1 8C3 6 11 4 9 1C7 -1 -2 3 4 5Z',
  'M8 6C-2 10 1 1 8 1C13 1 4 10 1 11',
];
export function InkDate({ value }: { value: string }) {
  const d = new Date(value);
  const text = [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('.');
  return (
    <time dateTime={value} aria-label={dateText(value)}>
      <svg
        aria-hidden
        viewBox="0 0 135 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {Array.from(text, (n, i) => (
          <path
            key={i}
            transform={'translate(' + (i * 13.2 + 2) + ' ' + (i % 3 === 0 ? 2.5 : 1.7) + ')'}
            d={n === '.' ? 'M5 10L5.8 10' : digits[Number(n)]}
          />
        ))}
      </svg>
    </time>
  );
}
export function Print({
  src,
  date,
  title,
  alt,
  open,
  loaded,
  heart,
  liked,
  play,
  dir = 0,
}: {
  src: string;
  date: string;
  title: string;
  alt?: string;
  open: () => void;
  loaded?: () => void;
  heart?: () => void;
  liked?: boolean;
  play?: () => void;
  dir?: number;
}) {
  const ink = (
    <svg
      aria-hidden
      viewBox="0 0 60 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M30 36C25 34 0 22 5 12Q11 3 22 16C30 -9 49 1 30 36ZM45 13L52 8M47 20L56 20" />
    </svg>
  );
  return (
    <div className="printStack">
      <div className="snapshot" data-dir={dir} key={src}>
        <button className="filmImage" aria-label={title} onClick={open}>
          <img src={src} alt={alt || title} onLoad={loaded} draggable={false} />
          <i>
            <Maximize size={17} />
          </i>
        </button>
        {play && (
          <button className="toySeal" aria-label="捏捏乐" onClick={play}>
            <Hand size={16} />
            捏捏乐
          </button>
        )}
        <footer>
          <InkDate value={date} />
          {heart ? (
            <button className="inkHeart" aria-pressed={liked} onClick={heart} aria-label="喜欢这个名字">
              {ink}
            </button>
          ) : (
            <span className="inkHeart">{ink}</span>
          )}
        </footer>
      </div>
    </div>
  );
}
