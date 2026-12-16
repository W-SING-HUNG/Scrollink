import test from 'node:test';
import assert from 'node:assert/strict';
import {detectSeams} from '../product/client/stitch.js';
import {wallpaperPair} from './stitch-fixtures.mjs';

test('Foreground matching: scroll under fixed textured wallpaper without changing source scale', async ()=>{
  for (const type of ['chat','article']) for(const seed of [31421,31422]){
    const {frames,dy,h,top,bottom}=wallpaperPair(type,seed);
    const [seam]=await detectSeams(frames);
    assert.equal(seam.status,'auto',type+' '+seed);
    assert.equal(seam.match.method,'foreground');
    assert.equal(h-seam.cutBefore-seam.cutAfter,dy);
    assert.ok(seam.cutBefore>=bottom);
    assert.ok(seam.cutAfter>=top);
  }
});
test('Foreground matching: coincident stationary backgrounds and repeated items never suffice', async ()=>{
  for(const type of ['periodic','gap','other','reverse','same','shared-card']){
    const seeds=type==='periodic'?[31435,31448,31472,31483,31517]:[31421,31422];
    for(const seed of seeds){
      const {frames}=wallpaperPair(type,seed);
      const [seam]=await detectSeams(frames);
      assert.notEqual(seam.status,'auto',type+' '+seed);
      assert.equal(seam.cutAfter+seam.cutBefore,0);
      assert.equal(seam.match,undefined);
    }
  }
});
