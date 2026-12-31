import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {execFileSync} from "node:child_process";
import {existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {tmpdir} from "node:os";

const base = new URL(existsSync(new URL("../web/kpi.js",import.meta.url)) ? "../web/" : "../",import.meta.url);
function fixture() {
 const ctx=vm.createContext({});
 for(const file of ["data.js","pda-core.js","kpi.js","request-orders.js","live-sim.js"]){
  vm.runInContext(readFileSync(new URL(file,base),"utf8"),ctx,{filename:file});
 }
 return vm.runInContext("({records,PDA,WmsKpi,requestOrders,demoToday})",ctx);
}
test("상품, 배송 주문, PS의 분모가 다르며 재검증과 출고를 구분한다",()=>{
 const {records,WmsKpi:k}=fixture();
 const x=k.summarize(records);
 assert.deepEqual([x.item_rows,x.failed_rows,x.item_error_pct,x.barcode_rows],[261,34,13,4]);
 assert.deepEqual([x.orders,x.affected_orders,x.order_error_pct,x.shipped_orders,x.held_orders],[90,29,32.2,61,16]);
 assert.deepEqual([x.ps_open,x.ps_working,x.ps_done,x.ps_avg_min],[17,0,0,null]);
 assert.equal(x.recovered_rows,17);
 assert.equal(records.filter(r=>r.status==="SHIPPED" && k.flags(r).recovered).length,15);
 const dual=k.summarize(records.filter(r=>r.orderId==="ORDER-00015"));
 assert.deepEqual([dual.item_rows,dual.failed_rows,dual.orders,dual.affected_orders,dual.held_orders,dual.ps_open],[3,2,1,1,1,2]);
});
test("중복 실패, 미시도, 빈 날짜 및 0시간을 처리한다",()=>{
 const {WmsKpi:k}=fixture();
 const fail={stage:"VERIFY",status:"FAIL",reason:"바코드 미인식"};
 const row={orderId:"a",qty:1,status:"HOLD",events:[fail,fail]};
 let x=k.summarize([row]);
 assert.deepEqual([x.failed_rows,x.barcode_rows,x.retried_rows,x.retry_success_pct],[1,1,1,0]);
 assert.equal(k.summarize([{...row,events:[fail]}]).retry_success_pct,null);
 assert.equal(k.summarize([]).order_ship_pct,null);
 assert.equal(k.summarize([]).item_error_pct,null);
 assert.equal(k.uph(3,0),null);
 assert.equal(k.uph(3,2),1.5);
});
test("TODAY 모의 그룹과 당일 배송 주문 목록은 분리된다",()=>{
 const {requestOrders,records,demoToday,WmsKpi:k}=fixture();
 const snap=requestOrders(demoToday,false);
 assert.equal(snap.length,k.summarize(records.filter(r=>r.date===demoToday)).orders);
 assert.ok(snap.every(o=>o.id.startsWith("ORDER-")));
 assert.ok(requestOrders(demoToday).every(o=>o.id.startsWith("SIM-ORDER-")));
});
test("PS 완료와 처리 중을 분리하고 메모 없는 분석 데이터를 내보낸다",()=>{
 const {records,WmsKpi:k}=fixture();
 const ps=samplePs();
 const rows=k.snapshot(records,ps);
 const x=k.summarize(rows);
 assert.deepEqual([x.ps_open,x.ps_working,x.ps_done,x.ps_units,x.ps_timed,x.ps_avg_min],[15,1,1,3,1,5]);
 assert.equal(x.held_orders,16);
 assert.equal(JSON.stringify(rows).includes("private-note"),false);
 assert.equal(records.find(r=>r.id==="OB-00022").psStatus,undefined);
});
function samplePs(){
 return {"OB-00022":{status:"DONE",history:[{action:"start",time:"2026-12-25T10:00:00Z"},
   {action:"note",note:"private-note"},{action:"complete",time:"2026-12-25T10:05:00Z"}]},
   "OB-00044":{status:"WORKING",history:[]}};
}
test("JavaScript와 SQLite/Python이 9일 및 전체 기간의 지표를 동일하게 계산한다",()=>{
 const {records,WmsKpi:k}=fixture();
 const rows=k.snapshot(records,samplePs());
 const folder=mkdtempSync(join(tmpdir(),"wms-kpi-"));
 try {
  const path=join(folder,"wms-demo.json");
  writeFileSync(path,JSON.stringify(rows));
  const output=execFileSync(process.env.PYTHON || (process.platform==="win32"?"python":"python3"),
    [fileURLToPath(new URL("analyze.py",base)),path,"--hours","2","--json"],{encoding:"utf8"});
  const groups=JSON.parse(output);
  assert.equal(groups.length,10);
  for (const result of groups) {
   const period=result.period;
   const expected=k.summarize(period==="all"?rows:rows.filter(r=>r.date===period));
   const ps_hours=period==="all"?2:null;
   assert.deepEqual(result,{period,...expected,ps_hours,ps_uph:k.uph(expected.ps_units,ps_hours)});
  }
 } finally { rmSync(folder,{recursive:true,force:true}); }
});
