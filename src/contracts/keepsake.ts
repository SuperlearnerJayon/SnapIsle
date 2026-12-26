// Geometry and surface derived from one owned memory, never a public entity URL.
export interface Keepsake {
  memoryId: string;
  positions: number[];
  uv: number[];
  triangles: number[];
  surfaceUrl: string;
  spring: number;
}
