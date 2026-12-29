const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
let business,writes;
const stub=(path,exports)=>{const id=require.resolve(path);require.cache[id]={id,filename:id,loaded:true,exports};};
const from=table=>{let mode,value;const answer=one=>{
  if(mode&&table==='businesses'){writes.push(value);business={...business,...value,id:'b'};}
  const rows=table==='businesses'?(business?[business]:[]):table==='business_categories'?[{id:'c0000000-0000-4000-8000-000000000001',name:'Retail',status:'enabled',is_published:true,catalog_kind:'business'}]:[];
  return {data:structuredClone(one?rows[0]??null:rows),error:null};};
 const q={};for(const n of ['select','eq','is','order','range','in','or','not','delete'])q[n]=()=>q;
 q.insert=v=>{mode='insert';value=v;return q};q.update=v=>{mode='update';value=v;return q};
 q.single=q.maybeSingle=async()=>answer(true);q.then=(a,b)=>Promise.resolve(answer(false)).then(a,b);return q;};
stub('../dist/config/env.js',{env:{SUPABASE_SERVICE_ROLE_KEY:'test'}});
stub('../dist/config/supabaseClient.js',{supabaseAdmin:{from,rpc:async()=>({data:null,error:null})}});
const {createBusiness,updateBusiness}=require('../dist/modules/business/business.controller.js');
const {applyApproval}=require('../dist/modules/packages/packages.service.js');
const call=(handler,body,isAdmin)=>new Promise((resolve,reject)=>handler({params:{id:'b'},body,user:{id:'owner'},isAdmin},{status(){return this},json:r=>resolve(r.data)},reject));
const shop={businessName:{en:'Shop',mr:''},slug:'shop',categoryId:'c0000000-0000-4000-8000-000000000001',status:'active'};
const last=()=>writes.at(-1);
beforeEach(()=>{business=null;writes=[];});

test('a new shop from a seller waits, whatever status is sent',async()=>{
 for(const status of ['active','draft',undefined]){business=null;await call(createBusiness,{...shop,status,awaitingApproval:false},false);
  assert.equal(last().status,'pending');assert.equal(last().is_published,false);assert.equal(last().details.awaitingApproval,true);}
});
test('a new shop from an administrator is live at once',async()=>{
 await call(createBusiness,{...shop},true);assert.equal(last().status,'active');assert.equal(last().is_published,true);assert.equal(last().details.awaitingApproval,undefined);
});
test('a seller can edit a waiting shop but cannot publish it',async()=>{
 await call(createBusiness,{...shop},false);business.owner_id='owner';
 await call(updateBusiness,{phone:'+919876543210',status:'active',awaitingApproval:false},false);
 assert.equal(last().status,'pending');assert.equal(last().is_published,false);assert.equal(last().details.awaitingApproval,true);assert.equal(last().phone,'+919876543210');
 await call(updateBusiness,{status:'draft'},false);assert.equal(last().status,'pending');
});
test('approval makes it live and later edits need no review',async()=>{
 await call(createBusiness,{...shop},false);business.owner_id='owner';
 await call(updateBusiness,{status:'active'},true);assert.equal(last().is_published,true);assert.equal(last().details.awaitingApproval,false);
 await call(updateBusiness,{status:'draft'},false);await call(updateBusiness,{status:'active'},false);assert.equal(last().is_published,true);
});
test('a page left open during approval does not take the shop offline',async()=>{
 await call(createBusiness,{...shop},false);business.owner_id='owner';await call(updateBusiness,{status:'active'},true);
 await call(updateBusiness,{phone:'+919876543210',status:'pending',awaitingApproval:true},false);
 assert.equal(last().status,'active');assert.equal(last().is_published,true);assert.equal(last().details.awaitingApproval,false);
});
test('a shop that was turned down cannot be switched on by the seller',async()=>{
 await call(createBusiness,{...shop},false);business.owner_id='owner';
 await call(updateBusiness,{status:'suspended'},true);await call(updateBusiness,{status:'active'},false);
 assert.equal(last().status,'suspended');assert.equal(last().is_published,false);
});
test('shops that existed before this rule are untouched',()=>{
 for(const status of ['active','pending','draft'])assert.deepEqual(applyApproval({status:'active'},{status,details:{}},false),{status:'active'});
});
