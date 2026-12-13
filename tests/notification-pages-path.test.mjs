import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const start=source.indexOf('function klkNotificationTarget('),end=source.indexOf('self.addEventListener("notificationclick"',start);
assert.ok(start>=0&&end>start);
const target=new Function(source.slice(start,end)+';return klkNotificationTarget')();
const scope='https://cedanoconan-coder.github.io/klk-android/';
test('notification links remain inside project scope',()=>{
 assert.equal(target('./?from=notification',scope),scope+'?from=notification');
 assert.equal(target('./?incomingCall=abc',scope),scope+'?incomingCall=abc');
 assert.equal(target('/?from=notification',scope),scope+'?from=notification');
 assert.equal(target(undefined,scope),scope);
 assert.equal(target('https://example.org/',scope),scope);
 assert.equal(target('../other/',scope),scope);
 assert.equal(target('./?from=notification','https://example.org/'),'https://example.org/?from=notification');
});
