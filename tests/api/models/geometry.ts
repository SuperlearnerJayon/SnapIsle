import assert from 'node:assert/strict';
import type { EntityThreeModelSpec } from '../../../src/contracts/types';

const box = {
  kind: 'box', position: [2, 3, -1], rotation: [0, 0, Math.PI / 2],
  color: '#AA2233', size: [4, 2, 1],
};
export const draft = { version: 1, primitives: [box], animation: 'NONE' };
export const invalid = [
  { ...draft, primitives: [{ ...box, size: [1, -1, 1] }] },
  { ...draft, primitives: [{ ...box, material: { url: 'https://invalid.example/' } }] },
  { ...draft, primitives: Array(161).fill(box) },
  { ...draft, primitives: [{ ...box, kind: 'script' }] },
];

function near(actual: number[], expected: number[]) {
  assert.equal(actual.length, 3);
  expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-6,
    `实际 ${actual}，预期 ${expected}`));
}

/** 绕 Z 旋转后最长轴从 X 变为 Y；原语仍使用局部全尺寸。 */
export function verifyGeometry(spec: EntityThreeModelSpec) {
  assert.equal(spec.version, 1);
  assert.equal(spec.animation, 'NONE');
  assert.equal(spec.primitives.length, 1);
  const part = spec.primitives[0];
  assert.equal(part.kind, 'box');
  near(part.size, [1, 0.5, 0.25]);
  near(part.rotation, box.rotation);
  near(part.position, [0, 0.5, 0]);
  near(spec.bounds.min, [-0.25, 0, -0.125]);
  near(spec.bounds.max, [0.25, 1, 0.125]);
  near(spec.hitBox.center, [0, 0.5, 0]);
  near(spec.hitBox.size, [0.5, 1, 0.25]);
}