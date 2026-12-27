const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const build=path.resolve(__dirname,'../dist');
const config=path.join(build,'config/supabaseClient.js');
let rows=[],failWith=null,rpcCalls=[];
// Small stand-in for the parts of the database client these routes use.
const from=()=>{let action='select',payload,filters=[];
 const run=()=>{if(failWith)return{data:null,error:failWith};let found=rows.filter(r=>filters.every(([k,v])=>r[k]===v));
  if(action==='insert'){const row={id:'aa000000-0000-4000-8000-00000000000'+(rows.length+1),...payload};rows.push(row);found=[row];}
  if(action==='update')found.forEach(r=>Object.assign(r,payload));
  if(action==='delete')rows=rows.filter(r=>!found.includes(r));
  return{data:[...found].sort((a,b)=>a.position-b.position),error:null};};
 const q={select:()=>q,order:()=>q,eq:(k,v)=>(filters.push([k,v]),q),insert:p=>(action='insert',payload=p,q),update:p=>(action='update',payload=p,q),delete:()=>(action='delete',q),
  single:async()=>{const r=run();return{data:r.data?.[0]??null,error:r.error}},maybeSingle:async()=>q.single(),then:(ok,no)=>Promise.resolve(run()).then(ok,no)};return q;};
require.cache[config]={id:config,filename:config,loaded:true,exports:{supabaseAdmin:{from,rpc:async(name,args)=>{rpcCalls.push({name,args});return{data:null,error:failWith}}}}};
const router=require(path.join(build,'modules/home-posters/home-posters.routes.js')).default;
const layer=(method,url)=>router.stack.find(l=>l.route?.path===url&&l.route.methods[method]).route.stack.at(-1).handle;
const call=(method,url,{body,params={}}={})=>new Promise((resolve,reject)=>{let code=200;layer(method,url)({body,params,user:{id:'admin'}},{status(c){code=c;return this},setHeader(){},json:r=>resolve({code,data:r.data})},reject);});
const poster={imageUrl:'https://res.cloudinary.com/demo/image/upload/v1/p.jpg',title:'Sale',subtitle:'',altText:'',linkUrl:'/vijaya-vitran',isAd:true,isActive:true,startsAt:null,endsAt:null};
beforeEach(()=>{rows=[];failWith=null;rpcCalls=[];});

test('every route except the public list needs a super admin',()=>{
 const guards=router.stack.filter(l=>!l.route).map(l=>l.handle);
 assert.equal(guards.length,2);assert.equal(router.stack.indexOf(router.stack.find(l=>!l.route)),1);
 let error;guards[1]({isAdmin:false},{},e=>{error=e});assert.equal(error.status,403);
 guards[1]({isAdmin:true},{},e=>{error=e});assert.equal(error,undefined);
});
test('shoppers only receive live posters and no admin fields',async()=>{
 const day=86400000,at=d=>new Date(Date.now()+d*day).toISOString(),row=(id,extra)=>({id,position:1,image_url:'x',title:id,subtitle:'',alt_text:'',link_url:'',is_ad:false,is_active:true,starts_at:null,ends_at:null,updated_by:'secret',...extra});
 rows=[row('always'),row('off',{is_active:false}),row('future',{starts_at:at(1)}),row('ended',{ends_at:at(-1)}),row('running',{starts_at:at(-1),ends_at:at(1)})];
 const {data}=await call('get','/');assert.deepEqual(data.map(p=>p.id),['always','running']);
 assert.deepEqual(Object.keys(data[0]).sort(),['altText','id','imageUrl','isAd','linkUrl','subtitle','title']);
});
test('fills the first free place and stops at eight',async()=>{
 rows=[1,2,4].map(position=>({id:String(position),position}));
 const saved=await call('post','/',{body:poster});assert.equal(saved.code,201);assert.equal(saved.data.position,3);
 rows=Array.from({length:8},(_,i)=>({id:String(i),position:i+1}));
 await assert.rejects(call('post','/',{body:poster}),e=>e.status===409);assert.equal(rows.length,8);
});
test('rejects unsafe links, foreign images, extra fields and reversed dates',async()=>{
 const bad=[{linkUrl:'//evil.test'},{linkUrl:'/\\evil.test'},{linkUrl:'javascript:alert(1)'},{linkUrl:'http://a.test'},{imageUrl:'https://evil.test/a.jpg'},{position:1},{startsAt:'2026-02-02T00:00:00Z',endsAt:'2026-02-01T00:00:00Z'},{title:'x'.repeat(61)}];
 for(const change of bad)await assert.rejects(call('post','/',{body:{...poster,...change}}),e=>e.status===400,JSON.stringify(change));
 assert.equal(rows.length,0);
});
test('edits, deletes and reports posters that are gone',async()=>{
 const {data}=await call('post','/',{body:poster});
 assert.equal((await call('put','/:id',{params:{id:data.id},body:{...poster,title:'New'}})).data.title,'New');
 assert.equal((await call('delete','/:id',{params:{id:data.id}})).data.deleted,true);
 await assert.rejects(call('delete','/:id',{params:{id:data.id}}),e=>e.status===404);
});
test('saves the order through one database call',async()=>{
 const ids=['aa000000-0000-4000-8000-000000000002','aa000000-0000-4000-8000-000000000001'];
 await call('put','/order',{body:{ids}});assert.deepEqual(rpcCalls,[{name:'reorder_home_posters',args:{p_ids:ids}}]);
 failWith={code:'P0001'};await assert.rejects(call('put','/order',{body:{ids}}),e=>e.status===409);
});
test('the home page still works before the database step has run',async()=>{
 failWith={code:'PGRST205'};assert.deepEqual((await call('get','/')).data,[]);
 await assert.rejects(call('get','/manage'),e=>e.status===409&&/038/.test(e.message));
});
