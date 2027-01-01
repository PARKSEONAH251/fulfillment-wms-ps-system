"use strict";
// Shared PC/PDA inventory history. The product summary and the filtered work rows
// intentionally have different scopes. Neither the page nor the filter changes stock.
const Inventory = (() => {
 const model={barcode:"",filter:"all",open:false,selected:"",source:""};
 const names={HOLD:"검증 중단",ORDER_HOLD:"동반 대기",SHIPPED:"출고 완료",IN_PROGRESS:"집품 완료",PLANNED:"예정"};
 const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const sum=rows=>rows.reduce((s,r)=>s+r.qty,0);
 function lookup(input){
  const barcode=String(input).trim();
  const product=products.find(p=>p.barcode===barcode);
  if(!product)return null;
  const rows=records.filter(r=>r.barcode===barcode&&r.status!=="PLANNED")
   .sort((a,b)=>b.events[0].time.localeCompare(a.events[0].time)||b.id.localeCompare(a.id));
  const onTote=rows.filter(r=>r.inVirtualTote);
  const packed=rows.filter(r=>r.status==="ORDER_HOLD");
  const shipped=rows.filter(r=>r.status==="SHIPPED");
  const out=cancelledStock.filter(c=>c.barcode===barcode&&c.status==="OUT");
  return {product,rows,onTote,packed,shipped,out,stock:product.onShelf+sum(onTote)+sum(packed)+sum(out)};
 }
 function flow(r){
  const pick=r.events.find(e=>e.stage==="PICK"&&e.time);
  const verify=r.events.filter(e=>e.stage==="VERIFY"&&e.time);
  const pack=r.events.find(e=>e.stage==="PACK"&&e.time);
  const ship=r.events.find(e=>e.stage==="SHIP"&&e.time);
  return {pick,verify,packer:verify[0]||pack,pack,ship};
 }
 function start(value,selected=""){
  const barcode=String(value).trim();
  const direct=selected&&lookup(barcode)?.rows.some(r=>r.id===selected);
  Object.assign(model,{barcode,filter:"all",selected:direct?selected:"",open:!!direct,source:""});
 }
 function productTable(x){
  const p=x.product;
  return `<section class="iv-box"><div class="iv-h"><h2>상품 조회 결과</h2><span>FC-01 · 가상 재고</span></div>
   <div class="iv-product" role="region" aria-label="상품 정보 표" tabindex="0">
   <table aria-label="상품 및 재고"><thead><tr>
    <th scope="col">인벤토리 ID</th><th scope="col">SKU ID</th><th scope="col">상품바코드</th><th scope="col">상품명</th><th scope="col">센터 내 재고 현황</th>
   </tr></thead><tbody><tr>
    <td>${p.inventoryId}</td><td><button type="button" class="iv-link" data-iv-sku="${p.sku}" aria-expanded="${model.open}" aria-controls="iv-history">${p.sku}</button></td>
    <td>${p.barcode}</td><td>${p.name}</td><td>${x.stock}개</td>
   </tr></tbody></table></div>
   <p>SKU ID를 누르면 이 상품의 재고이력이 ${model.open?"접힙니다":"열립니다"}.</p>
   ${model.open?summary(x):""}
  </section>
  <div id="iv-history" ${model.open?"":"hidden"}>${model.open?history(x)+pmsHistory():""}</div>`;
 }
 function summary(x){
  const p=x.product;
  const line=(key,value)=>`<tr><th scope="row">${key}</th><td>${value}</td></tr>`;
  const carts=[...new Set([...x.onTote,...x.out].map(r=>r.physicalTote))];
  const virtual=[...new Set([...x.onTote.map(r=>toteDisplayId(r.tote)),...x.out.map(r=>r.virtualTote)])];
  return `<table class="iv-summary"><tbody>
     ${line("센터 재고 구성",`가용 ${p.onShelf}개 · 집품 및 검증 중 ${sum(x.onTote)}개 · 포장 후 대기 ${sum(x.packed)}개 · OUT ${sum(x.out)}개`)}
     ${line("OUT권 수 · 가용화 대기",`${x.out.length}건 · ${sum(x.out)}개 <small>출고 취소 후 가용 재고로 전환되기 전</small>`)}
     ${line("가상 토트 담김",virtual.length?`있음 · ${virtual.join(", ")}`:"없음")}
     ${line("실물 카트 토트 번호",carts.join(", ")||"현재 담긴 토트 없음")}
    </tbody></table>`;
 }
 const who=e=>e?`${e.workerName} · ${e.cuCode}`:"미진행";
 const clock=e=>e?.time?.slice(11)||"—";
 function pmsForm(r,f){
  if(!f.pick?.cuCode||!f.packer?.cuCode)return '<p>집품과 검증 담당자가 모두 기록되면 PMS를 작성할 수 있습니다.</p>';
  return `<form id="iv-pms" class="iv-pms">
   <h3>PMS 작성 · ${r.id}</h3><p>${r.name} · ${r.physicalTote}</p>
   <fieldset><legend>오류가 발생한 공정</legend>
    <label><input type="radio" name="stage" value="PICK" required> PICK · ${who(f.pick)}</label>
    <label><input type="radio" name="stage" value="PACK" required> PACK · ${who(f.packer)}</label>
   </fieldset>
   <label for="iv-issue">오류 유형</label>
   <select id="iv-issue" name="code" required><option value="">유형 선택</option>
    ${pmsIssues.map(i=>`<option value="${i.code}">${i.label} · ${i.code}</option>`).join("")}
   </select>
   <label for="iv-note">영문 메모 (선택)</label>
   <input id="iv-note" name="note" type="text" maxlength="160" placeholder="예시  One unit missing" autocomplete="off">
   <output aria-live="polite">공정과 유형을 선택하세요.</output>
   <button class="iv-go" type="submit" disabled>PMS 서버 저장</button>
   <p role="status"></p>
  </form>`;
 }
 function pmsHistory(){
  return `<section class="iv-box iv-reports"><div class="iv-h"><h2>이 상품의 PMS 기록</h2>
   <button type="button" data-pms-refresh>새로고침</button></div>
   <p role="status">서버 조회 중…</p><div class="iv-report-list"></div>
   <button type="button" data-pms-next hidden>이전 기록 더 보기</button></section>`;
 }
 function pmsEntry(item){
  const date=new Date(item.created_at.replace(" ","T")+"Z").toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hour12:false});
  const cu=item.stage==="PICK"?item.pick_cu:item.pack_cu;
  return `<article><div class="iv-h"><b>#${item.id} · ${escape(item.stage)} · ${escape(item.code)} · ${escape(cu)}</b><span>${escape(item.issue)}</span></div>
   ${item.note?`<p>${escape(item.note)}</p>`:""}
   <p>작업일 ${escape(item.work_date)} · ${escape(item.outbound_id)} · ${escape(item.shipment_no||item.waybill)}</p>
   <p>${escape(item.location)} → ${escape(item.physical_tote)} · ${escape(item.virtual_tote)}</p>
   <p>PICK ${escape(item.pick_cu)} · PACK ${escape(item.pack_cu)}</p>
   <small>작성 ${escape(item.author_cu||"승인 직원")} · ${date} (한국 시간)</small></article>`;
 }
 async function pmsRequest(path,options){
  const unavailable="승인된 배포 사이트에 로그인하면 PMS를 조회하고 저장할 수 있습니다.";
  if(location.protocol==="file:")throw Error(unavailable);
  const res=await fetch("/api/pms"+path,{credentials:"same-origin",cache:"no-store",...options});
  if(!res.headers.get("content-type")?.includes("application/json"))throw Error(unavailable);
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"PMS 요청을 처리하지 못했습니다.");
  return data;
 }
 function bindPms(host){
  const reports=host.querySelector(".iv-reports");
  if(!reports)return;
  const barcode=model.barcode,row=records.find(r=>r.id===model.selected);
  const list=reports.querySelector(".iv-report-list"),status=reports.querySelector("[role=status]");
  const refresh=reports.querySelector("[data-pms-refresh]"),more=reports.querySelector("[data-pms-next]");
  const form=host.querySelector("#iv-pms"),save=form?.querySelector("button");
  let before=null,revision=0,ready=false,saving=false,requestId=null;
  function setReady(value){
   ready=value;
   if(save)save.disabled=!ready||saving;
  }
  async function read(append=false){
   const rev=++revision;
   refresh.disabled=more.disabled=true;
   status.textContent="서버 조회 중…";
   try{
    const data=await pmsRequest("?barcode="+encodeURIComponent(barcode)+(append?"&before="+before:""));
    if(rev!==revision)return;
    if(!append)list.replaceChildren();
    list.insertAdjacentHTML("beforeend",data.records.map(pmsEntry).join(""));
    before=data.before;
    more.hidden=!before;
    status.textContent=list.childElementCount?"최근 등록순 · PC와 PDA 공유":"등록된 PMS가 없습니다.";
    setReady(true);
   }catch(err){
    if(rev!==revision)return;
    status.textContent=err.message;
    if(!append){list.replaceChildren();more.hidden=true;}
    setReady(false);
   }finally{
    if(rev===revision)refresh.disabled=more.disabled=false;
   }
  }
  refresh.onclick=()=>read();
  more.onclick=()=>read(true);
  read();
  if(!form)return;
  const {stage,code,note}=form.elements,msg=form.querySelector("[role=status]");
  function preview(){
   const f=flow(row);
   return stage.value&&code.value?[stage.value,code.value,(stage.value==="PICK"?f.pick:f.packer).cuCode,note.value.trim()].filter(Boolean).join(" · "):"공정과 유형을 선택하세요.";
  }
  form.oninput=()=>{
   requestId=null;
   form.querySelector("output").textContent=preview();
   msg.textContent=ready?"":"서버 연결 후 저장할 수 있습니다.";
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   if(!ready||saving)return;
   if(!/^[ -~]*$/.test(note.value)||(note.value.trim()&&!/[a-z]/i.test(note.value))){
    msg.textContent="메모는 영어로 작성하세요. 숫자와 기호도 함께 쓸 수 있습니다.";note.focus();return;
   }
   const label=preview();
   saving=true;
   const fields=[...form.querySelectorAll("input,select,button")];
   fields.forEach(field=>field.disabled=true);
   msg.textContent="저장 중…";
   try{
    requestId??=crypto.randomUUID();
    const result=await pmsRequest("",{method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({requestId,barcode,date:row.date,outboundId:row.id,tote:row.tote,stage:stage.value,code:code.value,note:note.value.trim()})});
    requestId=null;
    form.reset();
    form.querySelector("output").textContent="공정과 유형을 선택하세요.";
    msg.textContent="PMS #"+result.id+" 저장 완료 · "+label;
    await read();
   }catch(err){msg.textContent="저장을 확인할 수 없습니다. "+err.message;}
   finally{fields.forEach(field=>field.disabled=false);saving=false;setReady(ready);}
  };
 }
 // Only timestamped movements belong in the ledger. A failed check and its
 // successful retry are separate events, as are picking and cancelling an OUT.
 function movements(x){
  const events=[];
  for(const r of x.rows){
   let verified=false;
   for(const [index,e] of fullOutboundHistory(r).entries()){
    if(!e.time||e.stage==="ASSIGN")continue;
    const label={PICK:"집품",VERIFY:verified?"재검증":"검증",PACK:"포장",PRINT:"운송장 출력",SHIP:"출고 완료"}[e.stage];
    if(e.stage==="VERIFY")verified=true;
    const info={PICK:r.pickLocation,VERIFY:e.status==="FAIL"?e.reason:"통과",PACK:r.packingStation,
     PRINT:r.tracking,SHIP:e.workArea}[e.stage];
    events.push({id:r.id,index,time:e.time,label,stage:e.stage,info,failed:e.status==="FAIL",r,
     worker:e.workerName,code:e.cuCode||e.worker,virtual:toteDisplayId(r.tote)});
   }
  }
  for(const r of x.out){
   const base={id:r.id,r,virtual:r.virtualTote};
   events.push({...base,index:0,time:r.pickedAt,label:"집품",stage:"PICK",info:r.location,worker:r.picker,code:r.cuCode},
    {...base,index:1,time:r.cancelledAt,label:"출고 취소",stage:"OUT",info:"OUT · 가용화 대기"});
  }
  return events.sort((a,b)=>b.time.localeCompare(a.time)||b.id.localeCompare(a.id)||b.index-a.index);
 }
 function detail(r){
  const f=flow(r);
  return `<section class="iv-detail" id="iv-detail" tabindex="-1">
   <div class="iv-h"><h3>${r.id} · ${names[r.status]}</h3><button type="button" data-iv-close>목록으로</button></div>
   <p>${r.date} · ${r.orderId} · ${r.qty}개 · ${r.tracking}</p>
   <p>${r.pickLocation} → ${r.physicalTote} · ${toteDisplayId(r.tote)}</p>
   <p>PICK · ${who(f.pick)} · ${clock(f.pick)}</p>
   <p>PACK · ${who(f.packer)} · ${f.pack?"포장 "+clock(f.pack):"포장 미완료"}</p>
   <p>${shipmentLabel(r)} <button type="button" data-iv-print="${r.orderId}">운송장 재출력</button></p>
   ${pmsForm(r,f)}
  </section>`;
 }
 function history(x){
  const all=movements(x);
  const options=[["all","전체",all],["errors","검증 오류",all.filter(e=>e.failed)],
   ["tote","토트 내",all.filter(e=>e.r.inVirtualTote||e.r.status==="OUT")],
   ["shipped","출고 완료",all.filter(e=>e.stage==="SHIP")],["out","OUT",all.filter(e=>e.stage==="OUT")]];
  const rows=options.find(([id])=>id===model.filter)[2];
  const selected=x.rows.find(r=>r.id===model.selected);
  const cells=["작업 시각 ↓","작업","출고 번호","작업자 / 쿠코드","작업 내용","수량","가상 토트","실물 카트 토트"];
  const body=rows.map(e=>{
   const key=e.id+"-"+e.index;
   const number=e.r.status==="OUT"?e.id:
    `<button class="iv-link" data-iv-row="${e.id}" data-iv-key="${key}" aria-expanded="${model.selected===e.id}">${e.id}</button>`;
   return `<tr class="iv-row${model.selected===e.id?" iv-current":""}">
    <td><time datetime="${e.time.replace(" ","T")}+09:00">${e.time}</time></td>
    <td><b class="iv-stage ${e.failed?"FAIL":e.stage}">${e.label}${e.failed?" 실패":""}</b></td>
    <td>${number}</td>
    <td>${e.worker?e.worker+' <span class="iv-muted">'+e.code+'</span>':"—"}</td>
    <td>${e.info}</td><td>${e.r.qty}개</td><td>${e.virtual}</td><td>${e.r.physicalTote}</td>
   </tr>`;
  }).join("");
  return `<section class="iv-box iv-ledger" tabindex="-1">
   <div class="iv-h"><h2>${x.product.sku} · 재고 이동 이력 ${rows.length}건</h2><span>위쪽이 최신 · 한국 시간</span></div>
   <div class="iv-tabs">${options.map(([id,label,list])=>`<button data-iv-filter="${id}" aria-pressed="${model.filter===id}">${label} ${list.length}</button>`).join("")}</div>
   <p>아래에서 위로 읽으면 작업 순서가 보입니다. 출고 번호를 눌러 PMS를 작성하세요.</p>
   ${body?`<div class="iv-scroller" role="region" aria-label="시간순 재고이력" tabindex="0"><table class="iv-table" aria-label="재고 이동 이력"><thead><tr>${cells.map((c,i)=>`<th scope="col"${i===0?' aria-sort="descending"':""}>${c}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`:'<p class="iv-empty">해당하는 이동 이력이 없습니다.</p>'}
   ${selected?detail(selected):""}
  </section>`;
 }
 function view(){
  const x=lookup(model.barcode);
  return `<div class="iv"><h1>재고이력조회</h1><p>상품 바코드로 센터 재고와 출고 흐름을 확인합니다.</p>
    <section class="iv-box">
     <form id="iv-search"><label for="iv-code">상품 바코드</label><div class="iv-input">
      <input id="iv-code" name="barcode" inputmode="numeric" autocomplete="off" placeholder="바코드 스캔 또는 입력" required maxlength="48" value="${escape(model.barcode)}">
      <button class="iv-go">조회</button></div></form>
     <div class="iv-samples"><button data-iv-example="8800000001005">샘플 8800000001005</button><button data-iv-example="">초기화</button></div>
    </section>
    <details class="iv-box iv-reprint"><summary>출고고유번호로 운송장 재출력</summary>
     <form id="iv-waybill"><label for="iv-number">일반·간선 6자리 또는 포장기계 운송장 13자리</label>
     <div class="iv-input"><input id="iv-number" name="number" inputmode="numeric" autocomplete="off" required maxlength="32" placeholder="출고고유번호 또는 운송장">
     <button class="iv-go">조회</button></div><p role="status"></p></form>
     <small>예시 · 일반 ${issuedNumbers[0]} / 간선 ${issuedNumbers[1]} / 포장기계 ${issuedNumbers[5]}</small>
    </details>
    ${x?productTable(x):model.barcode?'<div class="iv-box" role="status">일치하는 상품이 없습니다. 바코드를 확인하세요.</div>':""}
   </div>`;
 }
 function bind(root){
  const host=root.querySelector(".iv");
  if(!host)return;
  bindPms(host);
  function update(focus,scroll=false,preserve=false){
   const old=preserve&&host.querySelector(".iv-scroller");
   const offset=old?[old.scrollLeft,old.scrollTop]:null;
   host.outerHTML=view();
   bind(root);
   const ledger=root.querySelector(".iv-scroller");
   if(offset&&ledger)ledger.scrollTo(...offset);
   const target=root.querySelector(focus);
   target?.focus({preventScroll:true});
   if(scroll)target?.scrollIntoView({block:"nearest"});
  }
  host.querySelector("#iv-search").addEventListener("submit",e=>{
   e.preventDefault();start(e.target.elements.barcode.value);
   update("#iv-code");root.querySelector("#iv-code").select();
  });
  host.querySelector("#iv-waybill").addEventListener("submit",e=>{
   e.preventDefault();
   const o=PDA.orders.find(o=>matchesShipment(o,e.target.elements.number.value));
   e.target.querySelector("[role=status]").textContent=o?"":"일치하는 출고 건이 없습니다.";
   if(o)showWaybill(o);
  });
  host.addEventListener("click",e=>{
   const b=e.target.closest("button");if(!b)return;
   const d=b.dataset;
   if(d.ivPrint){showWaybill(PDA.getOrder(d.ivPrint));return;}
   if("ivExample" in d){start(d.ivExample);update("#iv-code");}
   else if(d.ivSku){
    Object.assign(model,{open:!model.open,selected:"",source:"",filter:"all"});
    update(model.open?".iv-ledger":"[data-iv-sku]",true);
   }
   else if(d.ivFilter){
    Object.assign(model,{selected:"",source:"",filter:d.ivFilter});
    update('[data-iv-filter][aria-pressed="true"]',true);
   }
   else if(d.ivRow||"ivClose" in d){
    const previous=model.source;
    const expand=d.ivRow&&model.selected!==d.ivRow;
    Object.assign(model,{selected:expand?d.ivRow:"",source:expand?d.ivKey:""});
    const back=previous?'[data-iv-key="'+previous+'"]':'.iv-ledger';
    update(expand?"#iv-detail":back,true,true);
   }
  });
 }
 return {view,bind,start,flow,lookup,movements,model};
})();
