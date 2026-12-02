import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {indexedDB} from 'fake-indexeddb';
const listeners={},shown=[],opened=[];
const self={location:{origin:'https://checklist.example.invalid'},addEventListener:(name,fn)=>listeners[name]=fn,
 registration:{showNotification:async(title,options)=>shown.push({title,...options})},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
const source=fs.readFileSync('public/sw.js','utf8');
const boot=()=>vm.runInNewContext(source,{self,indexedDB,URL});
boot();
async function push(id,day){let job;listeners.push({data:{json:()=>({kind:'daily-checklist',id,day})},waitUntil:p=>job=p});await job;}
await Promise.all([push('driver:2026-10-03','2026-10-03'),push('driver:2026-10-03','2026-10-03')]);
assert.equal(shown.length,1);assert.equal(shown[0].body,'Lembre-se de fazer seu checklist de hoje.');
boot();await push('driver:2026-10-03','2026-10-03');assert.equal(shown.length,1);
await push('driver:2026-10-04','2026-10-04');assert.equal(shown.length,2);
let job;listeners.notificationclick({notification:{close(){}},waitUntil:p=>job=p});await job;
assert.equal(opened[0],'https://checklist.example.invalid/?mobile=1');
console.log('PASS: notification works without an open page; duplicate pushes, concurrent events and worker restart do not repeat the daily alert; click opens driver app.');
