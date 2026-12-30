const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {remembered,forgetPublicLists,forgetAfterChanges}=require('../dist/utils/publicMemory.js');
let time=0,reads=0;const now=()=>time;const tick=()=>new Promise(r=>setImmediate(r));
const read=async()=>++reads;const ask=(key='k',fn=read)=>remembered(key,fn,now);
beforeEach(()=>{forgetPublicLists();time=0;reads=0});
test('visitors who arrive together share one read, and later ones wait for none',async()=>{
 assert.deepEqual(await Promise.all([ask(),ask(),ask()]),[1,1,1]);time=29_000;assert.equal(await ask(),1);assert.equal(reads,1);
});
test('an older list is sent at once and replaced in the background',async()=>{
 await ask();time=5*60_000;assert.equal(await ask(),1);await tick();assert.equal(reads,2);assert.equal(await ask(),2);
});
test('a list older than half an hour is read again first',async()=>{await ask();time=31*60_000;assert.equal(await ask(),2)});
test('errors are not kept, and a failed refresh keeps the older list',async()=>{
 const fail=async()=>{throw Error('down')};await assert.rejects(ask('k',fail));assert.equal(await ask(),1);
 time=60_000;assert.equal(await ask('k',fail),1);await tick();assert.equal(await ask(),1);await tick();assert.equal(await ask(),2);
});
test('a list being read while something changes is not kept',async()=>{
 let done;const slow=ask('k',()=>new Promise(r=>{done=r}));forgetPublicLists();done('old');assert.equal(await slow,'old');assert.equal(await ask(),1);
});
const request=async(method,path)=>{const res=new EventEmitter();let went=false;forgetAfterChanges({method,path},res,()=>{went=true});assert.ok(went);res.emit('finish');};
test('changes clear the lists at once, browsing does not',async()=>{
 for(const [m,p] of [['PATCH','/businesses/1'],['POST','/businesses/1/products'],['DELETE','/businesses/products/1'],['POST','/categories'],['PATCH','/auth/admin/users/1']]){await ask();const n=reads;await request(m,p);await ask();assert.equal(reads,n+1,m+p)}
 for(const [m,p] of [['GET','/businesses/marketplace'],['POST','/businesses/ten-sport/views'],['POST','/cart'],['PATCH','/cart/1'],['POST','/auth/refresh'],['POST','/auth/login']]){await ask();const n=reads;await request(m,p);await ask();assert.equal(reads,n,m+p)}
});
