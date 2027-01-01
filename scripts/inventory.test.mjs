import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,existsSync} from "node:fs";
import vm from "node:vm";
import worker from "../dist/server/index.js";

const dir=existsSync("web/data.js")?"web/":"";
const ctx=vm.createContext({localStorage:{getItem(){return null;}}});
for(const file of ["data.js","pda-core.js","shipping.js","inventory.js"]){
 vm.runInContext(readFileSync(dir+file,"utf8"),ctx,{filename:file});
}
const {Inventory,records,products,demoCuCodes,PDA,pmsIssues,shipFind,shippingState,shipPreview}=
 vm.runInContext("({Inventory,records,products,demoCuCodes,PDA,pmsIssues,shipFind,shippingState,shipPreview})",ctx);
const row=records.find(r=>r.id==="OB-00022");
test("OUT은 가용화 대기로 집계하고 예정·출고 완료는 센터 잔량에서 제외한다",()=>{
 assert.equal(Inventory.lookup(row.barcode.slice(1)),null);
 for(const p of products){
  const x=Inventory.lookup(p.barcode);
  assert.ok(x.rows.every(r=>r.barcode===p.barcode&&r.status!=="PLANNED"));
  assert.equal(x.stock,p.onShelf+x.out.reduce((n,r)=>n+r.qty,0)+x.rows.reduce((n,r)=>n+(r.status==="SHIPPED"?0:r.qty),0));
  assert.ok(x.onTote.every(r=>["IN_PROGRESS","HOLD"].includes(r.status)));
 }
 const x=Inventory.lookup(row.barcode);
 assert.equal(x.out.length,3);assert.equal(x.stock,121);
 Inventory.start(row.barcode,row.id);
 const page=Inventory.view();
 for(const term of [row.name,row.sku,row.inventoryId,row.pickLocation,row.physicalTote,"RORT-422","K666184","Z864486","포장 미완료","PMS 작성"])assert.ok(page.includes(term),term);
});
test("포장·검증 담당자는 같고 중단 17건은 검증 담당자와 미완료 상태를 구분한다",()=>{
 assert.equal(new Set(demoCuCodes).size,16);
 for(const r of records){
  const f=Inventory.flow(r);
  if(f.pick)assert.match(f.pick.cuCode,/^[A-Z]\d{6}$/);
  if(f.pack)assert.ok(f.verify.length&&f.verify.every(e=>e.worker===f.pack.worker&&e.cuCode===f.pack.cuCode&&e.time<=f.pack.time));
  if(r.status==="HOLD"){assert.equal(f.pack,undefined);assert.match(f.packer.cuCode,/^[A-Z]\d{6}$/);}
 }
 assert.equal(records.filter(r=>r.status==="HOLD").length,17);
 assert.equal(new Set(pmsIssues.map(i=>i.code)).size,10);
 assert.ok(pmsIssues.every(i=>/^[A-Z]{7}$/.test(i.code)));
});
test("배송 90건의 일반·간선 6자리와 기계 전용 13자리로 정확히 한 건만 조회한다",()=>{
 const find=tracking=>shipFind({...shippingState,tracking});
 for(const o of PDA.orders){
  if(o.packZone.startsWith("AUTOBAG")){
   assert.equal(o.shipmentNo,null);assert.match(o.tracking,/^10\d{11}$/);
  }else assert.match(o.shipmentNo,o.shipmentType==="일반"?/^6\d{5}$/:/^7\d{5}$/);
  assert.ok(o.items.every(r=>r.shipmentNo===o.shipmentNo&&r.tracking===o.tracking));
  for(const q of [o.shipmentNo||o.tracking,o.tracking,o.legacyTracking]){
   const matches=find(q);assert.equal(matches.length,1);assert.equal(matches[0].id,o.id);
  }
  assert.ok(shipPreview(o).includes(o.tracking));
  if(o.holds.length)assert.match(shipPreview(o),/배송 금지/);
 }
 assert.equal(find("77316").length,0);
});
const admin="admin@example.test",pc="pc@example.test",pda="pda@example.test";
const origin="https://wms.example.test";
function fixture(t){
 const db=new DatabaseSync(":memory:");
 t.after(()=>db.close());
 for(const {tag} of JSON.parse(readFileSync("drizzle/meta/_journal.json","utf8")).entries){
  db.exec(readFileSync("drizzle/"+tag+".sql","utf8"));
  if(tag.startsWith("0000"))db.exec("INSERT INTO staff_access(email,display_name,active) VALUES ('pc@example.test','PC',1)");
 }
 const DB={prepare(sql){
  const stmt=db.prepare(sql);
  const bind=(...args)=>({bind,first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)});
  return bind();
 },batch(statements){
  db.exec("BEGIN");
  try{const res=statements.map(s=>s.run());db.exec("COMMIT");return res;}
  catch(err){db.exec("ROLLBACK");throw err;}
 }};
 const call=(user,path,body,from=origin)=>worker.fetch(new Request(origin+path,{
  method:body?"POST":"GET",headers:{Origin:from,"Content-Type":"application/json",
   ...(user?{"oai-authenticated-user-id":"id-"+user,"oai-authenticated-user-email":user}:{})},
  body:body?JSON.stringify(body):undefined}),{DB,WMS_ADMIN_EMAIL:admin});
 const manage=(email,action="register")=>call(admin,"/api/admin/staff",{email,name:"Demo",action});
 return {db,call,manage};
}
test("기존 직원 재등록과 신규 발급, 중복 방지 및 승인 변경",async t=>{
 const {db,call,manage}=fixture(t);
 const c=(await (await manage(pc)).json()).cuCode,d=(await (await manage(pda)).json()).cuCode;
 assert.match(c,/^[A-Z]\d{6}$/);assert.match(d,/^[A-Z]\d{6}$/);assert.notEqual(c,d);
 assert.ok(!demoCuCodes.includes(c));
 assert.throws(()=>db.prepare("UPDATE staff_access SET cu_code=? WHERE email=?").run(d,pc),/UNIQUE/);
 await manage(pc,"disable");await manage(pc,"enable");
 assert.equal((await (await manage(pc)).json()).cuCode,c);
 assert.equal((await (await call(pc,"/api/session")).json()).cuCode,c);
 assert.equal((await call(pda,"/api/admin/staff",{action:"register",email:pc,name:"PC"})).status,403);
});
const path="/api/pms?barcode="+row.barcode;
const entry=()=>({requestId:crypto.randomUUID(),date:row.date,outboundId:row.id,barcode:row.barcode,tote:row.tote,stage:"PICK",code:"MISSING",note:"One missing",pick_cu:"X000000"});
test("PC와 PDA가 PMS를 공유하고 서버가 담당자를 확정하며 중복 요청을 한 번만 저장한다",async t=>{
 const {call,manage}=fixture(t);
 const author=(await (await manage(pc)).json()).cuCode;await manage(pda);
 const body=entry();
 assert.equal((await call(pc,"/api/pms",body)).status,201);
 assert.equal((await call(pc,"/api/pms",body)).status,200);
 assert.equal((await call(pc,"/api/pms",{...body,code:"DAMAGED"})).status,409);
 const list=async user=>(await (await call(user,path)).json()).records;
 const rows=await list(pda);
 assert.equal(rows.length,1);
 assert.equal(rows[0].author_cu,author);assert.equal(rows[0].pick_cu,"K666184");assert.equal(rows[0].pack_cu,"Z864486");
 assert.equal(rows[0].waybill,row.tracking);assert.equal(rows[0].shipment_no,null);assert.equal(rows[0].issue,"미집");
 assert.ok(!JSON.stringify(rows).includes(pc));
 assert.equal((await call(pda,"/api/pms",{...entry(),stage:"PACK",code:"DAMAGED",note:""})).status,201);
 assert.equal((await list(pc))[0].issue,"파손");
 assert.equal((await (await call(pc,"/api/pms?barcode=8800000001001")).json()).records.length,0);
 await manage(pda,"disable");
 assert.equal((await call(pda,path)).status,403);
 assert.equal((await call(pda,"/api/pms",entry())).status,403);
});
test("미승인·외부 요청 및 이력과 맞지 않는 PMS를 거부한다",async t=>{
 const {call}=fixture(t);
 assert.equal((await call(null,path)).status,401);assert.equal((await call(pda,path)).status,403);
 assert.equal((await call(pc,"/api/pms",entry(),"https://other.example.test")).status,403);
 for(const bad of [{code:"DAMAGES"},{stage:"ANY"},{note:"영문 아님"},{note:"a".repeat(161)}])
  assert.equal((await call(pc,"/api/pms",{...entry(),...bad})).status,400);
 for(const bad of [{date:"1999-01-01"},{tote:"other"},{barcode:"8800000001002"},{outboundId:"OB-00001"}])
  assert.equal((await call(pc,"/api/pms",{...entry(),...bad})).status,409);
 assert.equal((await (await call(pc,path)).json()).records.length,0);
});

test("바코드 검색 결과는 5개 열 한 줄로 표시하고 SKU 선택 시에만 재고이력을 연다",()=>{
 Inventory.start(row.barcode);
 const page=Inventory.view();
 const titles=Array.from(page.matchAll(/<th scope="col">([^<]+)<\/th>/g),m=>m[1]);
 assert.deepEqual(titles,["인벤토리 ID","SKU ID","상품바코드","상품명","센터 내 재고 현황"]);
 assert.match(page,/data-iv-sku="SKU-1005" aria-expanded="false"/);
 assert.doesNotMatch(page,/class="iv-table"|class="iv-reports"/);
 Inventory.model.open=true;
 const expanded=Inventory.view();
 assert.match(expanded,/data-iv-sku="SKU-1005" aria-expanded="true"/);
 assert.match(expanded,/aria-sort="descending"/);
 assert.equal((expanded.match(/<tr class="iv-row/g)||[]).length,172);
 assert.doesNotMatch(expanded,/data-iv-page|data-label=/);
 Inventory.start("8800000001001");
 assert.equal(Inventory.model.open,false);
 assert.doesNotMatch(Inventory.view(),/SKU-1005|class="iv-table"/);
});
test("전 토트의 실제 이동 시각을 내림차순 정렬하고 재검증·취소를 독립 행으로 보존한다",()=>{
 for(const p of products){
  const x=Inventory.lookup(p.barcode),events=Inventory.movements(x);
  const expected=x.rows.reduce((n,r)=>n+r.events.filter(e=>e.time).length+Number(!!r.labelPrint.time),0)+2*x.out.length;
  assert.equal(events.length,expected);
  assert.ok(events.every((e,i)=>e.r.barcode===p.barcode&&e.time&&(!i||events[i-1].time>=e.time)));
  assert.equal(events.filter(e=>e.stage==="OUT").length,x.out.length);
  assert.equal(events.filter(e=>e.failed).length,x.rows.filter(r=>r.error).length);
 }
 const events=Inventory.movements(Inventory.lookup(row.barcode));
 assert.deepEqual(Array.from(events.filter(e=>e.id==="OB-00207"),e=>[e.time.slice(11),e.label]),[
  ["14:57","출고 완료"],["14:54","운송장 출력"],["14:37","포장"],["14:23","재검증"],["14:20","검증"],["14:03","집품"]
 ]);
 assert.deepEqual(Array.from(events.filter(e=>e.id===row.id),e=>e.stage),["VERIFY","PICK"]);
});
