import assert from 'node:assert/strict';
import test from 'node:test';
import {coverCell,coverClassifier,coverGrid,NO_COVER} from './dist/obstacle-model.js';

test('browser classifier reads signed AlphaEarth bands and preserves missing pixels',()=>{
  const classify=coverClassifier({
    bands:64,classes:['trees','crops','buildings','open','water'],
    coefficients:Array.from({length:5},(_,i)=>[i===1?15:i===2?-15:0,...Array(63).fill(0)]),
    intercept:[0,0,0,0,0],
  });
  const samples=new Int8Array(64*3);
  samples[0]=90;samples[64]=-90;samples[128]=-128;
  assert.deepEqual(classify(samples),[1,100]);
  assert.deepEqual(classify(samples,64),[2,100]);
  assert.deepEqual(classify(samples,128),[NO_COVER,0]);
});

test('visible scan rejects very large windows and reports out-of-grid points',()=>{
  const grid=coverGrid([100,14,100.002,14.002]);
  assert.ok(grid.width>20&&grid.height>20);
  assert.equal(coverCell(grid,{lon:100.00001,lat:14.00199}),0);
  assert.equal(coverCell(grid,{lon:100.01,lat:14}),-1);
  assert.equal(coverGrid([100,14,100.5,14.5]),null);
});
