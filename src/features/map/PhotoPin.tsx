import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FlashMeet } from '@/contracts/flash';
import type { MapMarker } from '@/contracts/types';
import { Photo } from '@/ui/common';
import { Zap } from 'lucide-react';
import { progress } from '../actions/Flash';
import { place, type CanvasMap } from './leaflet';

export function PhotoPin({ map, pin, selected, meet, count, select }: {
  map: CanvasMap; pin: MapMarker; selected: boolean; meet?: FlashMeet; count: number; select: () => void;
}) {
  const [container] = useState(() => document.createElement('div'));
  const priority = selected ? 2000 : meet ? 1000 : 0;
  const { lat, lng } = pin;
  useEffect(() => {
    const marker = place(map, [lat, lng], container, priority);
    return () => marker.remove();
  }, [map, lat, lng, container, priority]);
  const activity = meet && '闪聚 · ' + progress(meet);
  return createPortal(
    <button
      className={['photoPin', pin.isOverlapShared && 'overlapping', meet && 'activeMeet'].filter(Boolean).join(' ')}
      aria-label={[pin.title, pin.zoneLabel, count > 1 && `共 ${count} 处`, activity].filter(Boolean).join(' · ')}
      data-state={meet?.state}
      aria-pressed={selected}
      onClick={event => { event.stopPropagation(); select(); }}
    >
      <span className="pinCrop"><Photo src={pin.photoMedia.thumbUrl} /></span>
      {count > 1 ? <i>{count}</i> : pin.isOverlapShared && <i>双</i>}
      {activity && <span key={activity} className="liveLabel" title={activity}><Zap size={14} fill="currentColor"/></span>}
    </button>, container,
  );
}
