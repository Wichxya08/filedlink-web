import test from 'node:test';
import assert from 'node:assert/strict';
import {ll, ORIGIN} from './dist/model.js';
import {scoreSpot} from './dist/spot-score.js';

function rectangle(layer, bounds, properties = {}) {
  const [x1, y1, x2, y2] = bounds;
  const ring = [[x1,y1], [x2,y1], [x2,y2], [x1,y2], [x1,y1]].map(([x,y]) => {
    const {lat, lon} = ll(x,y);
    return [lon,lat];
  });
  return {layer, feature: {properties, geometry: {type:'Polygon', coordinates:[ring]}}};
}

test('nearby mapped buildings and trees lower the environmental score', () => {
  const building = rectangle('building', [-35,-35,35,35]);
  const woods = rectangle('landcover', [-85,-85,85,85], {class:'wood'});
  const open = scoreSpot(ORIGIN, [], []);
  const built = scoreSpot(ORIGIN, [], [building]);
  const dense = scoreSpot(ORIGIN, [], [building, woods]);
  assert.equal(open.score, 10);
  assert.ok(dense.score < built.score && built.score < open.score);
  assert.equal(dense.trees.nearest, 0);
  assert.equal(dense.structures.nearest, 0);
});

test('far buildings and open grass do not count, and duplicate features do not lower the score', () => {
  const far = rectangle('building', [100,100,150,150]);
  const grass = rectangle('landcover', [-50,-50,50,50], {class:'grass'});
  const wall = {category:'building', ...ll(21,0), width:2};
  const single = scoreSpot(ORIGIN, [wall], []);
  assert.ok(single.score < 10);
  assert.equal(single.structures.nearest, 20);
  assert.deepEqual(scoreSpot(ORIGIN, [wall, wall], [far, grass]), single);
});

test('mapped polygons with holes measure distance to the nearest occupied boundary', () => {
  const square = rectangle('building', [-60,-60,60,60]);
  const hole = rectangle('building', [-20,-20,20,20]).feature.geometry.coordinates[0].reverse();
  square.feature.geometry.coordinates.push(hole);
  const result = scoreSpot(ORIGIN, [], [square]);
  assert.equal(result.structures.nearest, 20);
  assert.ok(result.score > 0 && result.score < 10);
});
