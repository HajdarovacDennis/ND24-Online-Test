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
 const kindLabels={contact:'Kontakt / Klärung',rework_planned:'Nachbesserung geplant',rework_completed:'Nachbesserung ausgeführt',disputed:'Stellungnahme / Einwand',other:'Sonstige Stellungnahme'};
 const messageLabels={update:'Zwischenstand',resolution:'Klärungsergebnis'};
 const performanceReason=x=>['work_disputed','work_accepted_with_reservation'].includes(x);
 const textValue=v=>typeof v==='string'&&v.trim().length>0&&v.length<=1000;
 const cleanText=v=>v.trim().replace(/[\r\n\t]+/g,' ');
 const dateValue=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
 const dayLabel=v=>dateValue(v)?v.split('-').reverse().join('.'):'–';
 const todayBerlin=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const lastFollowupDay=()=>new Date(Date.parse(todayBerlin()+'T00:00:00Z')+365*86400000).toISOString().slice(0,10);
 const validStamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
 const validResponse=r=>r&&safeId(r.id)&&Number.isInteger(r.response_no)&&r.response_no>0&&r.response_no<=50&&Object.hasOwn(kindLabels,r.kind)&&textValue(r.statement)&&validStamp(r.created_at)&&(r.followup_on===null||dateValue(r.followup_on));
 const validMessage=m=>m&&safeId(m.id)&&safeId(m.response_id)&&Number.isInteger(m.message_no)&&m.message_no>0&&m.message_no<=100&&Object.hasOwn(messageLabels,m.kind)&&textValue(m.message)&&validStamp(m.created_at);
 const inOrder=(rows,validator,no)=>Array.isArray(rows)&&rows.every((r,i)=>validator(r)&&r[no]===i+1)&&new Set(rows.map(r=>r.id)).size===rows.length;
 const responseList=v=>inOrder(v,validResponse,'response_no');
 const messageList=v=>inOrder(v,validMessage,'message_no');
 function validAdminCommunication(d,id){
  return d&&d.id===id&&['open','resolved'].includes(d.status)&&responseList(d.responses)&&messageList(d.messages)&&typeof d.forwarded==='boolean'&&typeof d.final_feedback_published==='boolean'&&d.messages.every(m=>d.responses.some(r=>r.id===m.response_id))&&
   d.final_feedback_published===!!(d.responses.length&&d.messages.length&&d.messages.at(-1).kind==='resolution'&&d.messages.at(-1).response_id===d.responses.at(-1).id);
 }
 function choose(label,entries,value){
  const field=node('label',label,'nd24-c-field'),input=node('select');
  for(const [v,t] of entries){const opt=node('option',t);opt.value=v;input.append(opt)}
  input.value=value;field.append(input);return {field,input};
 }
 function inputNote(label,value){
  const field=node('label',label,'nd24-c-field'),input=node('textarea');input.rows=4;input.maxLength=1000;input.required=true;
  input.value=value||'';field.append(input);return {field,input};
 }
 function responseHistory(target,rows){
  if(!rows.length)return;
  const list=node('details',undefined,'nd24-c-history');list.append(node('summary','Partnerstellungnahmen ('+rows.length+')'));
  for(const r of rows){
   const item=node('div',undefined,'nd24-c-entry');
   msg(item,kindLabels[r.kind]+' · '+stamp(r.created_at),'nd24-c-entry-title');
   msg(item,r.statement);
   if(r.followup_on)msg(item,'Weiterer Termin (geplant): '+dayLabel(r.followup_on));
   list.append(item);
  }
  target.append(list);
 }
 function messageHistory(target,rows){
  if(!rows.length)return;
  const list=node('details',undefined,'nd24-c-history');list.append(node('summary','Für den Kunden freigegebene Mitteilungen ('+rows.length+')'));
  for(const m of rows){
   const item=node('div',undefined,'nd24-c-entry');
   msg(item,messageLabels[m.kind]+' · '+stamp(m.created_at),'nd24-c-entry-title');msg(item,m.message);
   list.append(item);
  }
  target.append(list);
 }
 // Idempotenz bleibt im Arbeitsspeicher der aktuellen Sitzung. Weder interne
 // Stellungnahmen noch Request-IDs werden in Browser-Speichern abgelegt.
 function requestFor(map,payload){
  const key=JSON.stringify(payload);
  if(!map.has(key))map.set(key,crypto.randomUUID());
  return {key,id:map.get(key)};
 }
 function acceptedWrite(res,no){
  return res&&safeId(res.id)&&validStamp(res.created_at)&&Number.isInteger(res[no])&&res[no]>0&&typeof res.duplicate==='boolean';
 }
 function errorText(e){
  switch(e?.message){
   case 'ND24_COMPLAINT_TOO_EARLY':return 'Die vereinbarte Ankunftszeit plus 60 Minuten ist noch nicht überschritten.';
   case 'ND24_COMPLAINT_FINAL_FEEDBACK_REQUIRED':return 'Bitte zuerst das Klärungsergebnis zur neuesten Partnerstellungnahme für den Kunden freigeben.';
   case 'ND24_COMPLAINT_LATEST_RESPONSE_REQUIRED':return 'Es gibt eine neuere Partnerstellungnahme. Bitte aktualisieren und erneut prüfen.';
   case 'ND24_COMPLAINT_ATOMIC_FINAL_REQUIRED':return 'Bitte den neuen gemeinsamen Abschluss verwenden.';
   case 'ND24_COMPLAINT_NOT_FORWARDED':return 'Die Verwaltung muss die Beschwerde zuerst weiterleiten.';
   case 'ND24_COMPLAINT_NOT_OPEN':return 'Die Beschwerde ist nicht mehr offen. Bitte aktualisieren.';
   case 'ND24_PARTNER_RESPONSE_INVALID':return 'Bitte Stellungnahme und gegebenenfalls den geplanten Termin prüfen.';
   default:return 'Vorgang konnte nicht bestätigt werden. Bitte aktualisieren und den Status prüfen. Bei erneutem Versuch mit unverändertem Inhalt wird dieselbe Vorgangs-ID verwendet.';
  }
 }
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
   if(!force&&root.contains(document.activeElement)&&['TEXTAREA','INPUT','SELECT'].includes(document.activeElement?.tagName))return;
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
   // Bestehende Sperren erhalten und nur waehrend eines Schreibvorgangs
   // alle weiteren Schreibbuttons deaktivieren.
   const prior=Array.from(root.querySelectorAll('button[data-write]'),b=>[b,b.disabled]);
   writing=true;disable();
   if(errorTarget)errorTarget.textContent='';
   try{
    const result=await fn();
    if(!valid(k,v))return false;
    return result;
   }catch(e){
    if(valid(k,v)&&errorTarget)errorTarget.textContent=errorText(e);
    return false;
   }finally{
    if(valid(k,v)){writing=false;last=0;for(const [b,wasDisabled] of prior)b.disabled=wasDisabled;button.disabled=false}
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
   for(const report of cases)if(!active.has(report.job_id)&&!o.completionOwner?.(report.job_id,report.id)){
    const j=all.find(x=>x.id===report.job_id);
    active.set(report.job_id,{j:j||{id:report.job_id},ctx:{reason:'COMPLAINT_OPEN',open_complaint_id:report.id}});
   }
   for(const {j,ctx} of active.values()){
    const open=cases.some(x=>x.job_id===j.id)||ctx?.reason==='COMPLAINT_OPEN';
    if(ctx?.reason==='NOT_PAID'||ctx?.reason==='JOB_COMPLETED'&&!open)continue;
    if(ctx&&!open&&!['TOO_EARLY',null].includes(ctx.reason))continue;
    const a=card(root,[j.gewerk||'Auftrag',j.partner_name].filter(Boolean).join(' · '));
    if(open){
     msg(a,'Beschwerde aufgenommen. Die Verwaltung klärt die Situation mit dem Partner.','nd24-c-warn');
     if(j.bearbeitungsstatus!=='completed'){
      const report=cases.find(x=>x.job_id===j.id);
      const communication=o.communication?.();
      const entry=report&&communication?.available?communication.rows.get(report.id):null;
      if(entry&&entry.job_id===j.id&&entry.status==='open'){
       if(entry.acknowledged_at)msg(a,'Partnerbetrieb hat die Beschwerde bestätigt. Die Verwaltung prüft die Rückmeldung.','nd24-c-ok');
       else msg(a,'Rückmeldung des Partnerbetriebs ausstehend.');
       messageHistory(a,entry.messages);
      }else if(communication&&!communication.available)msg(a,'Kundenmitteilungen derzeit nicht verfügbar.','nd24-c-error');
     }
     window.ND24DashboardLayout?.foldCard(a,{scope:'customer-complaint',id:j.id,open:false,status:'Beschwerde aufgenommen'});
     continue;
    }
    if(!ctx){msg(a,'Meldestatus derzeit nicht verfügbar.','nd24-c-error');window.ND24DashboardLayout?.foldCard(a,{scope:'customer-complaint',id:j.id,open:true,status:'Meldestatus prüfen'});continue}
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
    window.ND24DashboardLayout?.foldCard(a,{scope:'customer-complaint',id:j.id,open:false,status:eligible?'Meldung möglich':'Ankunft abwarten'});
   }
   root.hidden=!root.children.length;
  }});
  if(!c)return null;
  function update(data){
   if(!c.align())return;
   const next=Array.isArray(data)?data:[],s=JSON.stringify([next.map(j=>[j.id,j.status,j.bearbeitungsstatus,j.partner_name]),o.completionKey?.()||null]);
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
  const drafts=new Map(),requests=new Map();
  const c=setup({...o,clear:()=>{drafts.clear();requests.clear()},read:()=>o.rpc('nd24_get_partner_complaints_v2'),paint:(root,rows,ctl)=>{
   if(!Array.isArray(rows)||rows.some(x=>!x||!safeId(x.id)||!safeId(x.job_id)||x.status!=='open'||!validStamp(x.opened_at)||
     !['partner_not_arrived','work_disputed','work_accepted_with_reservation'].includes(x.reason)||
     (performanceReason(x.reason)&&!textValue(x.customer_note))||!responseList(x.responses)))throw Error('response');
   root.replaceChildren();
   root.hidden=!rows.length;if(!rows.length)return;
   heading(root,'Kundenbeschwerden ('+rows.length+')');
   for(const x of rows){
    const a=card(root,'Kundenbeschwerde · '+stamp(x.opened_at));
    const j=o.job?.(x.job_id);
    if(j?.gewerk)msg(a,j.gewerk+' · '+(j.plz||''));
    if(j?.beschreibung)msg(a,j.beschreibung);
    msg(a,'Auftrags-ID: '+x.job_id);
    msg(a,x.reason==='work_accepted_with_reservation'?'Abnahme unter Mängelvorbehalt':x.reason==='work_disputed'?'Beschwerde zur erbrachten Leistung':'Kunde meldet: Partner noch nicht vor Ort','nd24-c-warn');
    if(x.customer_note){msg(a,'Beanstandung des Kunden','nd24-c-entry-title');msg(a,x.customer_note);}
    if(x.responses.length){
     msg(a,'Beschwerde bestätigt am '+stamp(x.responses[0].created_at)+' · '+x.responses.length+' Stellungnahme(n) gespeichert. Die Verwaltung prüft die Rückmeldung.','nd24-c-ok');
     responseHistory(a,x.responses);
    }else msg(a,'Deine Rückmeldung wird benötigt. Bitte bestätige die Beschwerde und erläutere, wie du die Situation klären wirst.','nd24-c-warn');
    const draft=drafts.get(x.id)||{kind:'',note:'',followup:''};
    drafts.set(x.id,draft);
    const category=choose('Aktueller Stand',[['','Bitte auswählen'],...Object.entries(kindLabels)],draft.kind);
    const note=inputNote('Stellungnahme / vereinbarte Maßnahmen (max. 1000 Zeichen)',draft.note);
    const dateField=node('label','Weiterer Termin (optional)','nd24-c-field'),follow=node('input');follow.type='date';follow.min=todayBerlin();follow.max=lastFollowupDay();follow.value=draft.followup||'';dateField.append(follow);
    const dateKinds=['contact','rework_planned'];
    function syncKind(){
     dateField.hidden=!dateKinds.includes(category.input.value);follow.disabled=dateField.hidden;
     if(dateField.hidden){follow.value='';draft.followup=''}
    }
    category.input.addEventListener('change',()=>{draft.kind=category.input.value;syncKind()});
    note.input.addEventListener('input',()=>{draft.note=note.input.value});
    follow.addEventListener('input',()=>{draft.followup=follow.value});
    syncKind();
    const status=node('p','','nd24-c-error');status.setAttribute('role','status');
    const b=action(x.responses.length?'Weitere Stellungnahme senden':'Beschwerde bestätigen und Stellungnahme senden',async()=>{
     if(!ctl.valid()||b.disabled)return;
     const kind=category.input.value,val=cleanText(note.input.value),on=dateKinds.includes(kind)&&follow.value?follow.value:null;
     if(!Object.hasOwn(kindLabels,kind)||!textValue(val)||/[\x00-\x1f\x7f]/.test(val)||(on&&(!dateValue(on)||on<todayBerlin()||on>lastFollowupDay()))){
      status.textContent='Bitte wähle den aktuellen Stand und ergänze eine gültige Stellungnahme bzw. einen geplanten Termin.';return;
     }
     if(!confirm('Stellungnahme verbindlich an die Verwaltung senden? Sie wird gespeichert. Dies beendet die Beschwerde nicht und gibt keine Zahlung frei.'))return;
     const payload={p_complaint_id:x.id,p_kind:kind,p_statement:val,p_followup_on:on};
     const req=requestFor(requests,payload);
     category.input.disabled=true;note.input.disabled=true;follow.disabled=true;
     let result;
     try{result=await ctl.write(()=>o.rpc('nd24_submit_complaint_partner_response_v1',{...payload,p_request_id:req.id}),b,status);}
     finally{category.input.disabled=false;note.input.disabled=false;syncKind();}
     if(!ctl.valid())return;
     if(acceptedWrite(result,'response_no')){
      requests.delete(req.key);drafts.delete(x.id);b.disabled=true;status.textContent='Stellungnahme gespeichert. Status wird aktualisiert.';void ctl.refresh(true);
     }else if(result){status.textContent='Antwort unklar. Bitte aktualisieren und die gespeicherten Stellungnahmen prüfen.';void ctl.refresh(true);}
    });
    b.dataset.write='1';
    a.append(category.field,note.field,dateField,b,status);
    msg(a,'Die Verwaltung prüft die Meldung. Die Stellungnahme allein beendet die Beschwerde nicht.');
    window.ND24DashboardLayout?.foldCard(a,{scope:'partner',id:'response:'+x.id,open:x===rows[0],preview:j?.beschreibung||'',status:x.responses.length?'Stellungnahme gesendet':'Deine Rückmeldung ist erforderlich'});
   }
  }});
  return c&&{refresh:c.refresh,reset:c.reset};
 }
 function admin(o){
  let filter='open';
  const drafts=new Map(),publishingDrafts=new Map(),requests=new Map();
  const c=setup({...o,clear:()=>{drafts.clear();publishingDrafts.clear();requests.clear();filter='open'},
   read:async()=>{
    const rows=await o.rpc('nd24_admin_get_complaints',{p_status:filter});
    if(!Array.isArray(rows))throw Error('response');
    const details=await bounded(rows.filter(x=>safeId(x.id)),async x=>{
     const [d,comm]=await Promise.all([
      o.rpc('nd24_admin_get_completion_complaint_details_v1',{p_complaint_id:x.id}).catch(()=>null),
      o.rpc('nd24_admin_get_complaint_communication_v1',{p_complaint_id:x.id}).catch(()=>null)
     ]);
     return [x.id,{d,comm}];
    });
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
    const jobGroups=new Map();
    for(const x of rows.filter(x=>safeId(x.id)&&safeId(x.job_id))){
     let group=jobGroups.get(x.job_id);
     if(!group){group=node('section',undefined,'nd24-c-job-group');heading(group,(o.job?.(x.job_id)?.beschreibung||'Auftrag')+' · '+(x.partner_name||'Partnerbetrieb'));msg(group,'Auftrags-ID: '+x.job_id);root.append(group);jobGroups.set(x.job_id,group);}
     const a=card(group,'Beschwerde · '+stamp(x.opened_at));
     const j=o.job?.(x.job_id);
     if(j?.beschreibung)msg(a,j.beschreibung);
     msg(a,'Auftrags-ID: '+x.job_id);
     const entry=details.get(x.id),d=entry?.d,comm=entry?.comm;
     const performance=performanceReason(d?.reason);
     if(!d||d.id!==x.id||d.status!==x.status){msg(a,'Beschwerde-Details nicht eindeutig geladen. Bitte aktualisieren.','nd24-c-error');continue;}
     if(performance){
      msg(a,d.reason==='work_accepted_with_reservation'?'Abnahme unter Mängelvorbehalt':'Beschwerde zur erbrachten Leistung','nd24-c-warn');
      msg(a,'Meldung: '+stamp(x.opened_at));
      if(d.customer_note){msg(a,'Beanstandung des Kunden','nd24-c-entry-title');msg(a,d.customer_note);}
      if(d.stripe_transfer_state==='succeeded')msg(a,'Der Betrag wurde bereits übertragen. Rückabwicklung separat prüfen.','nd24-c-warn');
     }else msg(a,'Ankunft zugesagt: '+stamp(x.promised_arrival_at)+' · Meldung: '+stamp(x.opened_at));
     const commOK=validAdminCommunication(comm,x.id)&&comm.status===x.status&&comm.reason===d.reason;
     const responses=commOK?comm.responses:[],messages=commOK?comm.messages:[];
     if(!commOK)msg(a,'Stellungnahmen und Kundenmitteilungen konnten nicht sicher geladen werden. Bitte aktualisieren.','nd24-c-error');
     else{
      if(responses.length){msg(a,'Partner hat die Beschwerde am '+stamp(responses[0].created_at)+' bestätigt.','nd24-c-ok');responseHistory(a,responses);}
      else if(x.status==='open')msg(a,comm.forwarded?'Rückmeldung des Partners ausstehend.':'Neue Beschwerde – Weiterleitung erforderlich.','nd24-c-warn');
      messageHistory(a,messages);
     }
     if(x.status==='resolved'){msg(a,'Geklärt am '+stamp(x.resolved_at),'nd24-c-ok');if(x.resolution_note){msg(a,'Interne Dokumentation','nd24-c-entry-title');msg(a,x.resolution_note);}continue}
     if(d.stripe_transfer_state!=='succeeded')msg(a,'Noch nicht autorisierte Übertragungen werden bei offener Beschwerde gesperrt.','nd24-c-warn');

     if(performance){
      const status=node('p','','nd24-c-error');status.setAttribute('role','status');
      if(!commOK){msg(a,'Kein Abschluss ohne verifizierten Kommunikationsstatus.','nd24-c-warn');continue}
      if(!comm.forwarded){
       const b=action('Beschwerde an Partner weiterleiten',async()=>{
        if(!ctl.valid()||b.disabled||!confirm('Die ursprüngliche Kundenmeldung an den zuständigen Partner weiterleiten? Die Zahlungsfreigabe bleibt gesperrt.'))return;
        const payload={p_complaint_id:x.id};const req=requestFor(requests,payload);
        const result=await ctl.write(()=>o.rpc('nd24_admin_forward_complaint_v2',{...payload,p_request_id:req.id}),b,status);
        if(!ctl.valid())return;
        if(result?.id===x.id&&result.forwarded===true){requests.delete(req.key);b.disabled=true;void ctl.refresh(true)}
        else if(result){status.textContent='Antwort unklar. Bitte aktualisieren.';void ctl.refresh(true)}
       });b.dataset.write='1';a.append(b,status);continue;
      }
      if(!responses.length){msg(a,'Abschluss gesperrt: Partnerstellungnahme steht aus.','nd24-c-warn');continue}
      const latest=responses.at(-1),oldDraft=publishingDrafts.get(x.id);
      const draft=oldDraft&&oldDraft.responseId===latest.id?oldDraft:{responseId:latest.id,note:latest.statement};
      publishingDrafts.set(x.id,draft);
      const pub=node('div',undefined,'nd24-c-history');heading(pub,'Geprüfte Rückmeldung für den Kunden');
      if(oldDraft&&oldDraft.responseId!==latest.id)msg(pub,'Neuere Stellungnahme eingegangen. Bitte neu prüfen.','nd24-c-warn');
      msg(pub,'Originalstellungnahme · '+stamp(latest.created_at),'nd24-c-entry-title');msg(pub,latest.statement);
      if(latest.followup_on)msg(pub,'Geplanter Termin: '+dayLabel(latest.followup_on));
      const note=inputNote('Partner hat zurückgemeldet: (für Kunden sichtbar, keine unbestätigten Angaben ergänzen)',draft.note);
      const internal=inputNote('Interne Dokumentation der Klärung (nur Verwaltung)',drafts.get(x.id)||'');internal.input.rows=3;
      note.input.addEventListener('input',()=>{draft.note=note.input.value;verified.checked=false});
      internal.input.addEventListener('input',()=>drafts.set(x.id,internal.input.value));
      const checkLabel=node('label',undefined,'nd24-c-check'),verified=node('input');verified.type='checkbox';
      checkLabel.append(verified,node('span','Ich bestätige, dass die Kundenmitteilung inhaltlich der Partnerstellungnahme entspricht. Die handwerkliche Leistung wird dadurch nicht bestätigt.'));
      const update=action('Zwischenstand an Kunden senden',async()=>submit(false,update));
      const finish=action('Klärung abschließen und Kundenentscheidung anfordern',async()=>submit(true,finish),'nd24-c-btn nd24-c-primary');
      async function submit(final,button){
       if(!ctl.valid()||button.disabled)return;
       const val=cleanText(note.input.value),inner=cleanText(internal.input.value);
       if(!verified.checked||!textValue(val)||/[\x00-\x1f\x7f]/.test(val)||(final&&(!textValue(inner)||/[\x00-\x1f\x7f]/.test(inner)))){
        status.textContent='Bitte Rückmeldung prüfen und bestätigen'+(final?' sowie die Klärung intern dokumentieren.':'.');return;
       }
       if(!confirm(final?'Klärung abschließen und Kundenentscheidung anfordern? Die interne Zahlungsfreigabe bleibt gesperrt.':'Geprüften Zwischenstand senden? Die Beschwerde bleibt offen.'))return;
       const payload={p_complaint_id:x.id,p_response_id:latest.id,p_message:val,...(final?{p_note:inner,p_verified:true}:{p_kind:'update'})};
       const req=requestFor(requests,payload);
       note.input.disabled=true;internal.input.disabled=true;verified.disabled=true;
       let result;
       try{result=await ctl.write(()=>o.rpc(final?'nd24_admin_finalize_complaint_v2':'nd24_admin_publish_complaint_message_v1',{...payload,p_request_id:req.id}),button,status);}
       finally{note.input.disabled=false;internal.input.disabled=false;verified.disabled=false;}
       if(!ctl.valid())return;
       if(final?(result?.id===x.id&&result.status==='resolved'&&safeId(result.message_id)):acceptedWrite(result,'message_no')){
        requests.delete(req.key);publishingDrafts.delete(x.id);if(final)drafts.delete(x.id);button.disabled=true;void ctl.refresh(true);
       }else if(result){status.textContent='Antwort unklar. Bitte aktualisieren.';void ctl.refresh(true);}
      }
      update.dataset.write='1';finish.dataset.write='1';
      pub.append(note.field,checkLabel,update,internal.field,finish,status);a.append(pub);
      continue;
     }
     if(commOK&&responses.length){
      const latest=responses.at(-1);
      const oldDraft=publishingDrafts.get(x.id);
      // Ein Entwurf zur vorherigen Stellungnahme darf nicht stillschweigend
      // auf die neuere Stellungnahme angewendet werden.
      const draft=oldDraft&&oldDraft.responseId===latest.id?oldDraft:{responseId:latest.id,kind:'',note:oldDraft?.note||''};
      publishingDrafts.set(x.id,draft);
      const pub=node('div',undefined,'nd24-c-history');heading(pub,'Geprüfte Rückmeldung für den Kunden');
      if(oldDraft&&oldDraft.responseId!==latest.id)msg(pub,'Eine neuere Partnerstellungnahme ist eingegangen. Dein bisheriger Entwurf bleibt erhalten. Bitte prüfe ihn neu und wähle die Art der Mitteilung erneut.','nd24-c-warn');
      msg(pub,'Bezieht sich auf Stellungnahme '+latest.response_no+' vom '+stamp(latest.created_at));
      const kind=choose('Art der Mitteilung',[['','Bitte auswählen'],...Object.entries(messageLabels)],draft.kind);
      const note=inputNote('Für den Kunden sichtbarer Text (max. 1000 Zeichen)',draft.note);
      kind.input.addEventListener('change',()=>{draft.kind=kind.input.value;});
      note.input.addEventListener('input',()=>{draft.note=note.input.value;});
      const status=node('p','','nd24-c-error');status.setAttribute('role','status');
      const b=action('Geprüfte Rückmeldung für Kunden freigeben',async()=>{
       if(!ctl.valid()||b.disabled)return;
       const val=cleanText(note.input.value),v=kind.input.value;
       if(!Object.hasOwn(messageLabels,v)||!textValue(val)||/[\x00-\x1f\x7f]/.test(val)){
        status.textContent='Bitte Art und freizugebenden Text auswählen bzw. eingeben.';return;
       }
       if(!confirm('Diesen Text als '+messageLabels[v]+' für den Kunden sichtbar speichern? Dadurch wird weder die Beschwerde geschlossen noch die Zahlung freigegeben.'))return;
       const payload={p_complaint_id:x.id,p_response_id:latest.id,p_kind:v,p_message:val};
       const req=requestFor(requests,payload);
       kind.input.disabled=true;note.input.disabled=true;
       let result;
       try{result=await ctl.write(()=>o.rpc('nd24_admin_publish_complaint_message_v1',{...payload,p_request_id:req.id}),b,status);}
       finally{kind.input.disabled=false;note.input.disabled=false;}
       if(!ctl.valid())return;
       if(acceptedWrite(result,'message_no')){
        requests.delete(req.key);publishingDrafts.delete(x.id);b.disabled=true;status.textContent='Kundenmitteilung gespeichert. Status wird aktualisiert.';void ctl.refresh(true);
       }else if(result){status.textContent='Antwort unklar. Bitte aktualisieren und prüfen.';void ctl.refresh(true);}
      });
      b.dataset.write='1';pub.append(kind.field,note.field,b,status);a.append(pub);
     }
     const canResolve=!performance||(commOK&&comm.final_feedback_published===true);
     if(performance)msg(a,canResolve?'Klärungsergebnis zur neuesten Stellungnahme ist für den Kunden freigegeben.':'Abschluss gesperrt: Erst Partnerstellungnahme prüfen und das Klärungsergebnis für den Kunden freigeben.',canResolve?'nd24-c-ok':'nd24-c-warn');
     const note=inputNote('Interne Dokumentation der Klärung',drafts.get(x.id)||'');note.input.rows=3;
     note.input.addEventListener('input',()=>drafts.set(x.id,note.input.value));
     const status=node('p','','nd24-c-error');status.setAttribute('role','status');
     const b=action('Beschwerde als geklärt markieren',async()=>{
      if(!ctl.valid()||b.disabled||!canResolve)return;
      const val=cleanText(note.input.value);
      if(!textValue(val)||/[\x00-\x1f\x7f]/.test(val)){
       status.textContent='Bitte dokumentiere die Klärung (maximal 1000 Zeichen).';note.input.focus();return;}
      if(!confirm(performance?'Beschwerde als geklärt markieren? Der Kunde entscheidet erneut über die Abnahme. Dadurch wird keine neue Zahlungsfreigabe erteilt.':'Beschwerde als geklärt markieren? Ein abgeschlossener, noch nicht versendeter Transfer kann dadurch wieder vorgemerkt werden.'))return;
      const result=await ctl.write(()=>o.rpc('nd24_admin_resolve_complaint',{p_complaint_id:x.id,p_note:val}),b,status);
      if(!ctl.valid())return;
      if(result?.status==='resolved'){drafts.delete(x.id);publishingDrafts.delete(x.id);b.disabled=true;void ctl.refresh(true)}
      else if(result){status.textContent='Antwort unklar. Bitte aktualisieren.';b.disabled=true;void ctl.refresh(true)}
     });b.dataset.write='1';b.disabled=!canResolve;a.append(note.field,b,status);
    }
   }});
  return c&&{refresh:c.refresh,reset:c.reset};
 }
 window.ND24Complaints=Object.freeze({customer,partner,admin,makeRpc});
})();
