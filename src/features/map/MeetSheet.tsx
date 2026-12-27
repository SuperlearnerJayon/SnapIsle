import { useState } from 'react';
import { ArrowLeft, MapPin } from 'lucide-react';
import type { FlashMeet } from '@/contracts/flash';
import { distanceMeters, nearbyMeters } from '@/contracts/nearby';
import type { MapMarker } from '@/contracts/types';
import { Photo, Sheet } from '@/ui/common';
import { FlashPanel, live, progress } from '../actions/Flash';
import type { View } from './leaflet';

// 地图中心只用于浏览这一带，不作为用户实时位置或打卡证明。
export function nearbyPlaces(pins: MapMarker[], center: View['center'] | undefined, rows: FlashMeet[]) {
  return pins.flatMap(pin => {
    const { entityId } = pin;
    if (!entityId || !center) return [];
    const distance = distanceMeters(pin, { lat: center[0], lng: center[1] });
    if (distance > nearbyMeters) return [];
    const meets = rows.filter(row => live(row) && row.entityId === entityId);
    return [{ pin, entityId, distance, meets }];
  }).sort((a,b) => Number(!!b.meets.length) - Number(!!a.meets.length) || a.distance - b.distance);
}

export function MeetSheet({ places, close, refresh, focus }: {
  places: ReturnType<typeof nearbyPlaces>; close: () => void; refresh: () => void;
  focus: (pin: MapMarker) => void;
}) {
  const [chosen, choose] = useState<string>();
  const selected = places.find(p => p.entityId === chosen);
  return <Sheet title="附近闪聚" close={close}>
    <section className="cardText meetSheet atlasList">
      {selected ? <>
        <button className="meetBack" onClick={() => choose(undefined)}><ArrowLeft size={16} />换个地方</button>
        <h2>{selected.pin.title}</h2>
        <button className="meetSpot" onClick={() => focus(selected.pin)}>
          <MapPin size={16} />{selected.pin.zoneLabel} · 在地图上看
        </button>
        <FlashPanel key={selected.entityId} id={selected.entityId} name={selected.pin.title} changed={refresh} />
      </> : <>
        <h2>附近闪聚</h2>
        <p>地图中心 5 公里内 · 选个地方，加入或发起一次碰面。</p>
        {!places.length && <small>这里还没有公开点位，移到其他街区看看。</small>}
        {places.map(({ pin, entityId, meets }) => <button className="flashChoice" key={entityId}
          onClick={() => choose(entityId)}>
          <Photo src={pin.photoMedia.thumbUrl} />
          <span>{pin.title}<small>{meets[0]?.title ?? pin.zoneLabel}</small></span>
          <b data-state={meets[0]?.state}>{meets.length > 1 ? `${meets.length} 场` : meets[0] ? progress(meets[0]) : '约人'}</b>
        </button>)}
      </>}
    </section>
  </Sheet>;
}
