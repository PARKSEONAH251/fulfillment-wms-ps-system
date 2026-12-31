"use strict";
// Recent outbound hierarchy: picked tote -> actual product rows -> stage event records.
function recentTotes(rows){
 const ids=new Set(rows.map(r=>r.tote));
 return toteGroups.filter(t=>ids.has(t.id)).slice().sort((a,b)=>b.date.localeCompare(a.date)||b.items.at(-1).id.localeCompare(a.items.at(-1).id)).slice(0,8);
}
function toteSummary(t){
 const stopped=t.items.filter(r=>r.status==="HOLD").length,waiting=t.items.filter(r=>r.status==="ORDER_HOLD").length;
 if(stopped)return {label:"출고중단",detail:stopped+"품목 중단"+(waiting?" · "+waiting+"품목 대기":""),tone:"bad"};
 if(waiting)return {label:"동반 대기",detail:waiting+"품목 대기",tone:"warn"};
 if(t.items.every(r=>r.status==="PLANNED"))return {label:"작업 예정",detail:t.items.length+"품목 예정",tone:""};if(t.items.some(r=>r.status==="IN_PROGRESS"))return {label:"진행 중",detail:t.items.length+"품목 작업",tone:"warn"};return {label:"출고 완료",detail:t.items.length+"품목 완료",tone:""};
}
function recentToteTable(rows){
 const groups=recentTotes(rows);
 if(!groups.length)return '<div class="empty">조회 기간에 토트 작업이 없습니다.</div>';
 return '<div class="tablewrap"><table class="recent-tote-table"><thead><tr><th>출고 번호</th><th>집품자 명</th><th>토트 번호</th><th>출고형식</th><th>작업 구분</th><th>집품 층</th><th>집품 로케이션</th><th>출고 상태</th><th>이동 상태</th><th>작업일</th></tr></thead><tbody>'+groups.map(t=>{
  const s=toteSummary(t),ids=t.items.map(r=>r.id).slice().reverse();
  return '<tr class="'+(state.recentTote===t.id?"selected-row":"")+'"><td class="mono"><div class="outbound-ids">'+ids.map(id=>'<span>'+id+'</span>').join("")+'</div></td><td><b>'+t.pickerName+'</b><small class="worker-code">'+t.pickerCu+' · '+t.picker+'</small></td><td><button class="tote-link" data-recent-tote="'+t.id+'" aria-expanded="'+(state.recentTote===t.id)+'" title="'+t.id+'">'+toteDisplayId(t.id)+'</button><small class="worker-code">'+t.items.length+'품목</small><button class="history-link" data-history-id="'+ids[0]+'">출고 이력</button></td><td>'+t.outboundFormat+'</td><td><span class="process-type">'+t.workType+'</span></td><td><b>'+t.pickFloor+'층</b></td><td><div class="location-list">'+t.pickLocations.map(loc=>'<span>'+loc+'</span>').join('')+'</div></td><td><span class="tag '+s.tone+'">'+s.label+'</span><small class="worker-code">'+s.detail+'</small></td><td>'+motionBadge(t)+'</td><td>'+t.date+'</td></tr>';
 }).join("")+'</tbody></table></div>';
}
function latestVerification(r){return r.events.filter(e=>e.stage==="VERIFY").at(-1);}
function verificationLabel(r){const e=latestVerification(r);return e?.status==="PASS"?(r.error?"재검증 정상":"정상"):e?.status==="FAIL"?"검증 실패":"미검증";}
function toteItemTable(t){
 return '<div class="tablewrap"><table class="recent-product-table"><thead><tr><th>출고 번호 / 이력</th><th>상품명</th><th>운송장 번호</th><th>집품 로케이션</th><th>SKU ID</th><th>상품 바코드</th><th>수량</th><th>검증 결과</th><th>검증 사원</th><th>포장 작업</th><th>출고 이력</th></tr></thead><tbody>'+t.items.map(r=>{
  const v=latestVerification(r),text=verificationLabel(r);
  return '<tr class="'+(state.recentItem===r.id?"selected-row":"")+'"><td class="mono">'+r.id+'<small class="worker-code">'+r.outSku+'</small><button class="history-link" data-history-id="'+r.id+'">출고 이력</button></td><td>'+r.name+'</td><td class="mono">'+r.tracking+'</td><td class="mono">'+r.pickLocation+'</td><td class="mono">'+r.sku+'</td><td class="mono">'+r.barcode+'</td><td>'+r.qty+'개</td><td><span class="tag '+(v?.status==="FAIL"?"bad":v?.status==="PASS"?"":"warn")+'">'+text+'</span>'+(v?.status==="FAIL"?'<small class="worker-code">'+v.reason+'</small>':'')+'</td><td>'+ (v?.workerName||"미진행")+'<small class="worker-code">'+(v?.cuCode||v?.worker||"")+'</small></td><td>'+r.packingWork+'<small class="worker-code">'+r.packingStation.split(" · ")[1]+'</small></td><td><button class="linkbtn" data-history-id="'+r.id+'">출고 이력</button></td></tr>';
 }).join("")+'</tbody></table></div>';
}
function recentItemDetail(r){
 return '<section class="panel recent-event-panel" id="recent-item-detail"><div class="panel-head"><div><h2>'+r.id+' · 출고 이력</h2><p>'+r.name+' · '+r.sku+' · '+toteDisplayId(r.tote)+'</p></div>'+labelStatus(r)+'</div><div class="detail-grid">'+[["집품자",r.pickerName],["집품 층",r.pickFloor+"층"],["출고형식",r.outboundFormat],["작업 구분",r.workType],["포장 작업",r.packingWork],["포장 작업 위치",r.packingStation],["운송장",r.tracking],["배송 서비스",r.deliveryService]].map(([label,value])=>'<div><small>'+label+'</small><b>'+value+'</b></div>').join("")+'</div><div class="tablewrap"><table><thead><tr><th>공정</th><th>사원명</th><th>작업자 ID</th><th>작업 위치 / 포장 작업</th><th>검증·작업 결과</th><th>작업 시간</th></tr></thead><tbody>'+r.events.map(e=>'<tr><td>'+stageNames[e.stage]+'</td><td>'+ (e.workerName||"미진행")+'</td><td class="mono">'+(e.cuCode||e.worker||"—")+'</td><td>'+e.workArea+'</td><td><span class="tag '+(e.status==="FAIL"?"bad":e.status==="PENDING"?"warn":"")+'">'+({PASS:"완료",FAIL:"실패",PENDING:"미진행"}[e.status])+'</span>'+(e.reason?'<small class="worker-code">'+e.reason+'</small>':'')+'</td><td>'+ (e.time||"—")+'</td></tr>').join("")+'</tbody></table></div></section>';
}
function recentToteDetail(rows){
 const t=recentTotes(rows).find(t=>t.id===state.recentTote);
 if(!t)return "";
 const r=t.items.find(r=>r.id===state.recentItem);
 return '<section class="panel table-panel recent-tote-detail" id="recent-tote-detail"><div class="panel-head"><div><h2>'+toteDisplayId(t.id)+' · 토트 상품 목록</h2><p>'+t.pickerName+' · '+t.pickFloor+'층 집품 · '+t.items.length+'품목 · 총 '+t.items.reduce((a,r)=>a+r.qty,0)+'개</p><p class="mono">원본 ID: '+t.id+'</p></div><button class="secondary" data-close-tote>닫기</button></div>'+toteItemTable(t)+'</section>'+(r?recentItemDetail(r):"");
}

// Accessible modal: one item at a time with direct selection of other tote items.
function historyWindowContent(r){
 const t=toteGroups.find(t=>t.id===r.tote),events=fullOutboundHistory(r),complete=r.status==="SHIPPED";
 return '<header class="history-dialog-head"><div><div class="eyebrow">OUTBOUND HISTORY</div><h2 id="history-title">출고 이력</h2><p>'+r.id+' · '+toteDisplayId(r.tote)+'</p></div><button class="secondary" data-close-history aria-label="출고 이력 닫기">닫기</button></header>'+
 '<div class="history-dialog-body"><div class="history-item-select"><label for="history-item-select">토트 내 상품 선택</label><select id="history-item-select">'+t.items.map(x=>'<option value="'+x.id+'" '+(x.id===r.id?"selected":"")+'>'+x.id+' · '+x.name+'</option>').join("")+'</select></div>'+
 '<section class="history-summary"><div><h3>'+r.name+'</h3><p>'+r.sku+' · '+r.qty+'개</p></div>'+labelStatus(r)+'<div class="history-metadata"><div><small>전체 토트 ID</small><b class="mono">'+r.tote+'</b></div><div><small>운송장 번호</small><b>'+r.tracking+'</b></div><div><small>집품 로케이션</small><b>'+r.pickLocation+'</b></div><div><small>배송 서비스</small><b>'+r.deliveryService+'</b></div><div><small>포장 작업</small><b>'+r.packingStation+'</b></div></div></section>'+
 '<button type="button" class="iv-anchor" data-inventory-id="'+r.id+'">재고이력조회 · '+r.barcode+'</button><h3 class="history-flow-title">작업 진행 이력</h3><ol class="history-flow">'+events.map((e,i)=>{
 const pending=e.status==="PENDING",failed=e.status==="FAIL",stageName=auditStageNames[e.stage],badgeText=pending?"미진행":failed?"실패":e.stage==="ASSIGN"?"할당 완료":e.stage==="PRINT"?"출력 완료":e.stage==="SHIP"?"출고 완료":"완료";
 return '<li class="history-flow-step '+(pending?"pending":failed?"failed":"done")+'"><div class="history-marker">'+(pending?"–":failed?"!":"✓")+'</div><div class="history-flow-card"><div class="history-flow-top"><h3>'+stageName+'</h3><span class="tag '+(pending?"warn":failed?"bad":"")+'">'+badgeText+'</span></div><div class="history-flow-meta"><div><small>담당 사원</small><b>'+(e.workerName||"미할당")+'</b><small>'+(e.cuCode||e.worker||"—")+'</small></div><div><small>작업 위치</small><b>'+e.workArea+'</b></div><div><small>작업 시간</small><b>'+(e.time||"—")+'</b></div></div>'+(e.stage==="ASSIGN"?'<div class="history-context">할당 대상: <b>'+e.assignee+'</b> · '+e.assigneeId+'</div>':e.stage==="PRINT"?'<div class="history-context">운송장: <b>'+e.tracking+'</b></div>':e.reason?'<div class="history-context history-error">오류: '+e.reason+'</div>':'')+'</div></li>';
 }).join("")+'</ol><div class="history-end '+(complete?"history-end-ok":"history-end-hold")+'"><strong>'+(complete?"운송장 출력 및 출고 완료":r.status==="PLANNED"?"작업 예정":r.status==="IN_PROGRESS"?"출고 작업 진행 중":"출고 대기 / 중단")+'</strong><p>'+(complete?"가상 출고 이력의 마지막 공정까지 완료되었습니다.":"중단 주문은 이후 공정의 완료 기록이 생성되지 않습니다.")+'</p></div></div>';
}
function openHistoryWindow(id){
 const r=records.find(r=>r.id===id),dialog=document.querySelector("#outbound-history-dialog");
 if(!r||!dialog)return;
 dialog.innerHTML=historyWindowContent(r);
 dialog.querySelector("#history-item-select")?.addEventListener("change",e=>openHistoryWindow(e.target.value));
 if(!dialog.open&&typeof dialog.showModal==="function")dialog.showModal();
 else if(!dialog.open)dialog.setAttribute("open","");
 dialog.querySelector(".history-dialog-body")?.scrollTo({top:0});
}
function closeHistoryWindow(){
 const dialog=document.querySelector("#outbound-history-dialog");
 if(dialog?.open&&typeof dialog.close==="function")dialog.close();
 else dialog?.removeAttribute("open");
}
