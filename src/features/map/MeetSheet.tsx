import { useState } from 'react';
import { ArrowLeft, MapPin, Plus } from 'lucide-react';
import type { FlashMeet } from '@/contracts/flash';
import { distanceMeters, nearbyMeters } from '@/contracts/nearby';
import type { MapMarker } from '@/contracts/types';
import { Photo, Sheet } from '@/ui/common';
import { FlashPanel, FlashEntry, live } from '../actions/Flash';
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

export function MeetSheet({ initialId, places, close, refresh, focus }: {
  initialId?: string; places: ReturnType<typeof nearbyPlaces>; close: () => void; refresh: () => void;
  focus: (pin: MapMarker) => void;
}) {
  const [chosen, choose] = useState(initialId);
  const [choosing, invite] = useState(false);
  const active = places.filter(p => p.meets.length > 0);
  const selected = places.find(p => p.entityId === chosen);
  return <Sheet title="附近闪聚" close={close}>
    <section className="cardText meetSheet atlasList">
      {selected ? <>
        <button className="meetBack" onClick={() => choose(undefined)}><ArrowLeft size={16} />换个地方</button>
        <h2>{selected.pin.title}</h2>
        <button className="meetSpot" onClick={() => focus(selected.pin)}>
          <MapPin size={16} />{selected.pin.zoneLabel} · 在地图上看
        </button>
        <FlashPanel key={selected.entityId} id={selected.entityId} name={selected.pin.title} changed={refresh} compose={!selected.meets.length} />
      </> : <>
        <h2>附近闪聚</h2>
        <p>地图中心 5 公里内 · {active.length ? '现在可以加入' : '选个地方，约附近的人一起碰面'}</p>
        {!places.length && <small>这里还没有公开点位，移到其他街区看看。</small>}
        {active.map(({pin, entityId, meets}) => <section className="flashPanel livePlace" key={entityId}>
          <button className="meetSpot" onClick={() => focus(pin)}>
            <Photo src={pin.photoMedia.thumbUrl}/>{pin.title}<MapPin size={16}/>
          </button>
          {meets.map(m => <FlashEntry key={m.id} m={m} refresh={refresh}/>)}
        </section>)}
        {!!active.length && <button className="meetSpot" aria-expanded={choosing} onClick={() => invite(!choosing)}>
          <Plus size={16}/>{choosing ? '收起地点' : '发起闪聚'}
        </button>}
        {(!active.length || choosing) && places.map(({ pin, entityId, meets }) => <button className="flashChoice" key={entityId}
          onClick={() => choose(entityId)}>
          <Photo src={pin.photoMedia.thumbUrl} />
          <span>{pin.title}<small>{pin.zoneLabel}</small></span>
          <b>{meets.length ? '查看' : '约人'}</b>
        </button>)}
      </>}
    </section>
  </Sheet>;
}
