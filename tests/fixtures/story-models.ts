import type { ModelPrimitive, Vec3 } from '../../src/contracts/types';
import { parseGeometry } from '../../src/server/entity-models/geometry';

// 展示岛的两件手制摆件；走和生成结果相同的几何校验、缩放和拾取。
const box = (color: string, position: Vec3, size: Vec3, tilt = 0, lit = false): ModelPrimitive =>
  ({ kind: lit ? 'lit' : 'box', position, size, rotation: [tilt,0,0], color });
const leaves = (color: string, position: Vec3, radii: Vec3): ModelPrimitive =>
  ({ kind: 'rock', position, radii, rotation: [0,position[0],0], low: false, color });
const trunk = (color: string, position: Vec3, radius: number, height: number, angle = 0, topRatio = .75): ModelPrimitive =>
  ({ kind: 'cyl', position, radius, height, rotation: [0,0,angle], topRatio, segments: 9, color });

export function flowerShop() {
  const wood = '#864530', brick = '#ac4b36', light = '#ffe592';
  const pieces = [
    box('#ffe1ad',[0,1.3,0],[4,2.6,2.8]), box(wood,[0,.14,0],[4.12,.28,2.92]),
    box(wood,[0,2.55,0],[4.35,.18,3.1]), box(brick,[0,3,.8],[4.55,.21,1.97],.51),
    box('#cc6745',[0,3,-.8],[4.55,.21,1.97],-.51), box(wood,[0,3.48,0],[4.6,.14,.2]),
    box(brick,[1.36,3.34,-.47],[.48,1,.48]), box(wood,[1.36,3.86,-.47],[.6,.12,.6]),
    box(wood,[1.04,1.05,1.44],[.96,2.1,.12]), box(light,[1.04,1.4,1.52],[.7,1,.08],0,true),
    box('#ed9d46',[1.34,.8,1.56],[.1,.1,.08]), box('#bb754c',[1.04,.11,1.71],[1.12,.22,.53]),
    box(wood,[-.65,1.37,1.44],[1.96,1.52,.12]), box(wood,[-.65,.6,1.57],[2.12,.14,.36]),
    box(wood,[0,1.4,-1.42],[2.5,1.35,.1]),
  ];
  for (let i=0; i<3; i++) {
    pieces.push(box(light,[-1.25+i*.6,1.4,1.51],[.51,1.17,.08],0,true),
      box('#83aaa2',[i*.78-.78,1.4,-1.49],[.66,1.07,.07]));
  }
  for (let i=0; i<11; i++) {
    const color = i%2 ? '#ffefc6' : '#de523c', x = (i-5)*.393;
    pieces.push(box(color,[x,2.23,1.91],[.393,.11,1.08],.39), box(color,[x,1.94,2.39],[.393,.22,.09]));
  }
  for (const x of [-1.72,1.83]) {
    pieces.push(trunk('#c06b40',[x,.29,1.88],.26,.58,0,1.32),leaves('#469163',[x,.81,1.88],[.46,.49,.44]));
    for (let i=0;i<5;i++) pieces.push(leaves(i%2 ? '#f68e87' : '#fff4dd',
      [x+.38*Math.cos(i*1.26),.91+.27*Math.sin(i*1.26),2.16],[.125,.14,.12]));
  }
  return parseGeometry({ version:1, primitives:pieces, animation:'NONE' });
}

export function ginkgo() {
  const wood = '#925839';
  const pieces = [trunk(wood,[0,1.56,0],.38,3.12), trunk(wood,[-.62,2.28,.1],.19,1.96,.84),
    trunk(wood,[.68,2.63,0],.23,2.35,-.92), trunk('#704028',[.08,.21,-.12],.51,.42)];
  for (let i=0; i<18; i++) {
    const a = i * 2.39996, r = 1.68*Math.sqrt(i/18), y = 4.7 - 1.42*r*r/3;
    pieces.push(leaves(['#ffd96a','#f8a536','#f8c347','#e78826'][i%4],
      [Math.cos(a)*r+.19, y, Math.sin(a)*r*.81],[1.09,.86+Math.sin(i)*.2,.91]));
  }
  return parseGeometry({ version:1, primitives:pieces, animation:'SWAY' });
}
