import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const camera=readFileSync(new URL('status-camera-effects.js',root),'utf8');
const gpu=readFileSync(new URL('leon-ai-effects/beard-webgl3d.js',root),'utf8');
const html=readFileSync(new URL('index.html',root),'utf8');
const sw=readFileSync(new URL('sw.js',root),'utf8');
test('public app does not load or precache the experimental beard WebGL renderer',()=>{
 new vm.Script(camera);new vm.Script(gpu);
 assert.doesNotMatch(html,/<script[^>]+src=["'][^"']*beard-(?:styles|webgl3d)\.js/i);
 assert.doesNotMatch(sw,/beard-(?:styles|webgl3d)\.js/);
 assert.match(camera,/const beardPresets=\[\]/);
 assert.match(gpu,/preserveDrawingBuffer:true/);
});
