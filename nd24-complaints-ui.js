if (!window.ND24_LOCAL_CONFIG?.ready) throw new Error('Online-Test-Konfiguration fehlt.');
/* Notdienst24 complaint dashboard: local sandbox only. Uses the caller's
   existing authenticated client; never stores keys or creates a session. */
(() => {
 'use strict';
 if(location.origin!=='https://hajdarovacdennis.github.io')return;
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const stamp=v=>{if(!v)return '–';const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}):'–'};
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
 const action=(text,fn,cls='nd24-c-btn')=>{const n=node('button',text,cls);n.type='button';n.addEventListener('click',fn);return n};
 const delay=()=>30000+Math.floor(Math.random()*5000);
 const safeId=x=>typeof x==='string'&&UUID.test(x);
 const msg=(root,text,cls='nd24-c-note')=>root.append(node('p',text,cls));
 const heading=(root,text)=>root.append(node('h3',text,'nd24-c-heading'));
 const card=(root,head)=>{const a=node('article',undefined,'nd24-c-card');heading(a,head);root.append(a);return a};
 async function bounded(items,fn){
  const out=[];let next=0;
  await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{
   while(next<items.length){const i=next++;try{out[i]=await fn(items[i])}catch{out[i]=null}}
  }));return out;
 }
 function makeRpc(client,onError){
  return async(name,args={})=>{
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
   try{
    const {data,error}=await client().rpc(name,args).abortSignal(ctrl.signal);
    if(error){onError?.(error);throw error}return data;
   }finally{clearTimeout(timer)}
  };
 }
 function setup(o){
  const root=document.getElementById(o.rootId||'nd24ComplaintPanel');
  if(!root||o.api!=='https://uuajrwzfqktrgxpwfuam.supabase.co')return null;
  let key=null,version=0,flight=null,last=0,writing=false,pending=false;
  root.hidden=true;
  const valid=(k,v)=>!!k&&key===k&&o.session()===k&&version===v;
  function reset(){
   version++;key=null;last=0;flight=null;writing=false;pending=false;root.hidden=true;root.replaceChildren();
   o.clear?.();
  }
  function align(){
   const k=o.session();
   if(k!==key){reset();key=k}
   return k;
  }
  function disable(){
   for(const b of root.querySelectorAll('button[data-write]'))b.disabled=true;
  }
  function showError(text){
   root.replaceChildren();root.hidden=false;heading(root,'Beschwerden');msg(root,text,'nd24-c-error');
  }
  async function refresh(force=false){
   const k=align();
   if(!k||document.hidden||writing||(!force&&Date.now()<last))return;
   if(flight){if(force)pending=true;return;}
   if(!force&&root.contains(document.activeElement)&&document.activeElement?.tagName==='TEXTAREA')return;
   const v=version,job={};flight=job;disable();
   try{
    const data=await o.read();
    if(valid(k,v)&&!pending){o.paint(root,data,{valid:()=>valid(k,v)&&!flight,write,refresh});last=Date.now()+delay()}
   }catch{
    if(valid(k,v)&&!pending){showError('Beschwerdestatus derzeit nicht verfügbar. Bitte aktualisieren.');last=Date.now()+45000;}
   }finally{if(flight===job){flight=null;if(pending){pending=false;void refresh(true)}}}
  }
  async function write(fn,button,errorTarget){
   const k=align(),v=version;
   if(!k||writing||flight||button.disabled)return false;
   writing=true;disable();
   if(errorTarget)errorTarget.textContent='';
   try{
    const result=await fn();
    if(!valid(k,v))return false;
    return result;
   }catch(e){
    if(valid(k,v)&&errorTarget)errorTarget.textContent=e?.message==='ND24_COMPLAINT_TOO_EARLY'
     ?'Die vereinbarte Ankunftszeit plus 60 Minuten ist noch nicht überschritten.'
     :'Vorgang konnte nicht bestätigt werden. Bitte aktualisieren und den Status prüfen.';
    return false;
   }finally{
    if(valid(k,v)){writing=false;last=0;button.disabled=false}
   }
  }
  return {root,refresh,reset,align};
 }
 function customer(o){
  let rows=[],sig='',requests=new Map();
  const c=setup({...o,clear:()=>{rows=[];sig='';requests.clear()},read:async()=>{
   const jobs=rows.filter(j=>safeId(j.id)&&j.status==='confirmed'&&j.bearbeitungsstatus!=='completed');
   const [cases,contexts]=await Promise.all([
    o.rpc('nd24_get_customer_complaints'),
    bounded(jobs,j=>o.rpc('nd24_customer_complaint_context',{p_job_id:j.id}))
   ]);
   if(!Array.isArray(cases))throw Error('response');
   return {jobs,contexts,cases:cases.filter(x=>x?.status==='open'&&safeId(x.job_id)),all:rows.slice()};
  },paint:(root,{jobs,contexts,cases,all},ctl)=>{
   root.replaceChildren();const active=new Map(jobs.map((j,i)=>[j.id,{j,ctx:contexts[i]}]));
   for(const report of cases)if(!active.has(report.job_id)){
    const j=all.find(x=>x.id===report.job_id);
    active.set(report.job_id,{j:j||{id:report.job_id},ctx:{reason:'COMPLAINT_OPEN',open_complaint_id:report.id}});
   }
   for(const {j,ctx} of active.values()){
    const open=cases.some(x=>x.job_id===j.id)||ctx?.reason==='COMPLAINT_OPEN';
    if(ctx?.reason==='NOT_PAID'||ctx?.reason==='JOB_COMPLETED'&&!open)continue;
    if(ctx&&!open&&!['TOO_EARLY',null].includes(ctx.reason))continue;
    const a=card(root,[j.gewerk||'Auftrag',j.partner_name].filter(Boolean).join(' · '));
    if(open){msg(a,'Beschwerde aufgenommen. Die Verwaltung klärt die Situation mit dem Partner.','nd24-c-warn');continue}
    if(!ctx){msg(a,'Meldestatus derzeit nicht verfügbar.','nd24-c-error');continue}
    msg(a,'Vereinbarte Ankunft: '+stamp(ctx.promised_arrival_at));
    const eligible=ctx.eligible===true&&ctx.reason===null;
    if(!eligible)msg(a,'Meldung möglich ab '+stamp(ctx.report_allowed_at)+' (60 Minuten Kulanz).');
    const status=node('p','', 'nd24-c-error');status.setAttribute('role','status');
    const b=action('Partner noch nicht vor Ort',async()=>{
     if(!ctl.valid()||b.disabled||!eligible||!confirm('Möchtest du der Verwaltung melden, dass der Partner noch nicht vor Ort ist?'))return;
     if(!requests.has(j.id))requests.set(j.id,crypto.randomUUID());
     const result=await ctl.write(()=>o.rpc('nd24_open_customer_complaint',{p_job_id:j.id,p_request_id:requests.get(j.id)}),b,status);
     if(!ctl.valid())return;
     if(result&&safeId(result.id)&&['open','resolved'].includes(result.status)){
      requests.delete(j.id);b.disabled=true;void ctl.refresh(true);
     }else if(result){status.textContent='Antwort unklar. Bitte aktualisieren.';b.disabled=true;void ctl.refresh(true);}
    });
    b.dataset.write='1';b.disabled=!eligible;a.append(b,status);
   }
   root.hidden=!root.children.length;
  }});
  if(!c)return null;
  function update(data){
   if(!c.align())return;
   const next=Array.isArray(data)?data:[],s=JSON.stringify(next.map(j=>[j.id,j.status,j.bearbeitungsstatus,j.partner_name]));
   rows=next;
   if(s!==sig){sig=s;void c.refresh(true)}else void c.refresh();
  }
  // Existing history polling continues; a timed read also notices the
  // grace-period boundary even if the order itself did not change.
  setInterval(()=>{if(o.session()&&!document.hidden)void c.refresh()},15000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&o.session())void c.refresh(true)});
  return {update,reset:c.reset,refresh:c.refresh};
 }
 function partner(o){
  const c=setup({...o,read:()=>o.rpc('nd24_get_partner_complaints'),paint:(root,rows)=>{
   if(!Array.isArray(rows))throw Error('response');
   root.replaceChildren();
   rows=rows.filter(x=>safeId(x.id)&&safeId(x.job_id));
   root.hidden=!rows.length;if(!rows.length)return;
   heading(root,'Kundenbeschwerden ('+rows.length+')');
   for(const x of rows){
    const a=card(root,'Kundenbeschwerde · '+stamp(x.opened_at));
    const j=o.job?.(x.job_id);
    if(j?.gewerk)msg(a,j.gewerk+' · '+(j.plz||''));
    if(j?.beschreibung)msg(a,j.beschreibung);
    msg(a,'Auftrags-ID: '+x.job_id);
    msg(a,x.message||'Eine Kundenbeschwerde liegt vor. Bitte kontaktiere die Verwaltung.','nd24-c-warn');
    msg(a,'Bitte erfülle die vereinbarten Vertragsbedingungen. Die Verwaltung klärt die Meldung.');
   }
  }});
  return c&&{refresh:c.refresh,reset:c.reset};
 }
 function admin(o){
  let filter='open',drafts=new Map();
  const c=setup({...o,clear:()=>{drafts.clear();filter='open'},
   read:async()=>{
    const rows=await o.rpc('nd24_admin_get_complaints',{p_status:filter});
    if(!Array.isArray(rows))throw Error('response');
    const details=await bounded(rows.filter(x=>safeId(x.id)),async x=>[x.id,await o.rpc('nd24_admin_get_completion_complaint_details_v1',{p_complaint_id:x.id})]);
    return {rows,details:new Map(details.filter(Boolean))};
   },paint:(root,{rows,details},ctl)=>{
    if(!Array.isArray(rows))throw Error('response');
    root.replaceChildren();root.hidden=false;
    const top=node('div',undefined,'nd24-c-top');heading(top,'Kundenbeschwerden');
    const select=node('select');select.setAttribute('aria-label','Beschwerdestatus');
    for(const [v,label] of [['open','Offene Beschwerden'],['resolved','Geklärte Beschwerden']]){
     const opt=node('option',label);opt.value=v;select.append(opt);
    }
    select.value=filter;select.addEventListener('change',()=>{filter=select.value;void ctl.refresh(true)});
    top.append(select,action('Aktualisieren',()=>ctl.refresh(true)));root.append(top);
    if(!rows.length){msg(root,filter==='open'?'Keine offenen Beschwerden.':'Keine geklärten Beschwerden.');return}
    for(const x of rows.filter(x=>safeId(x.id)&&safeId(x.job_id))){
     const a=card(root,x.partner_name||'Partnerbetrieb');
     const j=o.job?.(x.job_id);
     if(j?.beschreibung)msg(a,j.beschreibung);
     msg(a,'Auftrags-ID: '+x.job_id);
     const d=details.get(x.id),performance=['work_disputed','work_accepted_with_reservation'].includes(d?.reason);
     if(!d){msg(a,'Beschwerde-Details nicht geladen. Bitte aktualisieren.','nd24-c-error');continue;}
     if(performance){
      msg(a,d.reason==='work_accepted_with_reservation'?'Abnahme unter Mängelvorbehalt':'Beschwerde zur erbrachten Leistung','nd24-c-warn');
      msg(a,'Meldung: '+stamp(x.opened_at));
      if(d.customer_note)msg(a,d.customer_note);
      if(d.stripe_transfer_state==='succeeded')msg(a,'Der Betrag wurde bereits übertragen. Rückabwicklung separat prüfen.','nd24-c-warn');
     }else msg(a,'Ankunft zugesagt: '+stamp(x.promised_arrival_at)+' · Meldung: '+stamp(x.opened_at));
     if(x.status==='resolved'){msg(a,'Geklärt am '+stamp(x.resolved_at));msg(a,x.resolution_note||'');continue}
     if(d.stripe_transfer_state!=='succeeded')msg(a,'Noch nicht autorisierte Übertragungen werden bei offener Beschwerde gesperrt.','nd24-c-warn');
     const label=node('label','Dokumentation der Klärung');label.htmlFor='nd24-note-'+x.id;
     const note=node('textarea');note.id=label.htmlFor;note.rows=3;note.maxLength=1000;note.required=true;note.value=drafts.get(x.id)||'';
     note.addEventListener('input',()=>drafts.set(x.id,note.value));
     const status=node('p','','nd24-c-error');status.setAttribute('role','status');
     const b=action('Beschwerde als geklärt markieren',async()=>{
      if(!ctl.valid()||b.disabled)return;
      const val=note.value.trim().replace(/[\r\n\t]+/g,' ');if(!val||val.length>1000||/[\x00-\x1f\x7f]/.test(val)){
       status.textContent='Bitte dokumentiere die Klärung (maximal 1000 Zeichen).';note.focus();return;}
      if(!confirm(performance?'Beschwerde als geklärt markieren? Dadurch wird keine neue Zahlungsfreigabe erteilt.':'Beschwerde als geklärt markieren? Ein abgeschlossener, noch nicht versendeter Transfer kann dadurch wieder vorgemerkt werden.'))return;
      const result=await ctl.write(()=>o.rpc('nd24_admin_resolve_complaint',{p_complaint_id:x.id,p_note:val}),b,status);
      if(!ctl.valid())return;
      if(result?.status==='resolved'){drafts.delete(x.id);b.disabled=true;void ctl.refresh(true)}
      else if(result){status.textContent='Antwort unklar. Bitte aktualisieren.';b.disabled=true;void ctl.refresh(true)}
     });b.dataset.write='1';a.append(label,note,b,status);
    }
   }});
  return c&&{refresh:c.refresh,reset:c.reset};
 }
 window.ND24Complaints=Object.freeze({customer,partner,admin,makeRpc});
})();
