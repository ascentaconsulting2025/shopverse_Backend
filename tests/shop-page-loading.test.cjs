const {test}=require('node:test');
const assert=require('node:assert/strict');
let calls=[],published=true,round=0;
const tables={
 businesses:[{id:'b',slug:'shop',business_name:'Shop',is_published:true,global_category_id:'retail',details:{}}],
 business_categories:[{id:'retail',name:'Retail',status:'enabled',is_published:true,catalog_kind:'business'},{id:'shoes',name:'Shoes',status:'enabled',is_published:true,catalog_kind:'product'},{id:'off',name:'Off',status:'disabled',is_published:true,catalog_kind:'product'}],
 products:[{id:'p1',name:'Boot',name_en:'Boot',folder_category_id:'shoes'},{id:'p2',name:'Draft',is_published:false},{id:'p3',name:'Old',folder_category_id:'off'}],
 services:[{id:'s1',name:'Repair',name_en:'Repair'}],events:[],offers:[],gallery_photos:[{id:'g',image_url:'x',global_category_id:'shoes'}],business_people:[],business_section_visibility:[{products:true}],
};
const stub=(path,exports)=>{const id=require.resolve(path);require.cache[id]={id,filename:id,loaded:true,exports};};
stub('../dist/config/env.js',{env:{}});
// Replies arrive later, so requests sent together are counted as one round.
stub('../dist/config/supabaseClient.js',{supabaseAdmin:{from(table){
 let one=false;const q={};for(const name of ['select','eq','or','is','in','order','range'])q[name]=()=>q;
 q.single=q.maybeSingle=()=>{one=true;return q;};
 q.then=(resolve,reject)=>{const mine=round;calls.push({table,round:mine});return new Promise(done=>setTimeout(()=>{round=Math.max(round,mine+1);const rows=table==='businesses'&&!published?[]:tables[table];done({data:structuredClone(one?rows[0]??null:rows),error:null});},5)).then(resolve,reject);};
 return q;
}}});
const {getBusinessBySlug}=require('../dist/modules/business/business.controller.js');
const run=()=>new Promise((resolve,reject)=>getBusinessBySlug({params:{slug:'shop'}},{json:resolve},reject));
test('a shop page shows only visible items with their category names',async()=>{
 const {data}=await run();
 assert.deepEqual(data.products.map(p=>p.id),['p1']);
 assert.equal(data.products[0].category.en,'Shoes');
 assert.equal(data.services.length,1);
 assert.equal(data.category.en,'Retail');
 assert.ok(data.categories.some(c=>c.id==='shoes')&&!data.categories.some(c=>c.id==='off'));
});
test('it takes two rounds of database requests and one category list',async()=>{
 calls=[];round=0;await run();
 assert.equal(calls.filter(c=>c.table==='business_categories').length,1);
 assert.equal(new Set(calls.map(c=>c.round)).size,2);
});
test('an unpublished shop is still not found',async()=>{
 published=false;try{await assert.rejects(run(),e=>e.status===404);}finally{published=true;}
});
