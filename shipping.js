"use strict";
const shippingStoreKey="wms-plus-shipping-v1";
const shippingState={tracking:"",sku:"",service:"all",workflow:"all",format:"all",output:"all",other:"",selected:null,page:1,notice:"",preview:false};
const shipFormats=["라벨 100×150mm","A4 문서"];
const shipWorkflows=["출고중단","출고 완료","작업 예정","작업 진행 중","모의 PS 해소","재확인 대기"];
const shipOutputStates=["출력 대기","출력 이력 있음","재출력 요청"];
function shipLoad(){try{return JSON.parse(localStorage.getItem(shippingStoreKey)||"{}")||{};}catch{return {};}}
let shipData=shipLoad();
function shipSave(){try{localStorage.setItem(shippingStoreKey,JSON.stringify(shipData));return true;}catch{return false;}}
function shipPDA(){return PDA.load({getItem:k=>localStorage.getItem(k)});}
function shipInfo(o,ps=shipPDA()){
 const initial=o.holds.length?"출고중단":o.items.every(r=>r.status==="PLANNED")?"작업 예정":o.items.some(r=>r.status==="IN_PROGRESS")?"작업 진행 중":"출고 완료",status=PDA.orderStatus(ps,o);
 const workflow=status==="OPEN"||status==="WORKING"?"출고중단":shipData[o.id]?.reset?"재확인 대기":status==="DONE"?"모의 PS 해소":initial;
 const format=shipData[o.id]?.format||"라벨 100×150mm";
 return {workflow,format,output:shipData[o.id]?.output||(o.items.every(r=>r.status==="SHIPPED")?"출력 이력 있음":"출력 대기"),history:shipData[o.id]?.history||[],status};
}
function showWaybill(o){
 shipData=shipLoad();
 const dialog=document.createElement("dialog");
 dialog.className="iv-label";
 dialog.setAttribute("aria-label","운송장 재출력");
 dialog.innerHTML=shipPreview(o)+'<p role="status"></p>';
 document.body.append(dialog);
 dialog.addEventListener("close",()=>dialog.remove(),{once:true});
 dialog.querySelector("#ship-close-preview").onclick=()=>dialog.close();
 dialog.querySelector("#ship-print").onclick=()=>{
  shipData=shipLoad();
  shipRecord(o.id,"운송장 재출력 요청",shipData[o.id]?.format||shipFormats[0]);
  dialog.querySelector("[role=status]").textContent=shippingState.notice;
  window.print();
 };
 dialog.showModal();
}
function shipFind(f=shippingState){
 const ps=shipPDA(),q=f.tracking.trim().toLowerCase(),sku=f.sku.trim().toLowerCase(),other=f.other.trim().toLowerCase();
 return PDA.orders.filter(o=>{const m=shipInfo(o,ps);return (!q||matchesShipment(o,q))&&(!sku||o.items.some(r=>[r.sku,r.outSku].some(x=>x.toLowerCase()===sku)))&&(f.service==="all"||o.service===f.service)&&(f.workflow==="all"||m.workflow===f.workflow)&&(f.format==="all"||m.format===f.format)&&(f.output==="all"||m.output===f.output)&&(!other||[o.id,o.destination,o.line,...o.items.flatMap(r=>toteSearchValues(r.tote,r.toteLegacy))].some(x=>x.toLowerCase().includes(other)));});
}
function shipSelectOptions(items,current){return '<option value="all">전체</option>'+items.map(v=>'<option '+(v===current?"selected":"")+'>'+v+'</option>').join("");}
function shipFilterField(label,name,html){return '<label class="ship-field"><span>'+label+'</span>'+html+'</label>';}
function shipping(){
 const byId=state.shippingMode==="identifier";
 const heading=head("SHIPMENT MANAGEMENT","출고관리","운송장별로 배송 주문을 관리하거나 상품 식별자로 공정 이력을 확인합니다.");
 const switcher=`<div class="ship-modes" role="group" aria-label="출고 조회 방식">
  <button type="button" data-ship-mode="tracking" aria-pressed="${!byId}">운송장 조회</button>
  <button type="button" data-ship-mode="identifier" aria-pressed="${byId}">식별자별 조회</button>
 </div>`;
 return heading+switcher+(byId?trace():trackingSearch());
}
function trackingSearch(){
 shipData=shipLoad();const rows=shipFind(),pages=Math.max(1,Math.ceil(rows.length/15));shippingState.page=Math.min(pages,shippingState.page);const from=(shippingState.page-1)*15;
 const o=PDA.getOrder(shippingState.selected),m=o?shipInfo(o):null;
 const detail=o?'<section class="panel ship-detail"><div class="panel-head"><div><h2>운송장 상세 · '+o.tracking+'</h2><p>'+o.id+' · '+o.destination+' · '+o.line+'</p></div><span class="tag '+(m.workflow==="출고중단"?"warn":"")+'">'+m.workflow+'</span></div>'+
 '<div class="detail-grid">'+[["배송형태",o.service],["워크프로세스",m.workflow],["출력 상태",m.output],["출력 형태",m.format],["총 품목",o.items.length+"품목"],["운송장",o.tracking],["출고 구분",shipmentLabel(o)]].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join("")+'</div><div class="tablewrap"><table><thead><tr><th>상품 바코드</th><th>상품명</th><th>SKU</th><th>OUT SKU ID</th><th>토트</th><th>수량</th><th>워크프로세스</th><th>상품 상태</th></tr></thead><tbody>'+o.items.map(r=>'<tr><td class="mono">'+r.barcode+'</td><td>'+r.name+'</td><td>'+r.sku+'</td><td>'+r.outSku+'</td><td title="'+r.tote+'">'+toteDisplayId(r.tote)+'</td><td>'+r.qty+'</td><td>'+r.events.map(e=>stageNames[e.stage]+({PASS:' ✓',FAIL:' 실패',PENDING:' 대기'}[e.status])).join(' · ')+'</td><td>'+labelStatus(r)+'</td></tr>').join("")+'</tbody></table></div>'+
 '<div class="ship-action"><label class="ship-field"><span>운송장 출력 형태</span><select id="ship-print-format">'+shipFormats.map(f=>'<option '+(f===m.format?"selected":"")+'>'+f+'</option>').join("")+'</select></label><div class="controls"><button class="secondary" id="ship-reset">상태 초기화</button><button class="primary" id="ship-preview">운송장 재출력</button></div></div><p class="query-footnote">초기화는 가상 출력·관리 상태만 재확인 대기로 변경하며 중단 품목이나 실제 출고 상태를 강제로 해제하지 않습니다.</p>'+
 (shippingState.notice?'<div class="insight" role="status">'+escapeHTML(shippingState.notice)+'</div>':'')+
 (shippingState.preview?shipPreview(o):'')+'<h3 style="margin-top:20px">운송장 업무 이력</h3>'+(m.history.length?'<div class="tablewrap"><table><thead><tr><th>일시</th><th>작업자</th><th>작업</th><th>출력형태</th></tr></thead><tbody>'+m.history.slice().reverse().map(e=>'<tr><td>'+escapeHTML(e.time)+'</td><td>DEMO-ADMIN-01</td><td>'+escapeHTML(e.action)+'</td><td>'+escapeHTML(e.format)+'</td></tr>').join("")+'</tbody></table></div>':'<p>등록된 업무 이력이 없습니다.</p>')+'</section>':'<section class="panel empty">검색 결과의 운송장을 선택하면 상세 정보와 출력 관리가 표시됩니다.</section>';
 return '<section class="panel"><div class="panel-head"><div><h2>운송장 · 출고 조건 검색</h2><p>가상 주문 '+PDA.orders.length+'건 · 입력한 조건은 함께 적용됩니다.</p></div><button type="button" class="chip" data-ship-sample>DEMO-TRK-00008 샘플</button></div><form id="ship-search"><div class="ship-filters">'+
 shipFilterField("운송장 / 출고고유번호","tracking",'<input name="tracking" value="'+escapeHTML(shippingState.tracking)+'" placeholder="운송장 또는 6자리 번호">')+
 shipFilterField("SKU / OUT SKU ID","sku",'<input name="sku" value="'+escapeHTML(shippingState.sku)+'" placeholder="SKU-1001">')+
 shipFilterField("배송형태","service",'<select name="service">'+shipSelectOptions(deliveryServices,shippingState.service)+'</select>')+
 shipFilterField("워크프로세스","workflow",'<select name="workflow">'+shipSelectOptions(shipWorkflows,shippingState.workflow)+'</select>')+
 shipFilterField("출력형태","format",'<select name="format">'+shipSelectOptions(shipFormats,shippingState.format)+'</select>')+
 shipFilterField("출력 상태","output",'<select name="output">'+shipSelectOptions(shipOutputStates,shippingState.output)+'</select>')+
 shipFilterField("기타 식별자","other",'<input name="other" value="'+escapeHTML(shippingState.other)+'" placeholder="주문 / 토트 / 라인">')+'</div><div class="controls" style="margin-top:15px"><button class="primary" type="submit">운송장 조회</button><button class="secondary" type="button" id="ship-clear">초기화</button></div></form></section>'+
 '<section class="panel table-panel" style="margin-top:16px"><div class="panel-head"><h2>출고관리 결과 '+rows.length+'건</h2></div>'+(rows.length?'<div class="tablewrap"><table><thead><tr><th>운송장</th><th>주문 / 품목</th><th>배송형태</th><th>워크프로세스</th><th>출력형태</th><th>출력 상태</th><th></th></tr></thead><tbody>'+rows.slice(from,from+15).map(o=>{const m=shipInfo(o);return '<tr class="'+(o.id===shippingState.selected?"selected-row":"")+'"><td class="mono">'+o.tracking+'<small class="worker-code">'+shipmentLabel(o)+'</small></td><td>'+o.id+' · '+o.items.length+'품목</td><td>'+o.service+'</td><td><span class="tag '+(m.workflow==="출고중단"?"warn":"")+'">'+m.workflow+'</span></td><td>'+m.format+'</td><td>'+m.output+'</td><td><button class="linkbtn" data-ship-id="'+o.id+'">상세 보기</button></td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty">검색 조건과 일치하는 운송장이 없습니다.</div>')+(pages>1?'<div class="trace-pagination"><button class="secondary" data-ship-page="'+(shippingState.page-1)+'" '+(shippingState.page===1?"disabled":"")+'>이전</button><span>'+shippingState.page+' / '+pages+'</span><button class="secondary" data-ship-page="'+(shippingState.page+1)+'" '+(shippingState.page===pages?"disabled":"")+'>다음</button></div>':'')+'</section>'+detail;
}
function shipPreview(o){const m=shipInfo(o),format=shipData[o.id]?.format||m.format;return '<section class="ship-preview" id="ship-print-label"><div class="ship-label '+(format==="A4 문서"?"ship-label-a4":"")+'"><div class="label-header"><b>WMS PLUS · DEMO</b><span>가상 운송장 / 실제 사용 금지</span></div><div class="label-track">'+o.tracking+'</div><p>'+shipmentLabel(o)+'</p><p>'+o.service+' · '+format+'</p><div class="label-destination">'+o.destination+'</div><p>'+o.id+' · '+o.line+'</p><p>총 '+o.items.length+'품목 / '+o.items.reduce((a,r)=>a+r.qty,0)+'개</p><strong>'+ (o.holds.length?"출고중단 · 배송 금지":"모의 운송장")+'</strong><div class="label-items">'+o.items.map(r=>'<div>'+r.name+' × '+r.qty+'</div>').join("")+'</div></div><div class="controls print-controls"><button class="primary" id="ship-print">인쇄 창 열기</button><button class="secondary" id="ship-close-preview">닫기</button></div></section>';}
function shipRecord(id,action,format){const o=PDA.getOrder(id);if(!o)return;const prior=shipData[id]||{},row={...prior,format,output:action==="상태 초기화"?"출력 대기":"재출력 요청",reset:action==="상태 초기화"?true:!!prior.reset,history:[...(prior.history||[]),{action,format,time:new Date().toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}]};shipData={...shipData,[id]:row};shippingState.notice=shipSave()?action+" 기록을 저장했습니다.":"저장소 오류: 작업 기록을 저장하지 못했습니다.";}
function clearShip(){Object.assign(shippingState,{tracking:"",sku:"",service:"all",workflow:"all",format:"all",output:"all",other:"",selected:null,page:1,notice:"",preview:false});}
function bindShipping(){
 document.querySelectorAll("[data-ship-mode]").forEach(button=>button.addEventListener("click",()=>{
  const mode=button.dataset.shipMode;
  if(state.shippingMode===mode)return;
  state.shippingMode=mode;
  render();
  document.querySelector(mode==="identifier"?"#query-barcode":"#ship-search input")?.focus();
 }));
 const form=document.querySelector("#ship-search");if(!form)return;
 form.addEventListener("submit",e=>{e.preventDefault();for(const k of ["tracking","sku","service","workflow","format","output","other"])shippingState[k]=form.elements[k].value.trim();shippingState.page=1;shippingState.selected=null;shippingState.preview=false;shippingState.notice="";render();});
 document.querySelector("#ship-clear").addEventListener("click",()=>{clearShip();render();});
 document.querySelector("[data-ship-sample]").addEventListener("click",()=>{clearShip();shippingState.tracking="DEMO-TRK-00008";render();});
 document.querySelectorAll("[data-ship-id]").forEach(b=>b.addEventListener("click",()=>{shippingState.selected=b.dataset.shipId;shippingState.preview=false;shippingState.notice="";render();document.querySelector(".ship-detail")?.scrollIntoView({block:"start",behavior:"smooth"});}));
 document.querySelectorAll("[data-ship-page]").forEach(b=>b.addEventListener("click",()=>{shippingState.page=Number(b.dataset.shipPage);shippingState.selected=null;shippingState.preview=false;render();}));
 document.querySelector("#ship-reset")?.addEventListener("click",()=>{if(!window.confirm("가상 출력 상태를 초기화하고 재확인 대상으로 등록할까요? 중단 주문은 해제되지 않습니다."))return;shipRecord(shippingState.selected,"상태 초기화",document.querySelector("#ship-print-format").value);shippingState.preview=false;render();});
 document.querySelector("#ship-preview")?.addEventListener("click",()=>{const id=shippingState.selected,format=document.querySelector("#ship-print-format").value;const prior=shipData[id]||{};shipData={...shipData,[id]:{...prior,format}};shipSave();shippingState.preview=true;render();document.querySelector("#ship-print-label")?.scrollIntoView({block:"center",behavior:"smooth"});});
 document.querySelector("#ship-close-preview")?.addEventListener("click",()=>{shippingState.preview=false;render();});
 document.querySelector("#ship-print")?.addEventListener("click",()=>{shipRecord(shippingState.selected,"운송장 재출력 요청",shipData[shippingState.selected]?.format||shipFormats[0]);document.body.classList.add("ship-printing");try{window.print();}finally{document.body.classList.remove("ship-printing");render();}});
}
