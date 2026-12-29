if (!window.ND24_LOCAL_CONFIG?.ready) throw new Error('Online-Test-Konfiguration fehlt.');
/* Notdienst24 – E-Mail-Beschwerdeverwaltung, ausschließlich lokal.
   Internal review only, existing admin session, no financial or email writes. */
(() => {
 'use strict';
 if(location.origin!=='https://hajdarovacdennis.github.io')return;
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const safeId=x=>typeof x==='string'&&UUID.test(x);
 const node=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n};
 const time=v=>{if(!v)return '–';const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}):'–'};
 const kind={questionnaire:'Fragebogen',technical_referral:'Technische Rückmeldung',manual_ack:'Bestätigung zur Prüfung'};
 const states={manual_review:['Prüfung erforderlich','pending'],technical_referred:['An Betrieb verwiesen','approved'],awaiting_reply:['Wartet auf Antwort','progress']};
 const label=(p,k,v)=>{const row=node('div',undefined,'nd24-e-field');row.append(node('dt',k),node('dd',v==null||v===''?'–':v));p.append(row)};
 const badge=(text,cls)=>node('span',text,'badge'+(cls?' '+cls:''));
 const button=(text,fn)=>{const b=node('button',text);b.type='button';b.addEventListener('click',fn);return b};
 const yes=v=>v===true?'Ja':v===false?'Nein':'Noch unbeantwortet';
 function deliveryState(x){
  if(x.result==='sent')return ['Vom Test-Maildienst angenommen','approved'];
  if(x.result==='uncertain')return ['Versand unklar · Prüfung','suspended'];
  if(x.result==='not_sent')return ['Nicht versendet · Prüfung','pending'];
  if(x.state==='cancelled')return ['Nicht mehr benötigt',''];
  if(x.manual_review===true)return ['Versand prüfen','pending'];
  if(x.result==='claimed')return ['Versand läuft','progress'];
  if(x.result==='unclaimed'&&x.state==='pending')return ['Vorgemerkt','pending'];
  return ['Status unbekannt','unknown'];
 }
 function caseState(c){
  if(c.reviewed===true)return ['Intern geprüft','approved'];
  if(c.review_required===true&&c.unverified_followups>0)return ['Nachträge prüfen','pending'];
  if(c.status==='awaiting_reply'&&c.reply_expired===true)return ['Antwortcode abgelaufen · prüfen','pending'];
  return states[c.status]||['Status unbekannt','unknown'];
 }
 function validate(cases,delivery){
  if(!Array.isArray(cases)||!Array.isArray(delivery)||cases.length>100||delivery.length>100)throw Error('response');
  const ids=new Set(),messages=new Set();
  for(const c of cases){
   if(!c||!safeId(c.id)||!safeId(c.job_id)||ids.has(c.id)||!Object.hasOwn(states,c.status))throw Error('case');
   if(!Number.isSafeInteger(c.message_count)||c.message_count<1||!Number.isSafeInteger(c.unverified_followups)||c.unverified_followups<0||c.unverified_followups>c.message_count||typeof c.reviewed!=='boolean'||typeof c.review_required!=='boolean'||(c.reviewed&&c.review_required))throw Error('review state');
   ids.add(c.id);
  }
  for(const d of delivery){
   if(!d||!safeId(d.id)||!safeId(d.case_id)||messages.has(d.id)||!Object.hasOwn(kind,d.kind))throw Error('delivery');
   messages.add(d.id);
  }
 }
 function create(o){
  const root=document.getElementById('nd24EmailComplaintPanel');
  if(!root||o.api!=='https://uuajrwzfqktrgxpwfuam.supabase.co'||typeof o.session!=='function'||typeof o.client!=='function')return null;
  let key=null,version=0,flight=null,last=0,cache=null,signature='',filter='all';
  const opened=new Map(),drafts=new Map(),followups=new Map();
  let work=null,notice='',renderSerial=0;
  root.hidden=true;
  const current=(k,v)=>!!k&&key===k&&o.session()===k&&version===v;
  function reset(){
   version++;renderSerial++;work?.abort();work=null;notice='';drafts.clear();followups.clear();flight?.abort();flight=null;key=null;last=0;cache=null;signature='';filter='all';opened.clear();
   root.hidden=true;root.replaceChildren();
  }
  function align(){
   const k=o.session();if(k!==key){reset();key=k}return k;
  }
  function top(counts){
   const bar=node('div',undefined,'section-title nd24-e-heading');bar.append(node('h2','E-Mail-Beschwerden'));
   const actions=node('div',undefined,'toolbar');
   const select=node('select');select.id='nd24EmailComplaintFilter';select.setAttribute('aria-label','E-Mail-Beschwerden filtern');
   for(const [v,t] of [['all','Alle Vorgänge'],['required','Prüfung erforderlich'],['reviewed','Intern geprüft'],['manual_review','Vermittlungsbeschwerde'],['awaiting_reply','Wartet auf Antwort'],['technical_referred','An Betrieb verwiesen']]){
    const opt=node('option',t+(counts?' ('+counts[v]+')':''));opt.value=v;select.append(opt);
   }
   select.value=filter;select.disabled=!counts||!!work;select.addEventListener('change',()=>{if(!align()||!cache)return;filter=select.value;paint();document.getElementById('nd24EmailComplaintFilter')?.focus()});
   const refreshButton=button('Aktualisieren',()=>refresh(true));refreshButton.id='nd24EmailComplaintRefresh';refreshButton.disabled=!!flight||!!work;
   actions.append(select,refreshButton);bar.append(actions);return bar;
  }
  function renderError(){
   cache=null;signature='';renderSerial++;root.replaceChildren(top(null));const e=node('p','E-Mail-Beschwerden derzeit nicht abrufbar. Bitte erneut aktualisieren.','message error');e.setAttribute('role','status');root.append(e);if(notice)root.append(node('p',notice,'nd24-e-attention'));root.hidden=false;
  }
  const priority=c=>c.review_required?0:c.reviewed?3:c.status==='awaiting_reply'?1:2;
  const matches=(c,f)=>f==='all'||(f==='required'?c.review_required:f==='reviewed'?c.reviewed:c.status===f);
  function draft(c){
   let d=drafts.get(c.id);
   if(!d||d.count!==c.message_count){d={count:c.message_count,note:'',request:null};drafts.set(c.id,d)}
   return d;
  }
  function followupState(c){
   let f=followups.get(c.id);
   if(!f||f.count!==c.message_count){f={count:c.message_count,items:[]};followups.set(c.id,f)}
   return f;
  }
  async function rpc(name,args,signal){
   if(!['nd24_admin_email_complaints','nd24_admin_email_delivery','nd24_admin_email_followups','nd24_admin_review_email_complaint'].includes(name))throw Error('rpc');
   const {data,error}=await o.client().rpc(name,args).abortSignal(signal);
   if(error)throw error;
   return data;
  }
  // Serialize actions; neither a refresh nor an additional review may overlap.
  async function action(c,task){
   const k=align();if(!k||work||flight||!cache||!cache.cases.some(x=>x.id===c.id&&x.message_count===c.message_count))return;
   const v=version,ctrl=new AbortController();work=ctrl;
   const alive=()=>current(k,v)&&work===ctrl;
   const timer=setTimeout(()=>ctrl.abort(),12000);
   notice='';paint();
   try{await task(ctrl.signal,alive)}catch{if(alive())notice='Aktion nicht eindeutig abgeschlossen. Bitte Status aktualisieren.'}
   finally{clearTimeout(timer);if(alive()){work=null;signature='';await refresh(true)}}
  }
  function showFollowups(c,detail){
   if(c.unverified_followups===0)return;
   const f=followupState(c);
   detail.append(node('h4','Unbestätigte Nachträge ('+c.unverified_followups+')'),node('p','Absender und Inhalte dieser Nachträge sind nicht verifiziert.','nd24-e-attention'));
   for(const item of f.items){
    const row=node('div',undefined,'nd24-e-followup');
    row.append(node('div',time(item.received_at),'nd24-e-small muted'),node('p',item.text_unverified||'–','nd24-e-text'));detail.append(row);
   }
   if(f.items.length<c.unverified_followups){
    const serial=renderSerial;const load=button(f.items.length?'Weitere Nachträge laden':'Nachträge anzeigen',()=>{if(serial!==renderSerial)return;return action(c,async(signal,alive)=>{
     const data=await rpc('nd24_admin_email_followups',{p_case_id:c.id,p_offset:f.items.length},signal);
     if(!alive())return;
     if(!data||data.total!==c.unverified_followups||data.offset!==f.items.length||!Array.isArray(data.items)||!data.items.length||data.items.length>25||f.items.length+data.items.length>data.total||data.items.some(x=>!x||typeof x.text_unverified!=='string')){followups.delete(c.id);notice='Nachträge haben sich geändert. Bitte den aktualisierten Vorgang erneut prüfen.';return}
     f.items.push(...data.items);
    })});
    load.disabled=!!work;detail.append(load);
   }
  }
  function showReview(c,article){
   const area=node('section',undefined,'nd24-e-review');
   if(c.last_reviewed_at){
    area.append(node('h4',c.reviewed?'Interne Prüfung':'Vorherige interne Prüfung'),node('p',time(c.last_reviewed_at),'muted nd24-e-small'),node('p',c.last_review_note||'–','nd24-e-text'));
   }
   if(c.review_required!==true){if(c.last_reviewed_at)article.append(area);return}
   const serial=renderSerial,d=draft(c),allRead=c.unverified_followups===0||followupState(c).items.length===c.unverified_followups;
   area.append(node('h4','Interne Prüfung dokumentieren'),node('p','Interner Prüfvermerk. Keine automatische E-Mail, Erstattung oder Änderung des Zahlungsstatus.','muted'));
   const lab=node('label','Prüfnotiz (Pflichtfeld)');const field=node('textarea');field.id='nd24-review-'+c.id;lab.setAttribute('for',field.id);
   field.maxLength=2000;field.rows=4;field.value=d.note;field.required=true;field.disabled=!!work||!!d.request;
   field.placeholder='Prüfergebnis und weitere Schritte dokumentieren';
   const save=button(d.request?'Prüfvermerk erneut abgleichen':'Interne Prüfung dokumentieren',async()=>{
    if(serial!==renderSerial||!key||o.session()!==key||!d.note.trim()||d.note.trim().length>2000||!allRead||work||flight)return;
    if(!d.request){
     if(!window.confirm('Diesen internen Prüfvermerk verbindlich speichern? Es wird keine E-Mail oder Zahlung ausgelöst.'))return;
     d.request=crypto.randomUUID();
    }
    await action(c,async(signal,alive)=>{
     try{
      const data=await rpc('nd24_admin_review_email_complaint',{p_case_id:c.id,p_expected_messages:c.message_count,p_request_id:d.request,p_note:d.note.trim()},signal);
      if(!alive())return;
      if(data?.recorded!==true||typeof data.current!=='boolean')throw Error('response');
      drafts.delete(c.id);
      notice=data.current?'Interne Prüfung gespeichert.':'Prüfung gespeichert. Neue Nachrichten erfordern eine weitere Prüfung.';
     }catch(e){
      if(!alive())return;
      if(['PT400','PT403','PT404','PT409'].includes(e?.code)){
       d.request=null;
       notice='Prüfvermerk nicht gespeichert. Bitte den aktuellen Vorgang und die Berechtigung prüfen.';
      }else{
       notice='Speicherbestätigung unklar. Status aktualisieren; falls erforderlich denselben Prüfvermerk erneut abgleichen.';
      }
     }
    });
   });
   const sync=()=>{save.disabled=!!work||!allRead||!d.note.trim()||d.note.trim().length>2000};
   field.addEventListener('input',()=>{if(serial!==renderSerial)return;d.note=field.value;sync()});sync();
   area.append(lab,field);
   if(!allRead)area.append(node('p','Bitte zuerst alle Nachträge anzeigen.','nd24-e-attention'));
   if(d.request)area.append(node('p','Unklarer Speicherstatus: Beim erneuten Abgleich wird dieselbe Anfrage-ID verwendet.','nd24-e-attention'));
   area.append(save);article.append(area);
  }
  function paint(){
   if(!cache||!key)return;
   renderSerial++;
   const {cases,delivery}=cache;
   const counts={all:cases.length,required:0,reviewed:0,manual_review:0,awaiting_reply:0,technical_referred:0};
   for(const c of cases){counts[c.status]++;if(c.review_required)counts.required++;if(c.reviewed){counts.reviewed++;drafts.delete(c.id)}}
   root.replaceChildren(top(counts));root.hidden=false;
   const hand=counts.required;
   const issues=delivery.filter(d=>d.manual_review===true).length;
   if(notice){const msg=node('p',notice,'nd24-e-attention');msg.setAttribute('role','status');root.append(msg)}
   if(hand||issues)root.append(node('p',`${hand} ${hand===1?'Vorgang':'Vorgänge'} zur Prüfung · ${issues} ${issues===1?'Versandvorgang':'Versandvorgänge'} mit Handlungsbedarf`, 'nd24-e-attention'));
   const visible=cases.filter(c=>matches(c,filter)).sort((a,b)=>priority(a)-priority(b)||String(b.opened_at).localeCompare(String(a.opened_at)));
   if(!visible.length){root.append(node('p','Keine Vorgänge in dieser Ansicht.','muted nd24-e-empty'));return}
   for(const c of visible){
    const article=node('article',undefined,'nd24-e-card');const header=node('div',undefined,'nd24-e-card-head');const a=node('div');
    const j=o.job?.(c.job_id);const heading=(j?.gewerk?String(j.gewerk):'Auftrag')+(j?.plz?' · PLZ '+j.plz:'');
    a.append(node('h3',heading));if(j?.beschreibung)a.append(node('p',j.beschreibung,'nd24-e-description'));
    const [stateText,stateStyle]=caseState(c);header.append(a,badge(stateText,stateStyle));article.append(header);
    const fields=node('dl',undefined,'nd24-e-fields');label(fields,'Vorgang',c.id);label(fields,'Auftrags-ID',c.job_id);label(fields,'Kundenkonto',c.customer_email);
    label(fields,'Beschwerdeart',c.status==='manual_review'?'Vermittlungsprüfung':states[c.status][0]);
    label(fields,'Eingegangen',time(c.opened_at));label(fields,'Fragebogen beantwortet',c.reply_verified===true?time(c.answered_at):'Noch offen');
    if(c.status==='awaiting_reply')label(fields,'Antwortcode gültig bis',time(c.reply_until));
    article.append(fields);
    if(c.status==='manual_review'&&c.review_required)article.append(node('p','Die Kundenrückmeldung erfordert eine manuelle Prüfung der Vermittlung.','nd24-e-attention'));
    else if(c.status==='technical_referred')article.append(node('p','Technische Rückmeldung an den Kunden vorgesehen. Der Vorgang gilt damit nicht als abschließend geklärt.','muted'));
    else if(c.reply_expired&&c.review_required)article.append(node('p','Die Codefrist ist abgelaufen, nicht die Beschwerdefrist. Bitte manuell prüfen.','nd24-e-attention'));
    const detail=node('details',undefined,'nd24-e-detail');detail.open=opened.has(c.id)?opened.get(c.id):c.review_required;
    const renderKey=key,renderVersion=version;detail.addEventListener('toggle',()=>{if(current(renderKey,renderVersion))opened.set(c.id,detail.open)});
    detail.append(node('summary','Beschwerde und Kundenantwort'));
    const answers=node('dl',undefined,'nd24-e-fields');label(answers,'Vermittlung zufriedenstellend',yes(c.mediation_satisfied));label(answers,'Technische Probleme',yes(c.technical_issue));detail.append(answers);
    detail.append(node('h4','Ursprüngliche Nachricht (Absender noch nicht bestätigt)'),node('p',c.initial_text_unverified||'–','nd24-e-text'));
    if(c.reply_verified===true){detail.append(node('h4','Bestätigte Antwort'),node('p',c.answer_text||'Kein zusätzlicher Kommentar.','nd24-e-text'))}
    showFollowups(c,detail);
    article.append(detail);
    const mails=node('section',undefined,'nd24-e-mails');mails.append(node('h4','E-Mail-Versand'));
    const rows=delivery.filter(d=>d.case_id===c.id).sort((a,b)=>String(a.queued_at).localeCompare(String(b.queued_at)));
    if(!rows.length)mails.append(node('p','Keine Versandinformationen im aktuellen Abruf.','muted'));
    for(const d of rows){const row=node('div',undefined,'nd24-e-mail');const info=node('div');info.append(node('strong',kind[d.kind]));
     info.append(node('div',time(d.finished_at||d.queued_at),'muted nd24-e-small'));
     const reason={LEASE_EXPIRED:'Versandfreigabe abgelaufen',SMTP_UNCERTAIN:'Zustellung nicht eindeutig',NOT_SENT:'Versand nicht ausgeführt'}[d.error_code];if(reason)info.append(node('div',reason,'nd24-e-small'));
     const [t,s]=deliveryState(d);row.append(info,badge(t,s));mails.append(row);
    }
    article.append(mails);showReview(c,article);root.append(article);
   }
   if(cases.length>=100||delivery.length>=100)root.append(node('p','Der Abruf ist auf jeweils 100 aktuelle Vorgänge bzw. Versanddatensätze begrenzt.','muted nd24-e-small'));
  }
  const get=(name,signal)=>rpc(name,{},signal);
  async function refresh(force=false){
   const k=align();if(!k||(!force&&document.hidden)||flight||work||(!force&&Date.now()<last))return;
   const v=version,ctrl=new AbortController();flight=ctrl;let repaint=false;
   const b=document.getElementById('nd24EmailComplaintRefresh');if(b)b.disabled=true;
   const timer=setTimeout(()=>ctrl.abort(),12000);
   try{
    const [cases,delivery]=await Promise.all([get('nd24_admin_email_complaints',ctrl.signal),get('nd24_admin_email_delivery',ctrl.signal)]);
    if(!current(k,v)||flight!==ctrl)return;
    validate(cases,delivery);
    const fresh=new Map(cases.map(c=>[c.id,c]));
    for(const [id,d] of drafts){const c=fresh.get(id);if(!c||c.reviewed||c.message_count!==d.count)drafts.delete(id)}
    for(const [id,f] of followups){if(fresh.get(id)?.message_count!==f.count)followups.delete(id)}
    const next=JSON.stringify([cases,delivery]);
    if(!cache||next!==signature){cache={cases,delivery};signature=next;repaint=true}
    last=Date.now()+25000;
   }catch{
    if(current(k,v)&&flight===ctrl){renderError();last=Date.now()+25000;}
   }finally{
    clearTimeout(timer);if(flight===ctrl){flight=null;if(repaint&&current(k,v))paint();const b=document.getElementById('nd24EmailComplaintRefresh');if(b)b.disabled=false;}
   }
  }
  return Object.freeze({refresh,reset});
 }
 window.ND24EmailAdmin=Object.freeze({create});
})();
