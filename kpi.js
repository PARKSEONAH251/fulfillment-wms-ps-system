"use strict";
// Snapshot metrics use work dates. Live simulation attempts and PDA notes stay separate.
const WmsKpi = (() => {
 const round1 = value => Math.round(value * 10) / 10;
 const rate = (n, d) => d ? round1(100 * n / d) : null;
 const hoursByPeriod = new Map();
 function psFields(row, ps) {
  if (row.status !== "HOLD") return {};
  const status = PDA.getStatus(ps,row.id);
  let durationMs = null;
  if (status === "DONE") {
   const events = ps[row.id]?.history || [];
   const start = Date.parse(events.find(e=>e.action==="start")?.time);
   const end = Date.parse(events.find(e=>e.action==="complete")?.time);
   if (Number.isFinite(end-start) && end >= start) durationMs = end-start;
  }
  return {psStatus:status, psDurationMs:durationMs};
 }
 function snapshot(rows, ps) {
  return rows.map(r=>({...r,...psFields(r,ps)}));
 }
 function flags(r) {
  const checks = r.events.filter(e=>e.stage==="VERIFY" && ["FAIL","PASS"].includes(e.status));
  const first = checks.findIndex(e=>e.status==="FAIL");
  const retries = first<0 ? [] : checks.slice(first+1);
  return {failed:first>=0, barcode:checks.some(e=>e.status==="FAIL" && e.reason==="바코드 미인식"),
   retried:retries.length>0, recovered:retries.some(e=>e.status==="PASS")};
 }
 function summarize(rows) {
  const orders = new Map();
  let failed=0, barcode=0, retried=0, recovered=0, shipped=0, units=0, minutes=0;
  let open=0, working=0, done=0, doneUnits=0, timed=0, ms=0;
  for (const row of rows) {
   const f = flags(row);
   failed+=Number(f.failed); barcode+=Number(f.barcode);
   retried+=Number(f.retried); recovered+=Number(f.recovered);
   const order=orders.get(row.orderId) || {failed:false,shipped:true,held:false};
   order.failed ||= f.failed;
   order.shipped &&= row.status==="SHIPPED";
   order.held ||= ["HOLD","ORDER_HOLD"].includes(row.status);
   orders.set(row.orderId,order);
   if (row.status==="SHIPPED") {shipped++; units+=row.qty; minutes+=row.minutes;}
   if (row.status!=="HOLD") continue;
   if (row.psStatus==="DONE") {
    done++; doneUnits+=row.qty;
    if (Number.isFinite(row.psDurationMs) && row.psDurationMs>=0) {timed++; ms+=row.psDurationMs;}
   } else if (row.psStatus==="WORKING") working++;
   else open++;
  }
  const n=rows.length, m=orders.size;
  const count=key=>[...orders.values()].filter(o=>o[key]).length;
  const affected=count("failed"), sent=count("shipped"), held=count("held");
  return {
   item_rows:n, failed_rows:failed, item_error_pct:rate(failed,n),
   barcode_rows:barcode, barcode_pct:rate(barcode,n), retried_rows:retried,
   recovered_rows:recovered, retry_success_pct:rate(recovered,retried),
   shipped_rows:shipped, shipped_units:units, avg_ship_min:shipped?round1(minutes/shipped):null,
   orders:m, affected_orders:affected, order_error_pct:rate(affected,m),
   shipped_orders:sent, order_ship_pct:rate(sent,m), held_orders:held, order_hold_pct:rate(held,m),
   ps_open:open, ps_working:working, ps_done:done, ps_units:doneUnits,
   ps_timed:timed, ps_avg_min:timed?round1(ms/(60000*timed)):null
  };
 }
 const uph=(units,hours)=>hours>0 && Number.isFinite(units/hours)?round1(units/hours):null;
 const percent=v=>v==null?"—":v.toFixed(1)+"%";
 const decimal=v=>v==null?"—":v.toFixed(1);
 const metric=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
 function panel(k,period) {
  const hours=hoursByPeriod.get(period);
  return `<div class="snapshot-head"><div><h2>작업일별 KPI</h2>
   <p>예정 포함 · 상품은 출고 번호별, 배송은 주문 번호별로 한 번씩 집계합니다.</p></div>
   <button class="secondary" id="export-kpi">KPI CSV</button></div>
  <div class="snapshot-cards">
   <section class="panel kpi-items"><h3>상품 검증</h3>
    <div class="snapshot-stat"><strong>${percent(k.item_error_pct)}</strong>검증 오류율</div>
    <p>전체 ${k.item_rows}행 중 오류 ${k.failed_rows}행</p>
    <dl>${metric("바코드 미인식",k.barcode_rows+"행 · "+percent(k.barcode_pct))}
    ${metric("재검증 성공",k.recovered_rows+" / "+k.retried_rows+"행 · "+percent(k.retry_success_pct))}
    ${metric("출고 완료",k.shipped_rows+"행 · "+k.shipped_units+"개")}
    ${metric("평균 집품~출고",k.avg_ship_min==null?"—":decimal(k.avg_ship_min)+"분")}</dl>
    <button class="kpi-action" data-go="errors">검증 오류 분석</button>
   </section>
   <section class="panel kpi-orders"><h3>배송 주문</h3>
    <div class="snapshot-stat"><strong>${percent(k.order_error_pct)}</strong>오류 영향률</div>
    <p>전체 ${k.orders}건 중 오류 영향 ${k.affected_orders}건</p>
    <dl>${metric("출고 완료",k.shipped_orders+"건 · "+percent(k.order_ship_pct))}
    ${metric("출고 중단",k.held_orders+"건 · "+percent(k.order_hold_pct))}
    ${metric("진행 중·예정",(k.orders-k.shipped_orders-k.held_orders)+"건")}</dl>
    <button class="kpi-action" data-open-requests="snapshot" aria-haspopup="dialog">배송 주문 목록 보기</button>
   </section>
   <section class="panel kpi-ps"><h3>PS 업무</h3>
    <div class="snapshot-stat"><strong>${k.ps_open+k.ps_working}건</strong>미완료</div>
    <p>직접 중단 ${k.ps_open+k.ps_working+k.ps_done}건 · 이 브라우저 기준</p>
    <dl>${metric("미착수 / 처리 중",k.ps_open+"건 / "+k.ps_working+"건")}
    ${metric("모의 처리완료",k.ps_done+"건 · "+k.ps_units+"개")}
    ${metric("평균 해결 시간",k.ps_avg_min==null?"—":decimal(k.ps_avg_min)+"분")}
    ${metric("시간당 처리량 (UPH)",'<output id="ps-uph">'+decimal(uph(k.ps_units,hours))+'</output>')}</dl>
    <label class="ps-hours">투입 시간 (인시)<input type="number" min="0" step="any" inputmode="decimal" id="ps-hours" placeholder="선택 입력" value="${hours??""}"></label>
    <a class="kpi-action" href="pda.html">PDA 출고중단 관리</a>
   </section>
  </div>
  <details class="snapshot-help"><summary>집계 기준과 UPH 계산법</summary>
   <p>상품 오류율과 바코드 미인식률의 분모는 전체 상품 작업 행입니다. 재검증 성공률은 재시도한 행 중 실패 이후 통과한 행의 비율입니다. 재시도 전 오류는 분모에서 제외합니다.</p>
   <p>한 품목이라도 검증에 실패했다면 오류 영향 주문입니다. 전 품목이 출고돼야 완료이며, 중단·동반 대기가 있으면 중단입니다. 오류 이력은 완료 후에도 남습니다.</p>
   <p>PS는 직접 중단된 품목만 집계합니다. 평균은 시작과 완료 시각이 있는 ${k.ps_timed}건의 경과 시간입니다. UPH는 모의 처리완료 수량 ÷ 선택 기간의 총 투입 인시입니다. 예를 들어 2명이 3시간씩 작업하면 6을 입력하세요. 시간은 이 탭에서 기간별로 유지됩니다.</p>
   <p>계산할 근거가 없으면 —로 표시합니다. PS 모의 처리는 원본 출고 상태를 바꾸지 않습니다. TODAY 실시간 시뮬레이션과 별도로 집계합니다.</p></details>`;
 }
 function bind() {
  const host=document.querySelector("#snapshot-kpis");
  if (!host) return;
  const period=state.period;
  const k=summarize(snapshot(scoped(),shipPDA()));
  const input=host.querySelector("#ps-hours");
  input.addEventListener("input",()=>{
   const h=input.valueAsNumber;
   if (Number.isFinite(h) && h>0) hoursByPeriod.set(period,h);
   else hoursByPeriod.delete(period);
   input.setCustomValidity(input.value && !(h>0)?"0보다 큰 시간을 입력하세요.":"");
   host.querySelector("#ps-uph").textContent=decimal(uph(k.ps_units,h));
  });
  host.querySelector("#export-kpi").addEventListener("click",()=>{
   if(!input.reportValidity())return;
   const hours=hoursByPeriod.get(period);
   const result={period,...k,ps_hours:hours,ps_uph:uph(k.ps_units,hours)};
   download("\ufeff"+Object.keys(result).join(",")+"\r\n"+Object.values(result).join(","),"wms-kpi-"+period+".csv","text/csv;charset=utf-8");
  });
 }
 function refresh(){
  const host=document.querySelector("#snapshot-kpis");
  if(!host)return;
  host.innerHTML=panel(summarize(snapshot(scoped(),shipPDA())),state.period);
  bind();
 }
 return {snapshot,flags,summarize,uph,percent,panel,bind,refresh};
})();
