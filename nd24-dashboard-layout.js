/* Notdienst24 – ausschließlich Darstellung. Keine Datenbank- oder Netzwerkzugriffe. */
(() => {
 'use strict';
 const byId=id=>document.getElementById(id);
 const states=new Map();
 const make=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n};
 function reset(scope){
  for(const key of states.keys())if(key.startsWith(scope+':'))states.delete(key);
 }
 function foldCard(card,{scope,id,open=false,preview='',status='',headers=[]}={}){
  if(!card||card.dataset.nd24Folded==='1')return card;
  const nodes=Array.from(card.children);
  const title=nodes.find(n=>n.tagName==='H3'||n.classList.contains('job-head')||n.classList.contains('nd24-c-heading'));
  const badge=nodes.find(n=>n.classList.contains('order-badge')||n.classList.contains('nd24-s-success')||n.classList.contains('nd24-s-warn'));
  const visible=new Set([title,badge,...headers].filter(n=>nodes.includes(n)));
  if(!title)return card; // no change to malformed/unexpected cards
  const details=make('details','nd24-fold'),summary=make('summary','nd24-fold-summary');
  const label=make('span','nd24-fold-label');
  const body=make('div','nd24-fold-body');
  if(badge&&badge!==title)label.append(badge);
  label.append(title);
  for(const node of headers)if(visible.has(node)&&node!==title&&node!==badge)label.append(node);
  if(status){const s=make('span','nd24-mini-status');s.textContent=status;label.append(s);}
  if(preview){const p=make('span','nd24-preview');p.textContent=String(preview);label.append(p);}
  const chevron=make('span','nd24-chevron');chevron.setAttribute('aria-hidden','true');
  summary.append(label,chevron);
  for(const n of nodes)if(!visible.has(n))body.append(n);
  details.append(summary,body);
  const key=id&&scope?scope+':'+id:null;
  details.open=key&&states.has(key)?states.get(key):!!open;
  if(key){
   // State persists through refresh, but never across logout. Detached cards cannot overwrite it.
   details.addEventListener('toggle',()=>{if(details.isConnected)states.set(key,details.open)});
  }
  card.dataset.nd24Folded='1';
  card.append(details);
  return card;
 }
 function count(id,value){
  const n=byId(id);if(!n)return;
  const good=Number.isInteger(value)&&value>=0;
  n.hidden=!good;
  if(good&&n.textContent!==String(value))n.textContent=String(value);
 }
 const tabs=['active','past','profile'];
 let customerTab='active';
 function customerSelect(name,focus=false){
  if(!tabs.includes(name))return;
  customerTab=name;
  for(const key of tabs){
   const b=byId('nd24CustomerTab-'+key),p=byId('nd24CustomerPane-'+key);
   if(!b||!p)continue;
   const selected=key===name;
   b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;p.hidden=!selected;
   if(selected&&focus)b.focus();
  }
 }
 function customerReset(){
  reset('customer');reset('stripe');reset('customer-complaint');
  customerSelect('active');
  count('nd24CustomerActiveCount',null);count('nd24CustomerPastCount',null);
 }
 const account=byId('account');
 if(account){
  for(const key of tabs){
   const b=byId('nd24CustomerTab-'+key);
   b.addEventListener('click',()=>customerSelect(key));
   b.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();
    const i=tabs.indexOf(key),next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
    customerSelect(tabs[next],true);
   });
  }
  account.addEventListener('click',e=>{
   const a=e.target.closest?.('a[href="#pastJobsHeading"]');
   if(a)customerSelect('past');
   const p=e.target.closest?.('[data-nd24-profile]');
   if(p){customerSelect('profile',true);byId('contactSettings').open=true;}
  });
 }
 // Counts for the partner show only actual rendered cards, never inferred paid/accepted states.
 if(byId('dashboardView')){
  const lists=['offerJobs','jobs','history','complaintOrders','nd24ComplaintPanel'];
  const size=id=>Array.from(byId(id)?.children||[]).filter(n=>n.classList.contains('job')).length;
  const refresh=()=>{
   count('nd24OfferCount',size('offerJobs')+size('jobs')||null);
   count('nd24OrderCount',size('history')+size('complaintOrders')||null);
   const alert=byId('nd24ComplaintAlert');
   if(alert)alert.hidden=!(size('complaintOrders')||byId('nd24ComplaintPanel')?.querySelector('.nd24-c-card'));
  };
  const observer=new MutationObserver(refresh);
  lists.forEach(id=>{const n=byId(id);if(n)observer.observe(n,{childList:true})});refresh();
 }
 window.ND24DashboardLayout={foldCard,reset,count,customerSelect,customerReset,
  customerCounts:(active,past)=>{count('nd24CustomerActiveCount',active);count('nd24CustomerPastCount',past)},
  customerTab:()=>customerTab};
})();
