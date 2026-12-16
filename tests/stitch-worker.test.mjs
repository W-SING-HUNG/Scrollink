import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as Thread, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {detectSeams} from '../product/client/stitch.js';
import {feed, viewport} from './stitch-fixtures.mjs';

if (!isMainThread) {
  // Translate Web Worker messages to a real isolated Node thread for this test.
  globalThis.self = {postMessage: data => parentPort.postMessage(data)};
  await import(workerData);
  parentPort.on('message', data => globalThis.self.onmessage({data}));
} else {
  const samples = () => {
    const source = feed({width:200,height:1740,mode:'article'});
    return [0,220,560,815].map((offset,i) => viewport(source, offset, {height:619,seed:i}));
  };
  async function usingWorker(Constructor, fn) {
    const before = globalThis.Worker;
    try { globalThis.Worker = Constructor; await fn(); }
    finally { if (before) globalThis.Worker = before; else delete globalThis.Worker; }
  }
  test('Stitch worker: an actual isolated thread returns the same three seams', async () => {
    const frames = samples();
    const expected = await detectSeams(frames);
    let replies = 0, stopped = 0;
    await usingWorker(class {
      constructor(url) {
        this.thread = new Thread(new URL(import.meta.url), {workerData:url.href});
        this.thread.on('message', data => { replies++; this.onmessage?.({data}); });
        this.thread.on('error', err => this.onerror?.(err));
      }
      terminate(){stopped++;this.thread.terminate();}
      postMessage(msg){this.thread.postMessage(msg);}
    }, async () => assert.deepEqual(await detectSeams(frames), expected));
    assert.equal(stopped, 1);
    assert.equal(replies, 3);
  });
  test('Stitch worker: missing support, start failure and message failure keep local results', async () => {
    const frames = samples();
    const expected = await detectSeams(frames);
    for (const Constructor of [
      class {constructor(){throw new Error('worker unavailable');}},
      class {postMessage(){queueMicrotask(() => this.onerror?.({preventDefault(){}}));} terminate(){}},
      class {postMessage(){queueMicrotask(() => this.onmessageerror?.());} terminate(){}},
      class {postMessage(){queueMicrotask(() => this.onmessage?.({data:{seam:null}}));} terminate(){}}
    ]) await usingWorker(Constructor, async () => assert.deepEqual(await detectSeams(frames), expected));
  });
  test('Stitch worker: abort terminates a pending worker and never returns a partial batch', async () => {
    const controller = new AbortController();
    let terminated = 0;
    await usingWorker(class {
      postMessage(){queueMicrotask(() => controller.abort());}
      terminate(){terminated++;}
    }, async () => {
      await assert.rejects(detectSeams(samples(), {signal:controller.signal}), {name:'AbortError'});
    });
    assert.equal(terminated, 1);
  });
}
