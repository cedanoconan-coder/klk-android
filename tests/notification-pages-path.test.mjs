import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const scope='https://cedanoconan-coder.github.io/klk-android/';
const listeners={};
const opened=[];
const self={registration:{scope},addEventListener:(name,fn)=>{listeners[name]=fn},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
const end=source.indexOf('importScripts(');
assert.ok(end>0);
const context=vm.createContext({URL,self});
vm.runInContext(source.slice(0,end),context);
const target=(value,base=scope)=>context.klkNotificationTarget(value,base);
test('notification destinations remain inside KLK scope',()=>{
  for(const [value,expected] of [
    ['./?from=notification',scope+'?from=notification'],
    ['./?incomingCall=abc',scope+'?incomingCall=abc'],
    ['/?from=notification',scope+'?from=notification'],
    ['/index.html?incomingCall=abc#call',scope+'?incomingCall=abc#call'],
    [undefined,scope],['https://example.org/',scope],['../other/',scope],
    ['/klk-android-other/',scope],['javascript:alert(1)',scope],
    ['https://[invalid',scope]
  ]) assert.equal(target(value),expected);
  assert.equal(target('./?from=notification','https://example.org/'),'https://example.org/?from=notification');
});
test('notification click opens the project URL and decline does not open a window',async()=>{
  const click=async(action,url)=>{
    let pending;
    listeners.notificationclick({action,notification:{close(){},data:{url}},waitUntil(p){pending=p}});
    await pending;
  };
  await click('answer','./?incomingCall=abc');
  await click('decline','./?incomingCall=abc');
  assert.deepEqual(opened,[scope+'?incomingCall=abc']);
});
