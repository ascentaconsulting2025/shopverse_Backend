const {test}=require('node:test');
const assert=require('node:assert/strict');
const config=require.resolve('../dist/config/supabaseClient.js');
let row=null,error=null,asked;
const q={select:()=>q,eq:(k,v)=>(asked.push([k,v]),q),maybeSingle:async()=>({data:row,error})};
require.cache[config]={id:config,filename:config,loaded:true,exports:{supabaseAdmin:{from:t=>{asked=[t];return q}}}};
const {default:router,previewPage,previewImage}=require('../dist/modules/share/share.routes.js');
const id='73a27254-9040-4734-92d1-2a82f08f0db1';
const item={id,name:'Football "Studs" <b>',price:1499,image:'https://res.cloudinary.com/demo/image/upload/v1/shop/a.png',seller:{name:'TEN & SPORT'}};
const call=params=>new Promise((resolve,reject)=>{const headers={};router.stack[0].route.stack[0].handle({params},{setHeader(k,v){headers[k]=v},type(){return this},send:html=>resolve({html,headers})},reject)});
test('the preview shows the product photo, name, price and shop',async()=>{
 row=item;error=null;const {html,headers}=await call({kind:'product',id});
 assert.deepEqual(asked,['explore_products',['id',id]]);
 assert.match(html,/og:image" content="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/c_pad,b_white,w_1200,h_630,f_jpg,q_auto\/v1\/shop\/a\.png"/);
 assert.match(html,/₹1,499 · From TEN &#38; SPORT/);assert.match(html,new RegExp(`product=${id}`));assert.match(headers['Cache-Control'],/public/);
 assert.ok(!html.includes('<b>'),'names are escaped');assert.ok(!html.includes('"Studs"'));
});
test('no price is claimed when there is none, and services use their own link',()=>{
 const html=previewPage('service',{...item,price:null});assert.ok(!html.includes('₹'));assert.match(html,/kind=service/);
});
test('a missing product or a failed lookup gives a plain preview',async()=>{
 row=null;let r=await call({kind:'product',id});assert.match(r.html,/og:title" content="1Identity"/);assert.equal(r.headers['Cache-Control'],'no-store');
 row=item;error={message:'x'};r=await call({kind:'product',id});assert.match(r.html,/og:title" content="1Identity"/);error=null;
});
test('bad addresses are refused and unsafe images ignored',async()=>{
 await assert.rejects(call({kind:'business',id}));await assert.rejects(call({kind:'product',id:'1'}));assert.equal(previewImage('javascript:alert(1)'),'');
});
