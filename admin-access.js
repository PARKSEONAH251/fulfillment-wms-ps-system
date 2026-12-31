"use strict";
const byId=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const msg=(text,error=false)=>{byId("staff-message").textContent=text;byId("staff-message").classList.toggle("error",error);};
async function api(options={}){const resp=await fetch("/api/admin/staff",{credentials:"same-origin",cache:"no-store",...options});const data=await resp.json();if(!resp.ok)throw Error(data.error||"요청 실패");return data;}
async function refresh(){
 try{
  const data=await api();
  byId("staff-list").innerHTML=data.staff.length?'<div class="table-scroll"><table class="staff-table"><thead><tr><th>직원</th><th>쿠코드</th><th>이메일</th><th>접근 상태</th><th>관리</th></tr></thead><tbody>'+data.staff.map(r=>'<tr><td>'+esc(r.display_name)+'</td><td><b>'+esc(r.cu_code||'미발급 · 재등록 필요')+'</b></td><td>'+esc(r.email)+'</td><td><span class="badge '+(r.active?"":"off")+'">'+(r.active?"승인":"중지")+'</span></td><td><button class="secondary" data-email="'+esc(r.email)+'" data-action="'+(r.active?"disable":"enable")+'">'+(r.active?"접근 중지":"다시 승인")+'</button></td></tr>').join("")+'</tbody></table></div>':'<p class="empty">등록된 직원이 없습니다.</p>';
  byId("staff-audit").innerHTML=data.audit.length?data.audit.map(r=>'<div class="audit-row">'+esc(r.occurred_at)+' UTC · '+esc({register:"등록",enable:"승인",disable:"중지"}[r.action])+' · '+esc(r.target_email)+'</div>').join(""):'<p class="empty">변경 이력이 없습니다.</p>';
 }catch(e){msg(e.message,true);}
}
async function update(body){const result=await api({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});msg(result.cuCode?"직원 등록 완료 · 쿠코드 "+result.cuCode:"변경 사항이 저장되었습니다.");await refresh();}
byId("staff-form").addEventListener("submit",async e=>{e.preventDefault();const b=e.target.querySelector("button");b.disabled=true;try{await update({action:"register",email:e.target.elements.email.value,name:e.target.elements.name.value});e.target.reset();}catch(err){msg(err.message,true);}finally{b.disabled=false;}});
byId("staff-list").addEventListener("click",async e=>{const b=e.target.closest("button[data-action]");if(!b)return;b.disabled=true;try{await update({action:b.dataset.action,email:b.dataset.email});}catch(err){msg(err.message,true);}finally{b.disabled=false;}});
byId("refresh-staff").addEventListener("click",refresh);refresh();
