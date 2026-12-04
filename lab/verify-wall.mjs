#!/usr/bin/env node
/**
 * sample-wall-lab — 本次直墙采样 / 弯墙规格的库内复核脚本。
 *
 * 运行：node lab/verify-wall.mjs
 *
 * 做四件事：
 *   1. 用 0.15 容差弦线化简（RDP）从 8 个原始采样还原 4 个保留桩；
 *   2. 用仓库构建产物 dist/main.mjs 的 Segment / Arc 核对直墙长度 10
 *      与弯墙弧长 3.1416，并核对圆心 (7,4)、半径 1、弧顶 (7,5)；
 *   3. 用弯墙弧 + 弦构造带圆弧的面，面积 = π/2（量到的面积留着）；
 *   4. 与对照旧多边形做并集 / 交集 / 差集，核对结果面积、圆弧参数保留，
 *      以及运算后旧多边形面积仍是原来的数（输入不被修改）。
 *
 * 同时把机器可读结果写到 lab/wall-report.json。
 */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import Flatten, {
  point,
  arc,
  segment,
  polygon,
  Polygon,
  BooleanOperations,
  CW,
  ORIENTATION
} from '../dist/main.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const report = {
  generatedAt: new Date().toISOString(),
  library: 'flatten-js (sample-wall-lab)',
  sampleCount: 8,
  tolerance: 0.15,
  samples: [
    [0, 0], [1, 0.1], [2, -0.1], [3, 0],
    [3, 2], [3.1, 3], [3, 4], [6, 4]
  ],
  expectedStakes: [[0, 0], [3, 0], [3, 4], [6, 4]],
  excluded: [
    { point: [1, 0.1], run: '底边 (0,0)-(3,0)', distance: 0.1 },
    { point: [2, -0.1], run: '底边 (0,0)-(3,0)', distance: 0.1 },
    { point: [3, 2], run: '竖边 (3,0)-(3,4)', distance: 0 },
    { point: [3.1, 3], run: '竖边 (3,0)-(3,4)', distance: 0.1 }
  ],
  checks: []
};

let failures = 0;
function check(name, condition, detail) {
  const ok = Boolean(condition);
  report.checks.push({ name, ok, detail: detail === undefined ? null : String(detail) });
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail !== undefined ? `  — ${detail}` : ''}`);
  if (!ok) {
    failures += 1;
    console.error(`        ↳ ${name} 未通过`);
  }
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/* ------------------------------------------------------------------ */
/* 1. 0.15 容差桩序列化简                                              */
/* ------------------------------------------------------------------ */

/** 点 p 到过 a、b 的直线的垂直距离（与题意“两端桩的连线”一致） */
function perpDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
}

/** 容差弦线化简：偏差 > tol 的点保留为桩，否则丢弃 */
function simplifyStakes(points, tol) {
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i += 1) {
      const d = perpDistance(points[i], points[s], points[e]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) {
      keep.add(idx);
      stack.push([s, idx], [idx, e]);
    }
  }
  return [...keep].sort((a, b) => a - b).map((i) => points[i]);
}

console.log('\n[1] 采样筛选：0.15 容差 → 桩序列');
const stakes = simplifyStakes(report.samples, report.tolerance);
check('化简得到 4 个桩', stakes.length === 4, `得到 ${stakes.length} 个`);
check(
  '桩序列恰为 (0,0),(3,0),(3,4),(6,4)',
  JSON.stringify(stakes) === JSON.stringify(report.expectedStakes),
  stakes.map((p) => `(${p[0]},${p[1]})`).join(' → ')
);

for (const ex of report.excluded) {
  const [px, py] = ex.point;
  const [a, b] = ex.run.startsWith('底边')
    ? [[0, 0], [3, 0]]
    : [[3, 0], [3, 4]];
  const d = perpDistance([px, py], a, b);
  check(
    `颠簸点 (${px},${py}) 到${ex.run}距离 ${ex.distance} ≤ 0.15`,
    approx(d, ex.distance, 1e-12) && d <= report.tolerance,
    `d=${d.toFixed(12)}`
  );
}

// 反证：只留 (0,0) 与 (6,4) 时，转弯桩偏离斜弦远超容差
const dCorner0 = perpDistance([3, 0], [0, 0], [6, 4]);
const dCorner1 = perpDistance([3, 4], [0, 0], [6, 4]);
check('(3,0) 不在 (0,0)-(6,4) 斜弦上（必须保留转弯桩）', dCorner0 > 0.15, `d=${dCorner0.toFixed(6)}`);
check('(3,4) 同样偏离斜弦（必须保留）', dCorner1 > 0.15, `d=${dCorner1.toFixed(6)}`);

/* ------------------------------------------------------------------ */
/* 2. 直墙长度与弯墙弧长（Flatten 几何类）                              */
/* ------------------------------------------------------------------ */

console.log('\n[2] 长度核对：直墙 3+4+3=10，弯墙弧长 3.1416');
const sBottom = segment(point(0, 0), point(3, 0));
const sVertical = segment(point(3, 0), point(3, 4));
const sTop = segment(point(3, 4), point(6, 4));
check('底边长度 = 3', approx(sBottom.length, 3), sBottom.length);
check('竖边长度 = 4', approx(sVertical.length, 4), sVertical.length);
check('顶边长度 = 3', approx(sTop.length, 3), sTop.length);

const straightLength = sBottom.length + sVertical.length + sTop.length;
check('直墙三段合计 = 10', approx(straightLength, 10), String(straightLength));
report.straightLength = straightLength;

// 上半圈：起点 (6,4) 对应角 π，终点 (8,4) 对应角 0，顺时针（角度递减）经过 π/2 → (7,5)
const wallArc = arc(point(7, 4), 1, Math.PI, 0, CW);
check('弯墙起点 = (6,4)', approx(wallArc.start.x, 6) && approx(wallArc.start.y, 4),
  `(${wallArc.start.x},${wallArc.start.y})`);
check('弯墙终点 = (8,4)', approx(wallArc.end.x, 8) && approx(wallArc.end.y, 4),
  `(${wallArc.end.x},${wallArc.end.y})`);
check('弧经过最高点 (7,5)', wallArc.contains(point(7, 5)), 'Arc.contains((7,5)) === true');
check('圆心与半径保留为 (7,4) / r=1',
  wallArc.pc.x === 7 && wallArc.pc.y === 4 && wallArc.r === 1,
  `pc=(${wallArc.pc.x},${wallArc.pc.y}), r=${wallArc.r}`);
check('扫角 = π（上半圈）', approx(wallArc.sweep, Math.PI, 1e-12), wallArc.sweep);
check('弧长 = π，四位小数 = 3.1416',
  wallArc.length.toFixed(4) === '3.1416' && approx(wallArc.length, Math.PI),
  `${wallArc.length.toFixed(12)} → ${wallArc.length.toFixed(4)}`);
check('3.1416 与圆周率相差不到千分之一',
  Math.abs(3.1416 - Math.PI) < 0.001,
  `|3.1416 − π| = ${Math.abs(3.1416 - Math.PI).toExponential(3)}`);
report.arcLength = wallArc.length;
report.arcLength4 = wallArc.length.toFixed(4);
report.totalLength = straightLength + Number(wallArc.length.toFixed(4));

/* ------------------------------------------------------------------ */
/* 3. 带圆弧的面：圆心半径留着，量到的面积也留着                         */
/* ------------------------------------------------------------------ */

console.log('\n[3] 弯墙圆弧面（弧 + 弦）面积');
const arcCap = new Polygon();
const capFace = arcCap.addFace([
  wallArc.clone(),
  segment(point(8, 4), point(6, 4))
]);
// 与库测试 Issue #7 相同的做法：布尔运算前把面统一到 CCW 方向
if (capFace.orientation() !== ORIENTATION.CCW) capFace.reverse();
check('圆弧面面积 = π/2 ≈ 1.5708（本次量到的面积保留）',
  approx(arcCap.area(), Math.PI / 2, 1e-12), arcCap.area().toFixed(12));
report.arcCapArea = arcCap.area();

/* ------------------------------------------------------------------ */
/* 4. 并集 / 交集 / 差集 + 旧多边形面积不变                             */
/* ------------------------------------------------------------------ */

console.log('\n[4] 并集 / 交集 / 差集与旧多边形对照');
// 拿来对照的旧多边形：矩形 (5,3)-(9,6)，面积 12，严格包住弯墙半圆面
const oldPoly = polygon([[5, 3], [9, 3], [9, 6], [5, 6]]);
const oldAreaBefore = oldPoly.area();
const oldSnapshot = oldPoly.clone();
const oldVerticesBefore = [...oldPoly.vertices].map((p) => [p.x, p.y]);
check('对照旧多边形面积 = 12', approx(oldAreaBefore, 12), String(oldAreaBefore));

const unionRes = BooleanOperations.unify(oldPoly, arcCap);
const intersectRes = BooleanOperations.intersect(oldPoly, arcCap);
const subtractRes = BooleanOperations.subtract(oldPoly, arcCap);

check('并集面积 = 12（半圆面被旧多边形包含）',
  approx(unionRes.area(), 12, 1e-9), unionRes.area().toFixed(6));
check('交集面积 = π/2 ≈ 1.5708',
  approx(intersectRes.area(), Math.PI / 2, 1e-9), intersectRes.area().toFixed(6));

const intersectArc = [...intersectRes.edges]
  .map((e) => e.shape)
  .find((s) => s && s.name === 'arc');
check('交集结果中的圆弧圆心 (7,4)、半径 1 保留',
  intersectArc && intersectArc.pc.x === 7 && intersectArc.pc.y === 4 && intersectArc.r === 1,
  intersectArc ? `pc=(${intersectArc.pc.x},${intersectArc.pc.y}), r=${intersectArc.r}` : '无圆弧边');

check('差集面积 = 12 − π/2 ≈ 10.4292（旧矩形挖去半圆孔）',
  approx(subtractRes.area(), 12 - Math.PI / 2, 1e-9), subtractRes.area().toFixed(6));
check('差集结果为外环 + 圆弧孔两个面',
  subtractRes.faces.size === 2, `faces=${subtractRes.faces.size}`);

const subtractArc = [...subtractRes.edges]
  .map((e) => e.shape)
  .find((s) => s && s.name === 'arc');
check('差集圆弧孔的圆心 (7,4)、半径 1 仍在',
  subtractArc && subtractArc.pc.x === 7 && subtractArc.pc.y === 4 && subtractArc.r === 1,
  subtractArc ? `pc=(${subtractArc.pc.x},${subtractArc.pc.y}), r=${subtractArc.r}` : '无圆弧边');

// 关键验收：三集运算做完，拿来对照的旧多边形面积仍是原来的数，顶点也不变
const oldVerticesAfter = [...oldPoly.vertices].map((p) => [p.x, p.y]);
check('运算后旧多边形面积仍是 12',
  approx(oldPoly.area(), oldAreaBefore, 1e-12) && approx(oldPoly.area(), 12),
  `before=${oldAreaBefore}, after=${oldPoly.area()}`);
check('运算后旧多边形顶点不变（输入未被改写）',
  JSON.stringify(oldVerticesAfter) === JSON.stringify(oldVerticesBefore)
    && approx(oldSnapshot.area(), 12),
  oldVerticesAfter.map((p) => `(${p[0]},${p[1]})`).join(' '));

report.boolean = {
  oldPolygon: { vertices: oldVerticesBefore, area: oldAreaBefore },
  unionArea: unionRes.area(),
  intersectArea: intersectRes.area(),
  subtractArea: subtractRes.area(),
  oldAreaAfter: oldPoly.area(),
  oldVerticesAfter
};

/* ------------------------------------------------------------------ */
/* 报告与退出码                                                        */
/* ------------------------------------------------------------------ */

report.ok = failures === 0;
report.failedChecks = failures;
writeFileSync(join(ROOT, 'lab', 'wall-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(`\n报告已写入 lab/wall-report.json`);
console.log(`直墙长度=${report.straightLength}　弯墙弧长=${report.arcLength4}　整道墙(标注值)=${report.totalLength}`);
if (failures > 0) {
  console.error(`\n${failures} 项核对失败。`);
  process.exit(1);
}
console.log('\n全部核对通过：8 采样 → 4 桩；直墙 10；弯墙 3.1416；并/交/差后旧多边形面积仍为 12。');
