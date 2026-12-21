import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('the status camera and creative assistant do not expose beard effects',()=>{
 const camera=read('status-camera-effects.js');
 const assistant=read('status-smart-assistant.js');
 const html=read('index.html');
 const sw=read('sw.js');
 assert.doesNotMatch(camera+assistant,/data-man-(?:look|strength)|data-beard-preset|KLKBeardMask|drawManLook|\bbarba\b/i);
 assert.doesNotMatch(html,/src="[^"]*beard-/i);
 const cameraScript=html.match(/src="(\.\/status-camera-effects\.js\?v=\d+)"/)?.[1];
 assert.ok(cameraScript);
 assert.ok(sw.includes('"'+cameraScript+'"'));
 for(const selector of ['data-eye-color','data-skin-preset','data-selfie-filter','data-face-look']){
  assert.ok(camera.includes(selector),selector);
 }
});
