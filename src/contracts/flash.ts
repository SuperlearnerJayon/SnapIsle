export type FlashMeet = {
  id: string;
  entityId: string;
  title: string;
  place: string;
  goal: number;
  until: number;
  count: number;
  mine: boolean;
  joined: boolean;
  state: 'OPEN' | 'READY' | 'CANCELLED' | 'EXPIRED';
};
export type FlashCommand =
  | {
      op: 'create';
      entityId: string;
      title: string;
      place: string;
      minutes: number;
      goal: number;
      key: string;
    }
  | { op: 'join' | 'leave' | 'cancel'; id: string };
