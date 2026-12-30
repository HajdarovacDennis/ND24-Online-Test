if (!window.ND24_LOCAL_CONFIG?.ready) throw new Error('Online-Test-Konfiguration fehlt.');
/* Notdienst24 local sandbox checkout. No Stripe secret or card data enters this page. */
(() => {
 'use strict';
 if(location.origin!=='https://hajdarovacdennis.github.io')return;
 const API='https://uuajrwzfqktrgxpwfuam.supabase.co',UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const id=x=>typeof x==='string'&&UUID.test(x);
 const cents=x=>Number.isSafeInteger(x)&&x>=0&&x<=4000000000;
 const money=x=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(x/100);
 const stamp=x=>{const t=Date.parse(x);return Number.isFinite(t)?new Date(t).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}):'–'};
 const node=(t,s,c)=>{const a=document.createElement(t);if(s!=null)a.textContent=String(s);if(c)a.className=c;return a};
 const msg=(a,s,c='nd24-s-note')=>a.append(node('p',s,c));
 const btn=(s,f,c='nd24-s-button')=>{const b=node('button',s,c);b.type='button';b.addEventListener('click',f);return b};
 const price=q=>q&&q.currency==='eur'&&cents(q.partner_gross_cent)&&cents(q.platform_gross_cent)&&cents(q.total_cent)&&
   q.total_cent===q.partner_gross_cent+q.platform_gross_cent&&q.total_cent>0;
 const identity=q=>JSON.stringify([q.partner_gross_cent,q.platform_gross_cent,q.total_cent,q.currency]);
 const priceKey=q=>JSON.stringify([identity(q),q.partner_net_cent,q.partner_vat_cent,q.platform_net_cent,q.platform_vat_cent,q.valid_until]);
 const validPrice=q=>price(q)&&cents(q.partner_net_cent)&&cents(q.partner_vat_cent)&&cents(q.platform_net_cent)&&cents(q.platform_vat_cent)&&
   q.partner_gross_cent===q.partner_net_cent+q.partner_vat_cent&&q.platform_gross_cent===q.platform_net_cent+q.platform_vat_cent;
 const validOffer=(o,j)=>id(o?.id)&&validPrice(o.quote)&&o.quote.job_id===j&&o.quote.offer_id===o.id&&Number.isFinite(Date.parse(o.quote.valid_until));
 const offerKey=o=>JSON.stringify([o.id,o.partner_name,o.promised_arrival_at,o.anfahrt,o.notdienstzuschlag,o.arbeitspreis,o.materialpauschale,o.mwst,o.quote.partner_net_cent,o.quote.partner_vat_cent,identity(o.quote),o.quote.valid_until]);
 function checkoutUrl(value){
  if(typeof value!=='string'||value.length>8192)throw Error('CHECKOUT_URL');
  const u=new URL(value);
  if(u.origin!=='https://checkout.stripe.com'||u.username||u.password||!u.pathname.split('/').some(s=>/^cs_test_[a-zA-Z0-9_]+$/.test(s)))throw Error('CHECKOUT_URL');
  return u.href;
 }
 async function bounded(items,f){
  const res=[];let n=0;
  await Promise.all(Array.from({length:Math.min(3,items.length)},async()=>{while(n<items.length){const i=n++;try{res[i]=await f(items[i])}catch{res[i]=null}}}));
  return res;
 }
 function create(o){
  const root=document.getElementById('nd24StripePanel');
  if(!root||o.api!==API||typeof o.publicKey!=='string'||!o.publicKey)return null;
  let owner=null,epoch=0,rows=[],reads=null,rerun=false,writing=false,leaving=false,nextRead=0,views=new Map(),choice=new Map(),consent=new Map(),notices=new Map(),preferred=null,signature='',readFailed=false;
  root.hidden=true;
  const returnParam=new URLSearchParams(location.search).get('stripe_return');
  const hasReturn=['success','cancel'].includes(returnParam);
  function marker(){
   try{const x=JSON.parse(sessionStorage.getItem('nd24-online-test-nd24_stripe_return_job_v1')||'null');return x&&id(x.jobId)&&x.owner===o.session()?.userId?x.jobId:null}catch{return null}
  }
  function key(){const s=o.session();return s&&id(s.userId)?s.userId+':'+s.epoch:null}
  const current=(k,v)=>!!k&&owner===k&&key()===k&&epoch===v;
  function reset(){
   epoch++;owner=null;rows=[];reads=null;rerun=false;writing=false;leaving=false;nextRead=0;views.clear();choice.clear();consent.clear();notices.clear();preferred=null;signature='';readFailed=false;
   root.hidden=true;root.replaceChildren();
  }
  function align(){const k=key();if(k!==owner){reset();owner=k}return k}
  function disable(){
   for(const b of root.querySelectorAll('button[data-nd24-action],input[data-nd24-action],select[data-nd24-action]'))b.disabled=true;
  }
  function markControl(a){a.dataset.nd24Action='1';return a}
  function candidates(){
   const ret=marker();
   return rows.filter(j=>id(j?.id)&&(['pending','payment_pending','accepted'].includes(j.status)||
     j.status==='confirmed'&&j.bearbeitungsstatus!=='completed'||j.id===ret||j.id===preferred?.jobId));
  }
  function source(j){
   return views.get(j.id);
  }
  function now(v){return Date.now()+v.offset}
  function countdown(x,deadline,label){
   const el=node('p',null,'nd24-s-note');el.dataset.nd24Deadline=String(Date.parse(deadline)-x.offset);el.dataset.nd24Label=label;return el;
  }
  function tickClocks(){
   for(const a of root.querySelectorAll('[data-nd24-deadline]')){
    const end=Number(a.dataset.nd24Deadline);
    if(!Number.isFinite(end))continue;
    const sec=Math.max(0,Math.ceil((end-Date.now())/1000));
    a.textContent=a.dataset.nd24Label+' '+String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
   }
  }
  function available(v){return v.data.offers.filter(o=>validOffer(o,v.data.id)&&Date.parse(o.quote.valid_until)>now(v))}
  function selectOffer(v){
   const list=available(v),old=choice.get(v.data.id),want=preferred?.jobId===v.data.id?preferred.offerId:null;
   const opt=list.find(x=>x.id===old)||(old===undefined&&list.find(x=>x.id===want))||null;
   if(opt)choice.set(v.data.id,opt.id);else if(old!==undefined)choice.set(v.data.id,'');
   return opt;
  }
  function render(force=false){
   const k=owner,v=epoch;
   if(!current(k,v))return;
   const ordered=candidates().sort((a,b)=>(a.id===preferred?.jobId||a.id===marker()?-1:0)-(b.id===preferred?.jobId||b.id===marker()?-1:0));
   const visible=ordered.filter(j=>source(j)?.data?.mode==='stripe_sandbox'||source(j)?.error);
   const sig=JSON.stringify([visible.map(j=>[j.id,j.beschreibung,source(j)?.data,source(j)?.error,choice.get(j.id),consent.get(j.id),notices.get(j.id)]),readFailed,writing,leaving]);
   if(!force&&sig===signature)return;signature=sig;
   root.replaceChildren();
   if(hasReturn&&visible.length){
    msg(root,'Rückkehr von Stripe: Der Zahlungsstatus wird ausschließlich anhand der Datenbank geprüft.','nd24-s-note');
   }
   if(readFailed)msg(root,'Zahlungsstatus derzeit nicht vollständig verfügbar. Bitte erneut prüfen.','nd24-s-warn');
   for(const j of visible){
    const x=source(j);
    const a=node('article',null,'nd24-s-card');
    a.append(node('h3',[j.gewerk||'Auftrag',j.plz?'PLZ '+j.plz:''].filter(Boolean).join(' · ')));
    if(j.beschreibung)msg(a,j.beschreibung);
    if(!x||x.error){msg(a,'Zahlungsstatus konnte nicht sicher gelesen werden. Keine Zahlung möglich.','nd24-s-warn');a.append(btn('Erneut prüfen',()=>refresh(true)));window.ND24DashboardLayout?.foldCard(a,{scope:'stripe',id:j.id,open:j===visible[0],preview:j.beschreibung||''});root.append(a);continue}
    const d=x.data,offer=d.selected_offer;
    const canUse=()=>current(k,v)&&!writing&&!leaving&&!reads&&!readFailed&&views.get(j.id)===x&&!o.busy?.();
    const status=node('p',notices.get(j.id)||'','nd24-s-warning');status.setAttribute('role','status');
    if(d.review_required===true){
     msg(a,'Zahlungsstatus muss geklärt werden. Bitte nicht erneut bezahlen.','nd24-s-warn');
    }else if(d.status==='confirmed'&&d.payment_state==='paid'&&d.payment_resolution==='accepted'){
     msg(a,'Zahlung bestätigt · Auftrag freigegeben','nd24-s-success');
     // Payment and work are deliberately separate server-confirmed states.
     // Reuse the published account dashboard's three-phase progress component.
     const phases=[
      ['not_started','Bestätigt','Der Auftrag wurde bestätigt. Der Partner hat den Einsatz noch nicht begonnen.'],
      ['in_progress','In Bearbeitung','Der Partner hat den Einsatz gestartet.'],
      ['completed','Abgeschlossen','Der Partner hat den Auftrag abgeschlossen.']
     ];
     const currentPhase=phases.findIndex(x=>x[0]===d.work_status);
     const progress=node('div',null,'order-progress nd24-s-progress');
     progress.dataset.phase=currentPhase<0?'unknown':phases[currentPhase][0];
     progress.append(node('h3','Dein Auftragsstatus'));
     const steps=node('ol',null,'order-steps');
     phases.forEach((phase,i)=>{
      const step=node('li',phase[1],i<currentPhase?'done':i===currentPhase?'current':'');
      if(i===currentPhase)step.setAttribute('aria-current','step');
      steps.append(step);
     });
     progress.append(steps,node('p',currentPhase<0?'Der Bearbeitungsstatus wird erneut geprüft.':phases[currentPhase][2],'nd24-s-work-message'));
     a.append(progress);
     if(price(offer))msg(a,'Bezahlt: '+money(offer.total_cent)+' · '+(offer.partner_name||'Partnerbetrieb'));
     if(offer?.promised_arrival_at&&d.work_status!=='completed')msg(a,'Zugesagte Ankunft: '+stamp(offer.promised_arrival_at));
     if(d.work_status==='completed')msg(a,'Auftrag abgeschlossen. Details und Bewertung findest du in deiner Auftragshistorie.');
    }else if(d.status==='payment_pending'){
     msg(a,'Zahlung wird geprüft. Bitte keine weitere Bestellung auslösen.','nd24-s-warn');
     if(price(offer))msg(a,'Reservierter Gesamtbetrag: '+money(offer.total_cent));
     if(d.reserved_until){msg(a,'Zahlungsreservierung bis '+stamp(d.reserved_until));a.append(countdown(x,d.reserved_until,'Reservierung'));}
     if(d.resume_allowed===true&&id(offer?.id)&&price(offer)&&Date.parse(d.reserved_until)>now(x)){
      const b=markControl(btn('Stripe-Zahlung fortsetzen',()=>{if(canUse()&&Date.parse(d.reserved_until)>now(x))void pay(j.id,offer.id,offer.total_cent,true,identity(offer),null)}));
      b.disabled=writing||leaving||readFailed||!!reads;a.append(b);
     }
    }else if(d.status==='pending'){
     const list=available(x);
     if(d.deadline)a.append(countdown(x,d.deadline,'Verbleibende Suchzeit'));
     if(!list.length){msg(a,Date.parse(d.deadline)<=now(x)||d.search_closed?'Die Suchfrist ist abgelaufen. Kein Kauf möglich.':'Noch kein zahlbares Angebot verfügbar. Die Anfrage wird weiter geprüft.');}
     else{
      const opt=selectOffer(x);
      const label=node('label','Angebot wählen');const select=markControl(node('select'));
      select.setAttribute('aria-label','Angebot wählen');
      const empty=node('option','Bitte auswählen');empty.value='';select.append(empty);
      for(const z of list){const item=node('option',(z.partner_name||'Partnerbetrieb')+' · '+money(z.quote.total_cent));item.value=z.id;select.append(item)}
      select.value=opt?.id||'';select.disabled=writing||leaving||readFailed||!!reads;
      select.addEventListener('change',()=>{if(!canUse())return;choice.set(j.id,select.value);consent.delete(j.id);notices.delete(j.id);render(true)});
      a.append(label,select);
      if(opt){
       const q=opt.quote,fp=offerKey(opt);
       msg(a,'Zugesagte Ankunft: '+stamp(opt.promised_arrival_at));
       const table=node('dl',null,'nd24-s-prices');
       for(const [label,value] of [
        ['Anfahrt netto',Math.round(Number(opt.anfahrt)*100)],['Notdienstzuschlag netto',Math.round(Number(opt.notdienstzuschlag)*100)],
        ['Arbeitspreis (1 Std.) netto',Math.round(Number(opt.arbeitspreis)*100)],['Materialpauschale netto',Math.round(Number(opt.materialpauschale)*100)],
        ['Handwerkerkosten netto',q.partner_net_cent],['Handwerker-MwSt.',q.partner_vat_cent],['Handwerkerkosten brutto',q.partner_gross_cent],
        ['Vermittlung netto',q.platform_net_cent],['Vermittlungs-MwSt.',q.platform_vat_cent],
        ['Gesamtpreis (Test)',q.total_cent]
       ])if(cents(value)){table.append(node('dt',label),node('dd',money(value)))}
       a.append(table);msg(a,'Sandbox: keine echte Abbuchung. Weitere Arbeitszeit oder zusätzliches Material werden separat mit dem Fachbetrieb abgestimmt.');
       const check=markControl(node('input'));check.type='checkbox';check.checked=consent.get(j.id)===fp;
       const wrap=node('label',null,'nd24-s-consent');wrap.append(check,node('span','Ich bestätige die angezeigten Konditionen für eine Arbeitsstunde und möchte die Sandbox-Zahlung starten.'));
       const b=markControl(btn('Kostenpflichtig bestellen (Test) · '+money(q.total_cent),()=>{
        if(canUse()&&check.checked&&consent.get(j.id)===fp&&Date.parse(q.valid_until)>now(x))void pay(j.id,opt.id,q.total_cent,false,priceKey(q),fp);
       }));
       check.disabled=writing||leaving||readFailed||!!reads;
       b.disabled=check.disabled||!check.checked;
       check.addEventListener('change',()=>{if(!canUse()){check.checked=false;return}if(check.checked)consent.set(j.id,fp);else consent.delete(j.id);b.disabled=!check.checked;});
       a.append(wrap,b);
      }
     }
     if(o.cancel&&o.canCancel?.(j.id)&&Date.parse(d.deadline)>now(x)&&!d.search_closed){
      const b=markControl(btn('Anfrage abbrechen',async()=>{if(!canUse()||!confirm('Anfrage wirklich abbrechen? Die Angebote verfallen.'))return;
       writing=true;disable();try{await o.cancel(j.id);if(current(k,v))await o.reload()}catch{if(current(k,v))notices.set(j.id,'Abbruch nicht bestätigt. Bitte Status erneut prüfen.')}finally{if(current(k,v)){writing=false;void refresh(true)}}},'nd24-s-secondary'));b.disabled=writing||leaving||readFailed||!!reads;a.append(b);
     }
    }else if(d.status==='timeout')msg(a,'Suche beendet. Es wird keine neue Zahlung gestartet.');
    else msg(a,'Auftrags- und Zahlungsstatus wird geprüft.','nd24-s-warn');
    a.append(status,btn('Status aktualisieren',()=>refresh(true),'nd24-s-secondary'));window.ND24DashboardLayout?.foldCard(a,{scope:'stripe',id:j.id,open:j===visible[0],preview:j.beschreibung||'',status:d.status==='pending'?'Anfrage / Angebote':d.status==='confirmed'&&d.payment_state==='paid'&&d.payment_resolution==='accepted'?(d.work_status==='in_progress'?'In Bearbeitung':d.work_status==='completed'?'Fertiggemeldet':'Vom Kunden bestätigt'):''});root.append(a);
   }
   root.hidden=!root.children.length;tickClocks();
  }
  async function refresh(force=false){
   const k=align();
   if(!k||document.hidden||writing||leaving||(!force&&Date.now()<nextRead))return;
   if(reads){if(force)rerun=true;return}
   const jobs=candidates();const v=epoch,r={};reads=r;disable();
   if(!jobs.length){views.clear();reads=null;readFailed=false;render(true);return}
   try{
    const returned=await bounded(jobs,async j=>{
     const x=await o.rpc('nd24_get_customer_stripe_checkout',{p_job_id:j.id});
     if(!x||x.id!==j.id||!['demo','stripe_sandbox'].includes(x.mode))throw Error('VIEW');
     if(x.mode==='stripe_sandbox'){
      if(!Array.isArray(x.offers)||!Number.isFinite(Date.parse(x.server_now)))throw Error('VIEW');
      return {data:x,offset:Date.parse(x.server_now)-Date.now()};
     }
     return {data:x,offset:0};
    });
    if(!current(k,v))return;
    if(rerun)return;
    const results=new Map(jobs.map((j,i)=>[j.id,returned[i]||{error:true}]));
    readFailed=returned.some(x=>x===null);views=results;
    for(const j of jobs){
     const x=views.get(j.id);
     if(x?.data?.mode==='stripe_sandbox'){
      if(x.data.review_required||x.data.status==='confirmed'||x.data.status==='timeout')notices.delete(j.id);
      if(!x.data.review_required&&(x.data.status==='confirmed'&&x.data.payment_state==='paid'&&x.data.payment_resolution==='accepted'||x.data.status==='timeout'&&x.data.search_closed)){
       if(marker()===j.id){try{sessionStorage.removeItem('nd24-online-test-nd24_stripe_return_job_v1')}catch{}}
       if(preferred?.jobId===j.id)preferred=null;
      }
      const possible=available(x).find(a=>a.id===choice.get(j.id));
      if(!possible||consent.get(j.id)!==offerKey(possible))consent.delete(j.id);
     }else consent.delete(j.id);
    }
    nextRead=Date.now()+(readFailed?15000:10000+Math.floor(Math.random()*2500));
   }finally{
    if(reads===r){reads=null;if(rerun){rerun=false;void refresh(true)}else if(current(k,v))render(true)}
   }
  }
  async function pay(jobId,offerId,total,isResume,fingerprint,consentFp){
   const k=align(),v=epoch,account=o.session();
   if(!k||!account||writing||leaving||reads||readFailed||o.busy?.()||!id(jobId)||!id(offerId)||!cents(total)||total<=0)return;
   if(!isResume&&consent.get(jobId)!==consentFp)return;
   writing=true;consent.delete(jobId);disable();notices.set(jobId,'Zahlung wird serverseitig vorbereitet …');render(true);
   try{
    const c=o.client(),u=await c.auth.getUser();
    if(u.error||u.data?.user?.id!==account.userId||!current(k,v))throw Error('AUTH');
    if(isResume){
     const fresh=await o.rpc('nd24_get_customer_stripe_checkout',{p_job_id:jobId});
     if(fresh?.id!==jobId||fresh.mode!=='stripe_sandbox'||fresh.status!=='payment_pending'||fresh.resume_allowed!==true||
       fresh.selected_offer?.id!==offerId||!price(fresh.selected_offer)||identity(fresh.selected_offer)!==fingerprint)throw Error('RESUME');
    }else{
     const fresh=await o.rpc('nd24_stripe_quote',{p_job_id:jobId,p_offer_id:offerId});
     if(fresh?.job_id!==jobId||fresh.offer_id!==offerId||!validPrice(fresh)||priceKey(fresh)!==fingerprint||fresh.total_cent!==total)throw Error('PRICE');
    }
    const session=await c.auth.getSession();
    if(session.error||session.data?.session?.user?.id!==account.userId||typeof session.data.session.access_token!=='string'||!current(k,v))throw Error('AUTH');
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),30000);
    let response,result;
    try{
     response=await fetch(API+'/functions/v1/nd24-stripe-checkout',{method:'POST',redirect:'error',cache:'no-store',signal:ctrl.signal,
      headers:{'Content-Type':'application/json','apikey':o.publicKey,'Authorization':'Bearer '+session.data.session.access_token},
      body:JSON.stringify({job_id:jobId,offer_id:offerId,expected_total_cent:total})});
     result=await response.json();
    }finally{clearTimeout(timer)}
    if(!current(k,v))return;
    if(response.ok&&result?.ok===true&&result.state==='paid'){notices.set(jobId,'Zahlung wird verifiziert.');await o.reload();return}
    if(!response.ok||result?.ok!==true||result.state!=='checkout_open')throw Error('CHECKOUT');
    const target=checkoutUrl(result.checkout_url);
    try{sessionStorage.setItem('nd24-online-test-nd24_stripe_return_job_v1',JSON.stringify({jobId,owner:account.userId}))}catch{/* active account status still recoverable */}
    if(!current(k,v))return;
    leaving=true;disable();location.assign(target);
   }catch{
    if(current(k,v)){leaving=false;notices.set(jobId,'Zahlung konnte nicht sicher geöffnet werden. Der Serverstatus wird geprüft. Bitte nicht mehrfach bestellen.');}
   }finally{
    if(current(k,v)&&!leaving){writing=false;void o.reload().catch(()=>{});void refresh(true)}
   }
  }
  function update(data){
   if(!align())return;
   const next=Array.isArray(data)?data:[],prev=JSON.stringify(candidates().map(j=>[j.id,j.status,j.bearbeitungsstatus]));
   rows=next;const changed=prev!==JSON.stringify(candidates().map(j=>[j.id,j.status,j.bearbeitungsstatus]));
   void refresh(changed);
  }
  function prefer(jobId,offerId){
   if(!align()||!id(jobId)||!id(offerId))return;
   preferred={jobId,offerId};if(!choice.has(jobId))choice.set(jobId,offerId);
   void refresh(true);
  }
  // Existing auth and history remain in control. No automatic checkout writes.
  setInterval(()=>{if(key()&&!document.hidden)void refresh()},12000);
  setInterval(()=>{if(key()&&!document.hidden&&!root.hidden)tickClocks()},1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&key())void refresh(true)});
  window.addEventListener('pageshow',e=>{if(e.persisted&&key()){leaving=false;writing=false;void o.reload().catch(()=>{});void refresh(true)}});
  return {update,prefer,reset,refresh,isWriting:()=>writing||leaving};
 }
 window.ND24StripeCustomer=Object.freeze({create,checkoutUrl});
})();
