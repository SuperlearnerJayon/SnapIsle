import { ChevronLeft, ChevronRight } from 'lucide-react';
import './page-arrows.css';

export function PageArrows({ index, count, go, previous = '上一张', next = '下一张' }: {
  index:number; count:number; go:(next:number) => void; previous?:string; next?:string;
}) {
  if (count < 2) return null;
  return <>
    <button type="button" className="filmArrow" aria-label={previous} disabled={!index} onClick={() => go(index-1)}>
      <ChevronLeft aria-hidden />
    </button>
    <button type="button" className="filmArrow later" aria-label={next} disabled={index === count-1} onClick={() => go(index+1)}>
      <ChevronRight aria-hidden />
    </button>
  </>;
}
