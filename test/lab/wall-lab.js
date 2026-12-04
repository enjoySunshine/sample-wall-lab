/**
 * sample-wall-lab — 直墙采样 / 弯墙验收测试
 *
 * 对应任务规格：
 *  - 8 个直墙采样按顺序记录；0.15 容差内、离两端桩连线不超过 0.15 的采样不单独立桩；
 *  - 保留桩序列 (0,0) → (3,0) → (3,4) → (6,4)，四个抖动点不进桩序列；
 *  - 直墙三段长度 3/4/3，合计 10；
 *  - 末尾弯墙为圆心 (7,4)、半径 1、(6,4) 经 (7,5) 到 (8,4) 的上半圈，弧长 3.1416；
 *  - 带圆弧的面保留圆心与半径、量到的面积保留；并集/交集/差集后对照旧多边形面积仍是原数。
 */

'use strict';

import { expect } from 'chai';
import Flatten from '../../index';
import { point, arc, segment, polygon, Polygon, CW, ORIENTATION } from '../../index';

const { BooleanOperations } = Flatten;

const SAMPLES = [
  [0, 0], [1, 0.1], [2, -0.1], [3, 0],
  [3, 2], [3.1, 3], [3, 4], [6, 4]
];
const STAKES = [[0, 0], [3, 0], [3, 4], [6, 4]];
const TOL = 0.15;

function perpDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
}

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

describe('#sample-wall-lab 直墙采样与弯墙', function () {
  describe('采样筛选与桩序列', function () {
    it('共有 8 个按顺序记录的直墙采样', function () {
      expect(SAMPLES).to.have.length(8);
      expect(SAMPLES[0]).to.deep.equal([0, 0]);
      expect(SAMPLES[SAMPLES.length - 1]).to.deep.equal([6, 4]);
    });

    it('0.15 容差化简后只留下 4 个桩：(0,0),(3,0),(3,4),(6,4)', function () {
      const stakes = simplifyStakes(SAMPLES, TOL);
      expect(stakes).to.deep.equal(STAKES);
    });

    it('四个抖动点到所属桩连线的距离都不超过 0.15', function () {
      expect(perpDistance([1, 0.1], [0, 0], [3, 0])).to.be.closeTo(0.1, 1e-12);
      expect(perpDistance([2, -0.1], [0, 0], [3, 0])).to.be.closeTo(0.1, 1e-12);
      expect(perpDistance([3, 2], [3, 0], [3, 4])).to.be.closeTo(0, 1e-12);
      expect(perpDistance([3.1, 3], [3, 0], [3, 4])).to.be.closeTo(0.1, 1e-12);
      for (const p of [[1, 0.1], [2, -0.1], [3, 2], [3.1, 3]]) {
        const run = (p[0] === 1 || p[0] === 2) ? [[0, 0], [3, 0]] : [[3, 0], [3, 4]];
        expect(perpDistance(p, run[0], run[1])).to.be.at.most(TOL);
      }
    });

    it('若只留 (0,0) 与 (6,4)，转弯桩 (3,0)、(3,4) 都会偏离斜弦超过 0.15', function () {
      expect(perpDistance([3, 0], [0, 0], [6, 4])).to.be.greaterThan(TOL);
      expect(perpDistance([3, 4], [0, 0], [6, 4])).to.be.greaterThan(TOL);
    });
  });

  describe('直墙长度', function () {
    it('三段长度为 3、4、3，合计 10', function () {
      const l1 = segment(point(0, 0), point(3, 0)).length;
      const l2 = segment(point(3, 0), point(3, 4)).length;
      const l3 = segment(point(3, 4), point(6, 4)).length;
      expect(l1).to.equal(3);
      expect(l2).to.equal(4);
      expect(l3).to.equal(3);
      expect(l1 + l2 + l3).to.equal(10);
    });
  });

  describe('末尾弯墙圆弧', function () {
    const wallArc = arc(point(7, 4), 1, Math.PI, 0, CW);

    it('圆心与半径保留：圆心 (7,4)，半径 1', function () {
      expect(wallArc.pc.x).to.equal(7);
      expect(wallArc.pc.y).to.equal(4);
      expect(wallArc.r).to.equal(1);
    });

    it('从 (6,4) 出发，经过最高点 (7,5)，到达 (8,4)', function () {
      expect(wallArc.start.x).to.be.closeTo(6, 1e-12);
      expect(wallArc.start.y).to.be.closeTo(4, 1e-12);
      expect(wallArc.end.x).to.be.closeTo(8, 1e-12);
      expect(wallArc.end.y).to.be.closeTo(4, 1e-12);
      expect(wallArc.contains(point(7, 5))).to.equal(true);
    });

    it('走上半圈（扫角 π），弧长写成四位小数是 3.1416，与 π 相差不到千分之一', function () {
      expect(wallArc.sweep).to.be.closeTo(Math.PI, 1e-12);
      expect(wallArc.length).to.be.closeTo(Math.PI, 1e-12);
      expect(wallArc.length.toFixed(4)).to.equal('3.1416');
      expect(Math.abs(3.1416 - Math.PI)).to.be.lessThan(0.001);
    });
  });

  describe('带圆弧的面与并集/交集/差集', function () {
    it('弯墙弧加弦围成的半圆面面积为 π/2，圆弧参数保留', function () {
      const cap = new Polygon();
      const face = cap.addFace([
        arc(point(7, 4), 1, Math.PI, 0, CW),
        segment(point(8, 4), point(6, 4))
      ]);
      if (face.orientation() !== ORIENTATION.CCW) face.reverse();
      expect(cap.area()).to.be.closeTo(Math.PI / 2, 1e-12);
      const arcEdge = [...cap.edges].map((e) => e.shape).find((s) => s.name === 'arc');
      expect(arcEdge.pc.x).to.equal(7);
      expect(arcEdge.pc.y).to.equal(4);
      expect(arcEdge.r).to.equal(1);
    });

    it('并集、交集、差集做完，对照旧多边形面积仍是原来的数 12', function () {
      const oldPoly = polygon([[5, 3], [9, 3], [9, 6], [5, 6]]);
      const oldArea = oldPoly.area();
      expect(oldArea).to.equal(12);
      const oldVertices = [...oldPoly.vertices].map((p) => [p.x, p.y]);

      const cap = new Polygon();
      const face = cap.addFace([
        arc(point(7, 4), 1, Math.PI, 0, CW),
        segment(point(8, 4), point(6, 4))
      ]);
      if (face.orientation() !== ORIENTATION.CCW) face.reverse();

      const u = BooleanOperations.unify(oldPoly, cap);
      const i = BooleanOperations.intersect(oldPoly, cap);
      const d = BooleanOperations.subtract(oldPoly, cap);

      expect(u.area()).to.be.closeTo(12, 1e-9);
      expect(i.area()).to.be.closeTo(Math.PI / 2, 1e-9);
      expect(d.area()).to.be.closeTo(12 - Math.PI / 2, 1e-9);
      expect(d.faces.size).to.equal(2);

      const resultArc = [...d.edges].map((e) => e.shape).find((s) => s.name === 'arc');
      expect(resultArc.pc.x).to.equal(7);
      expect(resultArc.pc.y).to.equal(4);
      expect(resultArc.r).to.equal(1);

      // 关键验收：运算后旧多边形本身面积与顶点不变
      expect(oldPoly.area()).to.equal(oldArea);
      expect(oldPoly.area()).to.equal(12);
      expect([...oldPoly.vertices].map((p) => [p.x, p.y])).to.deep.equal(oldVertices);
    });
  });
});
