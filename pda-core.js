// PDA workflow for shipment-level holds, with individual item resolution.
const PDA = (() => {
  const key = "wms-plus-pda-v1";
  const statuses={OPEN:"출고중단",WORKING:"PS 처리 중",DONE:"모의 처리완료",NORMAL:"정상 주문"};
  const lines=packingZones.flatMap(z=>z.rebin?rebinLines.map(l=>z.id+"-"+l):[z.id]);
  const demoCases=records.filter(r=>r.status==="HOLD").map(r=>{
    const n=Number(r.id.split("-")[1]),v=r.events.find(e=>e.stage==="VERIFY"&&e.status==="FAIL");
    return {...r,holdTime:v.time,verifier:v.cuCode||v.worker,location:"PS-"+r.zone.slice(-1)+"-"+String(n%4+1).padStart(2,"0"),priority:n%4===0?"우선":"일반"};
  });
  const orders=deliveryOrders.map(o=>({...o,holds:demoCases.filter(r=>r.orderId===o.id)}));
  const affectedOrders=orders.filter(o=>o.holds.length).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  const getOrder=id=>orders.find(o=>o.id===id);
  function load(store){try{const v=JSON.parse(store.getItem(key)||"{}");return v&&typeof v==="object"&&!Array.isArray(v)?v:{};}catch{return {};}}
  function save(store,data){try{store.setItem(key,JSON.stringify(data));return true;}catch{return false;}}
  function getStatus(data,id){return ["OPEN","WORKING","DONE"].includes(data[id]?.status)?data[id].status:"OPEN";}
  function orderStatus(data,o){
    if(!o.holds.length)return "NORMAL";
    const state=o.holds.map(r=>getStatus(data,r.id));
    if(state.every(s=>s==="DONE"))return "DONE";
    if(state.some(s=>s!=="OPEN"))return "WORKING";
    return "OPEN";
  }
  function orderMatches(o,q){return [o.id,o.tracking,o.shipmentNo||"",o.legacyTracking,o.destination,o.service,o.line,o.legacyLine,packZoneLabel(o.packZone),o.rebinLine||""].some(v=>v.toLowerCase().includes(q))||o.items.some(r=>[r.id,r.name,r.sku,r.barcode,r.outSku,...toteSearchValues(r.tote,r.toteLegacy)].some(v=>v.toLowerCase().includes(q)));}
  function filter(data,{line="all",zone="all",bank="all",view="active",query=""}={}){
    const q=query.trim().toLowerCase();
    return affectedOrders.filter(o=>(zone==="all"||o.packZone===zone)&&(bank==="all"||o.rebinLine?.startsWith(bank))&&(line==="all"||o.line===line||o.legacyLine===line)&&(view==="all"||(view==="active"?orderStatus(data,o)!=="DONE":orderStatus(data,o)==="DONE"))&&(!q||orderMatches(o,q)));
  }
  function findTotes(query=""){
    const q=query.trim().toLowerCase();return toteGroups.filter(t=>!q||toteIdMatches(t.id,t.legacy,q)||t.picker.toLowerCase()===q||t.pickerCu.toLowerCase()===q||t.physicalTote.toLowerCase()===q);
  }
  function transition(data,id,action,{actor="DEMO-PS-01",note="",scan="",checked=false,now=new Date().toISOString()}={}){
    const item=demoCases.find(r=>r.id===id);if(!item)throw Error("직접 중단된 상품만 PS 처리할 수 있습니다.");
    const current=getStatus(data,id),old=data[id]||{status:"OPEN",history:[]};let next;
    if(action==="start"&&current==="OPEN")next="WORKING";
    else if(action==="note"&&current==="WORKING"){if(!note.trim())throw Error("메모를 입력하세요.");next="WORKING";}
    else if(action==="complete"&&current==="WORKING"){
      if(scan.trim()!==item.barcode||!checked||!note.trim())throw Error("상품 바코드 일치, 재검증 확인, 처리 메모가 필요합니다.");
      next="DONE";
    }else throw Error("현재 상태에서 가능한 처리 작업이 아닙니다.");
    return {...data,[id]:{status:next,history:[...(old.history||[]),{action,actor,note:note.trim().slice(0,500),time:now}]}};
  }
  function history(data){return demoCases.flatMap(r=>(data[r.id]?.history||[]).map(e=>({...e,id:r.id,name:r.name,line:r.line,orderId:r.orderId,tracking:r.tracking}))).sort((a,b)=>b.time.localeCompare(a.time));}
  function packingCounts(data){
    const counts=packingZones.map(z=>({ ...z,active:0,received:0,lines:z.rebin?rebinLines.map(l=>({id:l,line:z.id+"-"+l,active:0,received:0})):[] }));
    for(const o of orders){
      const z=counts.find(z=>z.id===o.packZone);if(!z)continue;
      // Synthetic rebin receipt: at least one item has reached the verification stage.
      const received=o.items.some(r=>r.status!=="PLANNED"&&r.events.some(e=>e.stage==="VERIFY"&&e.status!=="PENDING"));
      const active=o.holds.length>0&&orderStatus(data,o)!=="DONE";
      const l=z.lines.find(l=>l.id===o.rebinLine);
      if(active){z.active++;if(l)l.active++;}
      if(received){z.received++;if(l)l.received++;}
    }
    return counts;
  }
  return {key,statuses,lines,packingCounts,demoCases,orders,affectedOrders,getOrder,load,save,getStatus,orderStatus,filter,findTotes,transition,history};
})();
