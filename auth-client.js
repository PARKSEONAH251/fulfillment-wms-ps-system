"use strict";
(async()=>{
 if(location.protocol==="file:")return;
 try{
  const r=await fetch("/api/session",{credentials:"same-origin",cache:"no-store"});if(!r.ok||!r.headers.get("content-type")?.includes("application/json"))return;
  const user=await r.json(),bar=document.createElement("div");bar.className="session-bar";
  const identity=document.createElement("span");identity.textContent=user.display+(user.cuCode?" · "+user.cuCode:"")+" · "+(user.role==="admin"?"관리자":"승인 직원");bar.append(identity);
  for(const [name,url] of [["업무 포털","/"],...(user.role==="admin"?[["직원 접근 관리","/admin"]]:[]),["로그아웃","/signout-with-chatgpt?return_to=%2F"]]){const a=document.createElement("a");a.textContent=name;a.href=url;if(name==="로그아웃")a.target="_top";bar.append(a);}
  (document.querySelector(".top")||document.querySelector("#pda-session"))?.prepend(bar);
 }catch{}
})();
