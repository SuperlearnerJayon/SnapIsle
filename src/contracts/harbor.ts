import type { CoinLedgerEntry, IslandModelHint, User } from './types';
import type { World } from './world';

export type Islander = Pick<User, 'userId' | 'nickname' | 'avatarColor'>;
export type Sailor = Islander & { open: boolean; following: boolean };
export type PublicPiece = {
  id: string;
  entityId: string;
  title: string;
  cover: string;
  kind: IslandModelHint;
};
export type GuestIsland = { host: Sailor; world: World; items: PublicPiece[] };
export type Statement = Pick<CoinLedgerEntry, 'reason' | 'deltaAvailable' | 'deltaFrozen' | 'createdAt' | 'entryId'>;
export type Harbor = { open: boolean; friends: Sailor[]; entries: Statement[] };
export type Creation = PublicPiece & {
  creator: Islander;
  publishedAt: string | null;
  mine: boolean;
  following: boolean;
  imported: boolean;
};
