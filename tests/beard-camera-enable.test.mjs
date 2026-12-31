import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const camera=readFileSync(new URL('status-camera-effects.js',root),'utf8');
const catalogSource=readFileSync(new URL('leon-ai-effects/beard-styles.js',root),'utf8');
test('public camera cannot populate experimental beard presets even if the catalog is present',()=>{
 const sandbox={window:{}};vm.runInNewContext(catalogSource,sandbox);
 assert.equal(sandbox.window.KLKBeardStyles.all.length,12);
 assert.equal(sandbox.window.KLKBeardStyles.availableForCamera,false);
 new vm.Script(camera);
 const setup=camera.slice(camera.indexOf('const beardPresets='),camera.indexOf('let selectedEffect=0;'));
 assert.ok(setup.includes('beardPresets.forEach'));
 assert.match(setup,/const beardPresets=\[\]/);
 const selected=[];const fake={KLKBeardStyles:sandbox.window.KLKBeardStyles,choices:selected,document:{createElement:()=>({appendChild(){}})},panel:{appendChild(){}}};
 vm.runInNewContext(setup,fake);
 assert.equal(selected.length,0);
});
