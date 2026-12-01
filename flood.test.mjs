import test from 'node:test';
import assert from 'node:assert/strict';
import {floodLayer,floodHistory} from './dist/flood-model.js';
test('annual display only filters supported source years',()=>{assert.equal(floodLayer('2011')[0].definitionExpression,'year2011 = 1');assert.throws(()=>floodLayer('2026'));assert.throws(()=>floodLayer('2011 OR 1=1'));});
test('frequency bins match the visible legend',()=>{assert.deepEqual(floodLayer()[0].drawingInfo.renderer.classBreakInfos.map(b=>b.classMaxValue),[3,7,12]);});
test('no spatial record is unknown, not zero-risk',()=>{assert.equal(floodHistory([]),null);});
test('history unions boundary intersections without double counting years',()=>{const r=floodHistory([{attributes:{year2011:1,year2012:0}},{attributes:{year2011:1,year2012:1}}]);assert.deepEqual(r.years,[2011,2012]);assert.equal(r.count,2);assert.equal(r.overlap,true);});
