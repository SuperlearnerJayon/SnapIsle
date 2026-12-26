// Geometry and surface derived from one owned memory, never a public entity URL.
export interface Keepsake {
  memoryId: string;
  positions: number[];
  uv: number[];
  triangles: number[];
  surfaceUrl: string;
  spring: number;
}

/** 仅针对未撤回的公开副本，不含私有相遇标识。 */
export type PublicKeepsake = Omit<Keepsake, 'memoryId'> & { contributionId: string };
