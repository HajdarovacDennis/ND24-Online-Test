'use strict';
if (!window.ND24_LOCAL_CONFIG?.ready) throw new Error('Online-Test-Konfiguration fehlt.');
const SUPABASE_URL='https://uuajrwzfqktrgxpwfuam.supabase.co';
const SUPABASE_KEY=window.ND24_LOCAL_CONFIG?.publicKey||'';
const GUEST_KEY='nd24-online-test-nd24_customer_demo_token_v2';
const CHECKOUT_KEY='nd24-online-test-nd24_checkout_intent_v1';
const checkoutReturnRequested=new URLSearchParams(window.location.search).get('checkout')==='1';
function checkoutIntent(){
 if(!checkoutReturnRequested||!guestToken())return null;
 try{
  const x=JSON.parse(sessionStorage.getItem(CHECKOUT_KEY)||'null');
  return x&&uuid.test(x.jobId||'')&&uuid.test(x.offerId||'')?x:null;
 }catch{return null}
}
function renderCheckoutIntro(){
 const intent=checkoutIntent();
 $('checkoutLoginHint').hidden=!intent||!!activeUser;
 const finished=completedCheckoutInHistory();
 $('checkoutPanel').hidden=!intent||!activeUser||finished;
 $('checkoutFinished').hidden=!finished;
 if(checkoutMode==='stripe_sandbox'){
  $('checkoutPanel').hidden=true;$('checkoutFinished').hidden=true;return;
 }
 if(intent&&activeUser&&!profile){
  $('checkoutHeading').textContent='Dein ausgewähltes Angebot';
  $('checkoutMessage').textContent='Bitte vervollständige zuerst deine Kontaktdaten unten. Das Angebot wird anschließend hier geöffnet.';
  $('checkoutOrder').hidden=true;$('checkoutDetails').replaceChildren();
 }
}
const $=id=>document.getElementById(id);
const nd24ComplaintUI=window.ND24Complaints?.customer({api:SUPABASE_URL,
 session:()=>activeUser?activeUser+':'+epoch:null,rpc:(n,a)=>rpc(n,a),
 communication:()=>({available:completionModel.communicationAvailable,rows:completionModel.communication}),
 completionOwner:(id,cid)=>completionModel.available&&completionModel.cases.has(id)&&(!cid||completionModel.complaints.some(x=>x.job_id===id&&x.id===cid)),
 completionKey:()=>completionModel.sig});

let client,currentEmail='',activeUser=null,profile=null,requestBusy=false,accountBusy=false,epoch=0,resendAt=0,tick=null,claimAllowed=false,claimCheck=0;
let checkoutMode=null;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stripeUI=window.ND24StripeCustomer?.create({
 api:SUPABASE_URL,publicKey:SUPABASE_KEY,
 session:()=>activeUser?{userId:activeUser,epoch}:null,
 client:()=>client,rpc:(n,a)=>rpc(n,a),reload:()=>loadJobs(epoch),
 busy:()=>accountBusy||checkoutWrite,
 canCancel:job=>checkoutMode==='stripe_sandbox'&&checkoutIsBound()&&checkoutContext()?.jobId===job,
 cancel:async job=>{
  const ctx=checkoutContext();
  if(!ctx||ctx.jobId!==job||!checkoutIsBound()||checkoutMode!=='stripe_sandbox')throw Error('CONTEXT');
  const status=await rpc('nd24_customer_offers_status',{p_token:ctx.token});
  if(!orderContextValid(ctx)||status?.id!==job||status.status!=='pending'||!Number.isInteger(status.search_round))throw Error('STATUS');
  const result=await rpc('nd24_cancel_open_search',{p_token:ctx.token,p_expected_round:status.search_round});
  if(!orderContextValid(ctx)||result?.id!==job||result.status!=='timeout'||result.search_closed!==true)throw Error('CANCEL_UNCONFIRMED');
 }
});
function message(target,text,type=''){let e=$(target);e.textContent=text;e.className='info'+(type?' '+type:'');e.hidden=!text;if(target==='accountMsg')window.ND24DashboardLayout?.temporarySuccess?.(target,type==='ok'?'ok':null)}
function setMode(mode){if(mode!=='account')window.ND24DashboardLayout?.customerReset();for(const id of ['loading','login','account'])$(id).hidden=id!==mode;$('logout').hidden=mode!=='account'}
function authError(err){
  if(err?.status===429 || /rate.limit|over_email/i.test(err?.code||''))return 'Zu viele Anfragen. Bitte warte etwas, bevor du es erneut versuchst.';
  return 'Der Vorgang konnte nicht abgeschlossen werden. Bitte prüfe deine Eingaben und versuche es erneut.';
}
function setAuthBusy(v){requestBusy=v;for(const id of ['send','verify','changeEmail','ckLogin'])if($(id))$(id).disabled=v;cooldown()}
function cooldown(){
  const seconds=Math.max(0,Math.ceil((resendAt-Date.now())/1000));
  $('resend').disabled=requestBusy||seconds>0;
  $('resend').textContent=seconds?'Erneut senden ('+seconds+' s)':'Code erneut senden';
}
function guestToken(){try{const t=sessionStorage.getItem(GUEST_KEY);return typeof t==='string'&&uuid.test(t)?t:null}catch{return null}}
function loginScreen(){
  window.ND24_LOCAL_CONFIG.clearCustomer();
  $('testPassword').value='';
  nd24ComplaintUI?.reset();
  clearKeys();
  resetCheckoutRuntime();
  epoch++;claimCheck++;claimAllowed=false;activeUser=null;profile=null;accountBusy=false;
  $('profileForm').reset();$('jobs').replaceChildren();$('pastJobs').replaceChildren();$('accountEmail').textContent='';
  $('claimPanel').hidden=true;$('claim').disabled=true;$('accountMsg').hidden=true;
  $('accountRequest').hidden=true;$('accountRequestHint').hidden=false;
  $('emailForm').hidden=false;$('codeForm').hidden=true;$('otp').value='';$('sentTo').textContent='';$('email').value='';currentEmail='';
  for(const id of ['refresh','saveProfile','logout'])$(id).disabled=false;
  setMode('login');setAuthBusy(false);renderCheckoutIntro();
}
async function rpc(name,args){const run=epoch;const {data,error}=await client.rpc(name,args||{});if(error?.code==='PT403'&&error.message==='ND24_SESSION_REVOKED'&&activeUser&&run===epoch){
 loginScreen();message('authMsg','Diese Sitzung wurde beendet. Bitte melde dich erneut an.','error');
}if(error)throw error;return data}
async function signInTest(email){
  if(requestBusy)return;
  email=email.trim().toLowerCase();
  const password=$('testPassword').value;
  if(!email||!password||!$('emailForm').checkValidity())return;
  setAuthBusy(true);message('authMsg','Test-Anmeldung wird geprüft …');
  try{
    const {data,error}=await client.auth.signInWithPassword({email,password});
    if(error||!data?.session||!data.user?.id)throw error||Error('session');
    $('testPassword').value='';message('authMsg','');await enterAccount(data.user);
  }catch(err){message('authMsg',authError(err),'error')}
  finally{setAuthBusy(false)}
}
async function enterAccount(user){
  window.ND24_LOCAL_CONFIG.bindCustomer(user.id);
  nd24ComplaintUI?.reset();
  clearKeys();resetCheckoutRuntime();const run=++epoch;activeUser=user.id;profile=null;setMode('loading');$('jobs').replaceChildren();$('pastJobs').replaceChildren();
  try{
    const result=await rpc('nd24_get_customer_profile');
    if(run!==epoch)return;
    $('accountEmail').textContent=result.email;
    fillProfile(result.profile);showCustomerSecurity();setMode('account');await Promise.all([loadJobs(run),updateClaimPanel(run)]);if(run===epoch)await syncCheckout(true);
  }catch(err){
    if(run!==epoch)return;
    setMode('account');$('accountEmail').textContent='Angemeldet';$('profileForm').hidden=true;
    message('accountMsg','Kundenprofil konnte nicht geladen werden. Die App versucht es erneut. Bei Bedarf lade die Seite neu oder melde dich erneut an.','error');
  }
}
function fillProfile(p){
  const wasMissing=!profile;
  profile=p||null;$('profileForm').hidden=false;
  if(!profile)$('contactSettings').open=true;
  else if(wasMissing&&checkoutIntent())$('contactSettings').open=false;
  for(const [id,key] of [['name','kunde_name'],['phone','kunde_telefon'],['address','adresse'],['plz','plz']])$(id).value=p?.[key]||'';
  $('claimPanel').hidden=!claimAllowed;$('claim').disabled=!profile||accountBusy||!claimAllowed;
  $('accountRequest').hidden=!profile;
  $('accountRequestHint').hidden=!!profile;
  if(!profile)window.ND24DashboardLayout?.customerSelect('profile');
  else if(wasMissing)window.ND24DashboardLayout?.customerSelect('active');
  renderCheckoutIntro();
}
async function updateClaimPanel(run=epoch){
 const seq=++claimCheck;
 claimAllowed=false;
 $('claimPanel').hidden=true;
 $('claim').disabled=true;
 const token=guestToken();
 if(!activeUser||!token||checkoutIntent())return;
 try{
  const status=await rpc('nd24_customer_job_completion',{p_token:token});
  if(run!==epoch||seq!==claimCheck||token!==guestToken())return;
  // A linked job must never be treated as an unclaimed guest request.
  claimAllowed=status?.linked_to_account===false;
  $('claimPanel').hidden=!claimAllowed;
  $('claim').disabled=!profile||accountBusy||!claimAllowed;
 }catch{
  // Fail closed; the status cannot be verified. Refresh is available.
  if(run===epoch&&seq===claimCheck){
   claimAllowed=false;$('claimPanel').hidden=true;$('claim').disabled=true;
  }
 }
}
const el=(tag,text,className)=>{const a=document.createElement(tag);if(text!=null)a.textContent=String(text);if(className)a.className=className;return a};
function date(value){if(!value)return '';const d=new Date(value);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'}).format(d)}
function jobStatus(j,completion=completionModel){
 const c=completion.cases.get(j.id);
 if(j.status==='confirmed'&&j.bearbeitungsstatus==='completed'){
  if(!completion.available)return ['Fertiggemeldet · Status prüfen','waiting'];
  if(c?.open_complaint_id)return ['Beschwerde in Klärung','waiting'];
  if(c&&!c.release_at)return ['Abnahme erforderlich','waiting'];
  if(c?.release_at)return ['Abnahme bestätigt','complete'];
 }

  if(j.status==='confirmed'){if(j.bearbeitungsstatus==='completed')return ['Abgeschlossen','complete'];if(j.bearbeitungsstatus==='in_progress')return ['In Bearbeitung','working'];return ['Vom Kunden bestätigt','confirmed']}
  return [{pending:'Anfrage läuft',payment_pending:'Zahlung wird geprüft',accepted:'Angenommen',timeout:'Keine Beauftragung',cancelled:'Storniert',canceled:'Storniert',rejected:'Abgelehnt'}[j.status]||'Anfragestatus',['pending','accepted','payment_pending'].includes(j.status)?'waiting':''];
}
function reviewForm(j){
 const form=el('form',null,'review'),ratingGroup=el('fieldset'),solveGroup=el('fieldset');
 const ratingRow=el('div',null,'rating-stars'),solveRow=el('div',null,'solve-options');
 const ratingValue=el('p','Tippe auf die Sterne','rating-value');
 ratingValue.setAttribute('aria-live','polite');
 const feedback=el('p','','review-error');feedback.hidden=true;feedback.setAttribute('role','status');
 const ratings=[],solutions=[];
 const words=['Sehr unzufrieden','Unzufrieden','Teils, teils','Zufrieden','Sehr zufrieden'];
 form.noValidate=true;
 form.append(el('h3','Wie zufrieden bist du mit Notdienst24?'),el('p','Bewerte unsere Vermittlung: die Anfrage, den Ablauf und die Organisation.','review-intro'));
 ratingGroup.append(el('legend','Deine Bewertung für Notdienst24'),ratingRow,ratingValue);
 for(let n=1;n<=5;n++){
  const label=el('label',null,'rating-option'),radio=el('input'),star=el('span','☆','rating-star');
  radio.type='radio';radio.name='rating';radio.value=String(n);radio.required=true;radio.className='rating-radio';
  radio.setAttribute('aria-label',n+' '+(n===1?'Stern':'Sterne')+' – '+words[n-1]);
  star.setAttribute('aria-hidden','true');label.append(radio,star);ratingRow.append(label);
  ratings.push({radio,label,star,n});
 }
 function refreshRating(){
  const score=Number(ratings.find(x=>x.radio.checked)?.radio.value||0);
  for(const x of ratings){
   x.label.className='rating-option'+(x.n<=score?' is-selected':'');
   x.star.textContent=x.n<=score?'★':'☆';
  }
  ratingValue.textContent=score?score+' von 5 · '+words[score-1]:'Tippe auf die Sterne';
  ratingValue.className='rating-value'+(score?' has-value':'');
  feedback.hidden=true;
 }
 for(const x of ratings)x.radio.addEventListener('change',refreshRating);
 solveGroup.append(el('legend','Wurde dein Problem gelöst?'),solveRow);
 for(const [value,title,mark] of [['true','Ja','✓'],['false','Nein','×']]){
  const label=el('label',null,'solve-option'),radio=el('input'),icon=el('span',mark,'solve-mark');
  radio.type='radio';radio.name='solved';radio.value=value;radio.required=true;radio.className='rating-radio';
  icon.setAttribute('aria-hidden','true');label.append(radio,icon,el('span',title));solveRow.append(label);
  solutions.push({radio,label});
 }
 for(const x of solutions)x.radio.addEventListener('change',()=>{
  for(const q of solutions)q.label.className='solve-option'+(q.radio.checked?' is-selected':'');
  feedback.hidden=true;
 });
 const comment=el('textarea'),label=el('label','Kommentar ','review-comment');
 label.append(el('small','(optional)'),comment);
 comment.maxLength=2000;comment.placeholder='Wie war die Vermittlung durch Notdienst24? Bitte keine persönlichen Daten.';
 const publishNote=el('p','Bei einer öffentlichen Bewertung erscheinen Sterne, Problemlösung und Kommentar ohne Kontonamen auf der Demo-Startseite. Bitte keine persönlichen oder vertraulichen Angaben. Du kannst die Veröffentlichung jederzeit zurücknehmen.','publish-choice');
 const publicButton=el('button','Öffentlich bewerten','full review-submit');publicButton.type='button';
 const privateButton=el('button','Privates Feedback senden','full secondary review-submit');privateButton.type='button';
 const actions=el('div',null,'review-actions');actions.append(publicButton,privateButton);
 form.append(ratingGroup,solveGroup,label,publishNote,feedback,actions);
 form.addEventListener('submit',e=>e.preventDefault());
 async function submitReview(publish,button){
  if(accountBusy||!activeUser||!uuid.test(j.id))return;
  const rating=ratings.find(x=>x.radio.checked)?.radio.value;
  const solved=solutions.find(x=>x.radio.checked)?.radio.value;
  if(!/^[1-5]$/.test(rating||'')||!['true','false'].includes(solved)){
   feedback.textContent=!rating?'Bitte wähle eine Sternebewertung.':'Bitte gib an, ob dein Problem gelöst wurde.';
   feedback.hidden=false;(!rating?ratings[0].radio:solutions[0].radio).focus();return;
  }
  if(comment.value.length>2000){feedback.textContent='Der Kommentar darf höchstens 2000 Zeichen enthalten.';feedback.hidden=false;comment.focus();return;}
  feedback.hidden=true;
  publicButton.disabled=privateButton.disabled=true;
  try{
   await accountAction(async run=>{
    const ok=await rpc('nd24_submit_platform_review',{p_job_id:j.id,p_rating:Number(rating),p_problem_geloest:solved==='true',p_kommentar:comment.value.trim(),p_publish:publish});
    if(ok!==true)throw Error('review');if(run!==epoch)return;
    pendingFinalReview.delete(j.id);
    message('accountMsg','Deine Notdienst24-Bewertung wurde gespeichert. Vielen Dank!','ok');await loadJobs(run);
   },button);
  }finally{publicButton.disabled=privateButton.disabled=false;}
 }
 publicButton.addEventListener('click',()=>submitReview(true,publicButton));
 privateButton.addEventListener('click',()=>submitReview(false,privateButton));
 return form;
}
function reviewReceipt(j,publication){
 const box=el('div',null,'review-receipt'),stars=el('div',null,'review-receipt-stars');
 box.append(el('div','✓  Notdienst24-Bewertung gespeichert','review-receipt-head'));
 const score=publication.rating;
 const display=el('span','★'.repeat(score)+'☆'.repeat(5-score),'star-display');
 display.setAttribute('aria-hidden','true');stars.append(display,el('strong',score+' von 5 Sternen'));box.append(stars);
 box.append(el('p',publication.problem_geloest?'Problem gelöst':'Problem nicht gelöst','review-receipt-note'));
 const publicationBox=el('div',null,'review-publication');
 if(!publication||typeof publication.is_public!=='boolean'||typeof publication.kommentar!=='string'){
  publicationBox.append(el('p','Freigabestatus derzeit nicht verfügbar. Bitte aktualisieren.'));box.append(publicationBox);return box;
 }
 if(publication.kommentar.trim())box.append(el('p',publication.kommentar,'review-receipt-comment'));
 const isPublic=publication.is_public;
 publicationBox.append(el('span',isPublic?'Öffentlich freigegeben':'Privat','publication-badge'+(isPublic?' is-public':'')));
 publicationBox.append(el('p',isPublic?'Sterne, Problemlösung und Kommentar sind für Besucher der Demo-Startseite freigegeben.':'Du kannst diese Bewertung freiwillig auf der Demo-Startseite anzeigen lassen.'));
 const toggle=el('button',isPublic?'Veröffentlichung zurücknehmen':'Bewertung veröffentlichen','secondary');toggle.type='button';
 toggle.addEventListener('click',async()=>{
  if(accountBusy||!activeUser||!uuid.test(j.id))return;
  if(!isPublic&&!window.confirm('Sterne, Problemlösung und dein gespeicherter Kommentar werden ohne Kontonamen öffentlich angezeigt. Prüfe, dass der Kommentar keine persönlichen oder vertraulichen Angaben enthält. Bewertung jetzt veröffentlichen?'))return;
  await accountAction(async run=>{
   const ok=await rpc('nd24_set_platform_review_publication',{p_job_id:j.id,p_publish:!isPublic});
   if(ok!==true)throw Error('publication');if(run!==epoch)return;
   message('accountMsg',isPublic?'Die Veröffentlichung wurde zurückgenommen.':'Deine Bewertung wurde für die Demo-Startseite freigegeben.','ok');await loadJobs(run);
  },toggle);
 });
 publicationBox.append(toggle);box.append(publicationBox);
 return box;
}
function liveCustomerJob(j,completion=completionModel){
 const c=completion.cases.get(j.id);
 if(c&&j.status==='confirmed'&&j.bearbeitungsstatus==='completed'&&(!c.release_at||c.open_complaint_id))return true;
 return j.status==='pending'||j.status==='payment_pending'||j.status==='accepted'||(j.status==='confirmed'&&j.bearbeitungsstatus!=='completed');
}
function renderJobs(rows,publicationRows,completion=completionModel){
 if(!Array.isArray(rows)||rows.some(j=>!j||!uuid.test(j.id||''))||new Set(rows.map(j=>j.id)).size!==rows.length)throw Error('INVALID_JOB_LIST');
 const reviewsAvailable=Array.isArray(publicationRows)&&publicationRows.every(r=>r&&uuid.test(r.job_id)&&Number.isInteger(r.rating)&&r.rating>=1&&r.rating<=5&&typeof r.problem_geloest==='boolean'&&typeof r.is_public==='boolean'&&typeof r.kommentar==='string');
 const publications=new Map((reviewsAvailable?publicationRows:[]).map(r=>[r.job_id,r]));
 const nextCache=new Map();
 // Only exclude the detailed checkout from the ACTIVE list. Terminal jobs
 // always belong to history, independent of selection, payment panel or token.
 const detailedId=checkoutIsBound()&&checkoutData?checkoutData.id:null;
 const detailedActive=rows.some(j=>j.id===detailedId&&liveCustomerJob(j,completion)&&j.bearbeitungsstatus!=='completed');
 const finalReview=j=>{
  const c=completion.cases.get(j.id);
  if(publications.has(j.id)){pendingFinalReview.delete(j.id);return false;}
  return pendingFinalReview.has(j.id)&&reviewsAvailable&&completion.available&&
   j.status==='confirmed'&&j.bearbeitungsstatus==='completed'&&c?.acceptance_state==='accepted'&&!!c.release_at&&!c.open_complaint_id;
 };
 const active=rows.filter(j=>finalReview(j)||(liveCustomerJob(j,completion)&&(j.id!==detailedId||j.bearbeitungsstatus==='completed')));
 const past=rows.filter(j=>!finalReview(j)&&!liveCustomerJob(j,completion));
 function line(card,label,value){
  if(!value)return;
  const p=el('p');p.append(el('strong',label+' '),el('span',String(value)));card.append(p);
 }
 function prepareGroup(id,list,emptyText){
  const box=$(id),existing=Array.from(box.children),cards=[];
  if(!list.length)return {box,cards:[el('div',emptyText,'empty')]};
  for(const j of list){
   const completionCase=completion.cases.get(j.id);
   const completionComplaints=completion.complaints.filter(c=>c.job_id===j.id);
   const communicationRows=Array.from(completion.communication.values()).filter(c=>c.job_id===j.id);
   const sig=JSON.stringify([j,finalReview(j),reviewsAvailable,publications.get(j.id)||null,completion.available,completionCase||null,completionComplaints,completion.communicationAvailable,communicationRows]);
   const old=renderedJobCards.get(j.id);
   // Reuse a card only while it is actually mounted in its correct list.
   // A card moved, detached or removed by a prior render is recreated.
   if(old?.sig===sig&&old.card.dataset.jobId===j.id&&existing.includes(old.card)){
    cards.push(old.card);nextCache.set(j.id,old);continue;
   }
   const card=el('article',null,'job'),head=el('div',null,'job-head'),status=jobStatus(j,completion);
   card.dataset.jobId=j.id;
   head.append(el('span',status[0],'pill '+status[1]),el('h3',[j.gewerk||'Anfrage',j.plz?'PLZ '+j.plz:''].filter(Boolean).join(' · ')));
   card.append(head);
   line(card,'Problem:',j.beschreibung);
   line(card,'Eingegangen:',date(j.created_at));
   line(card,'Einsatzadresse:',[j.adresse,j.plz].filter(Boolean).join(', '));
   line(card,'Partner:',j.partner_name);
   if(j.abgeschlossen_am)line(card,completionCase?'Fertiggemeldet:':'Abgeschlossen:',date(j.abgeschlossen_am));
   if(Number.isInteger(j.bewertung))card.append(el('p','Frühere Handwerkerbewertung: '+j.bewertung+' von 5 Sternen (privat)','muted'));
   let reviewRenderOK=true;
   // A rating failure must never remove the underlying completed job.
   try{
    if(completionCase)card.append(completionPanel(j,completionCase,completionComplaints,completion));
    else if(!completion.available&&j.status==='confirmed'&&j.bearbeitungsstatus==='completed')
      card.append(el('p','Abnahme- und Zahlungsfreigabestatus derzeit nicht verfügbar. Bitte aktualisieren.','muted'));
    // Historische Ankunftsbeschwerden ausserhalb der Abnahmefaelle.
    // Offene Ankunftsmeldungen erscheinen weiterhin im Beschwerdebereich.
    for(const entry of communicationRows.filter(x=>x.status==='resolved'&&x.messages.length&&
         !completionComplaints.some(c=>c.id===x.id))){
      const panel=el('section',null,'nd24-a-panel');
      panel.append(el('h3','Rückmeldungen zu einer geklärten Beschwerde'));appendCustomerMessages(panel,entry);
      card.append(panel);
    }
    if(publications.has(j.id))card.append(reviewReceipt(j,publications.get(j.id)));
    else if(j.status==='confirmed'&&j.bearbeitungsstatus==='completed'&&completion.available&&(!completionCase||(completionCase.acceptance_state==='accepted'&&completionCase.release_at&&!completionCase.open_complaint_id))){
     if(reviewsAvailable){
      card.append(reviewForm(j));
      if(finalReview(j)){
       const skip=el('button','Ohne Bewertung abschließen','secondary nd24-review-skip');skip.type='button';
       skip.addEventListener('click',()=>{if(accountBusy||!activeUser)return;pendingFinalReview.delete(j.id);void loadJobs(epoch);});
       card.append(skip);
      }
     }
     else card.append(el('p','Notdienst24-Bewertungen konnten nicht geladen werden. Bitte aktualisieren.','muted'));
    }
   }catch{
    reviewRenderOK=false;
    card.append(el('p','Die Bewertungsanzeige konnte nicht geladen werden. Der Auftrag bleibt in deiner Historie.','muted'));
   }
   window.ND24DashboardLayout?.foldCard(card,{scope:'customer',id:id+':'+j.id,open:id==='jobs'&&cards.length===0,preview:j.beschreibung||''});
   cards.push(card);if(reviewRenderOK)nextCache.set(j.id,{sig,card});
  }
  return {box,cards};
 }
 // Assemble both lists completely before committing the UI.
 const groups=[
  prepareGroup('jobs',active,detailedActive?'Keine weiteren laufenden Aufträge.':'Aktuell keine laufenden Aufträge.'),
  prepareGroup('pastJobs',past,'Noch keine abgeschlossenen oder beendeten Anfragen.')
 ];
 for(const {box,cards} of groups){
  const previous=Array.from(box.children);
  if(previous.length!==cards.length||previous.some((node,i)=>node!==cards[i]))box.replaceChildren(...cards);
 }
 renderedJobCards=nextCache;
 orderText('pastJobsHeading','Meine Auftragshistorie');
 window.ND24DashboardLayout?.customerCounts(rows.filter(j=>finalReview(j)||liveCustomerJob(j,completion)).length,past.length);
}
let lastJobs=[],historySignature='',historyPollBusy=false,historyLoadSeq=0,historyReadFailed=false,lastHistoryPollAt=0;
let renderedJobCards=new Map();
const emptyCompletion=()=>({available:false,cases:new Map(),complaints:[],communicationAvailable:false,communication:new Map(),sig:'unavailable',offset:0});
let completionModel=emptyCompletion();
const pendingFinalReview=new Set();
const completionRequests=new Map();
async function readCompletion(){
 try{
  const [detail,complaints,communicationRaw]=await Promise.all([
   rpc('nd24_get_my_completion_cases_v1'),rpc('nd24_get_my_completion_complaints_v1'),
   rpc('nd24_get_my_complaint_communication_v1').catch(()=>null)
  ]);
  if(!detail||!Array.isArray(detail.cases)||!Array.isArray(complaints)||
   detail.timeout_release_enabled!==false||!Number.isFinite(Date.parse(detail.server_now)))throw Error('COMPLETION_DATA');
  const ids=new Set();
  for(const c of detail.cases){
   if(!c||!uuid.test(c.job_id||'')||ids.has(c.job_id)||!Number.isFinite(Date.parse(c.completed_at))||
      !Number.isFinite(Date.parse(c.review_after))||!['pending','accepted','declined','accepted_with_reservation'].includes(c.acceptance_state)||
      !Number.isSafeInteger(Number(c.partner_gross_cent))||Number(c.partner_gross_cent)<=0||
      (c.open_complaint_id!=null&&!uuid.test(c.open_complaint_id))||
      (c.release_at!=null&&!Number.isFinite(Date.parse(c.release_at))))throw Error('COMPLETION_CASE');
   ids.add(c.job_id);
  }
  if(complaints.some(c=>!c||!uuid.test(c.id||'')||!uuid.test(c.job_id||'')||!ids.has(c.job_id)||
     !['open','resolved'].includes(c.status)||typeof c.reviewed!=='boolean'))throw Error('COMPLETION_COMPLAINT');
  const communication=readCommunicationRows(communicationRaw);
  return {available:true,cases:new Map(detail.cases.map(c=>[c.job_id,c])),complaints,
    communicationAvailable:communication!==null,communication:communication||new Map(),
    sig:JSON.stringify([detail.cases,complaints,communication===null?null:Array.from(communication.values())]),offset:Date.parse(detail.server_now)-Date.now()};
 }catch{return emptyCompletion();}
}
function updateCompletionClocks(){
 const now=Date.now()+completionModel.offset;
 for(const n of document.querySelectorAll('[data-nd24-completion-deadline]')){
  const sec=Math.max(0,Math.ceil((Number(n.dataset.nd24CompletionDeadline)-now)/1000));
  const pad=x=>String(x).padStart(2,'0');
  n.textContent=sec?'Schutzfrist (Test): '+pad(Math.floor(sec/3600))+':'+pad(Math.floor(sec/60)%60)+':'+pad(sec%60):
    'Schutzfrist abgelaufen – automatische Freigabe bleibt im Test deaktiviert.';
 }
}
function readCommunicationRows(rows){
 if(!Array.isArray(rows))return null;
 const result=new Map(),validStamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
 for(const c of rows){
  if(!c||!uuid.test(c.id||'')||!uuid.test(c.job_id||'')||result.has(c.id)||!['open','resolved'].includes(c.status)||
     (c.acknowledged_at!==null&&!validStamp(c.acknowledged_at))||(c.last_partner_response_at!==null&&!validStamp(c.last_partner_response_at))||
     typeof c.forwarded!=='boolean'||typeof c.final_feedback_published!=='boolean'||!Array.isArray(c.messages)||
     (c.acknowledged_at===null)!==(c.last_partner_response_at===null)||
     (c.acknowledged_at!==null&&Date.parse(c.last_partner_response_at)<Date.parse(c.acknowledged_at))||
     c.messages.some((m,i)=>!m||!uuid.test(m.id||'')||!uuid.test(m.response_id||'')||m.message_no!==i+1||
        !['update','resolution'].includes(m.kind)||typeof m.message!=='string'||!m.message.trim()||m.message.length>1000||!validStamp(m.created_at))||
     new Set(c.messages.map(m=>m.id)).size!==c.messages.length||
     (c.messages.length>0&&c.acknowledged_at===null)||
     (c.final_feedback_published&&c.messages.at(-1)?.kind!=='resolution'))return null;
  // Nur die fuer den Kunden vorgesehenen Felder uebernehmen; keine
  // Originalstellungnahme oder internen Adminnotizen an die UI weitergeben.
  result.set(c.id,{id:c.id,job_id:c.job_id,status:c.status,acknowledged_at:c.acknowledged_at,
   last_partner_response_at:c.last_partner_response_at,forwarded:c.forwarded,final_feedback_published:c.final_feedback_published,
   messages:c.messages.map(m=>({id:m.id,response_id:m.response_id,message_no:m.message_no,kind:m.kind,message:m.message,created_at:m.created_at}))});
 }
 return result;
}
function customerMessage(m){
 const item=el('div',null,'nd24-a-message');
 item.append(el('p',m.kind==='resolution'?'Klärungsergebnis':'Zwischenstand','nd24-a-message-title'),
  el('p','Partner hat zurückgemeldet:','nd24-a-message-title'),el('p',m.message),
  el('p','Durch Notdienst24 zur Kundenansicht freigegeben · '+date(m.created_at),'muted'));
 return item;
}
function appendCustomerMessages(box,entry){
 if(entry.status==='open'){
  const status=!entry.forwarded?'Die Verwaltung prüft deine Beschwerde und leitet sie an den Partnerbetrieb weiter.':
   !entry.acknowledged_at?'Die Verwaltung hat deine Beschwerde weitergeleitet. Die Rückmeldung des Partners steht noch aus.':
   'Der Partnerbetrieb hat geantwortet. Die Verwaltung prüft die Rückmeldung.';
  box.append(el('p',status,'muted'));
 }
 for(const m of entry.messages)box.append(customerMessage(m));
}
function complaintCommunicationPanel(complaint,model,no){
 const group=el('details',null,'nd24-a-history-item');
 group.append(el('summary','Beschwerde '+no+' · '+(complaint.status==='resolved'?'Bearbeitung beendet':'In Bearbeitung')+' · '+date(complaint.opened_at)));
 if(complaint.customer_note)group.append(el('p','Deine Meldung: '+complaint.customer_note));
 if(!model.communicationAvailable)group.append(el('p','Rückmeldung derzeit nicht verfügbar. Bitte aktualisieren.','muted'));
 else{
  const c=model.communication.get(complaint.id);
  if(c&&c.job_id===complaint.job_id&&c.status===complaint.status)appendCustomerMessages(group,c);
  else group.append(el('p','Kommunikationsstatus derzeit nicht vollständig verfügbar. Bitte aktualisieren.','muted'));
 }
 if(complaint.status==='resolved'){
  group.append(el('p','Bearbeitung beendet am '+date(complaint.resolved_at),'nd24-a-ok'));
  if(!complaint.reviewed){
   const review=el('details',null,'nd24-a-history-item');
   review.append(el('summary','Beschwerdemanagement bewerten (freiwillig)'),completionComplaintReview(complaint));group.append(review);
  }else group.append(el('p','Dein Feedback zur Beschwerdebearbeitung wurde gespeichert.','muted'));
 }
 return group;
}
function completionPanel(j,c,complaints,model){
 const box=el('section',null,'nd24-a-panel');
 box.append(el('h3',c.open_complaint_id?'Beschwerde in Bearbeitung':c.release_at?'Abnahme und Zahlung':'Deine Abnahme ist erforderlich'));
 if(!model.available)return box;
 const sorted=[...complaints].sort((a,b)=>Date.parse(a.opened_at)-Date.parse(b.opened_at)||a.id.localeCompare(b.id));
 const target=c.open_complaint_id?sorted.find(x=>x.id===c.open_complaint_id):sorted.at(-1);
 const current=target&&model.communicationAvailable?model.communication.get(target.id):null;
 const currentOK=!!(current&&current.job_id===j.id&&current.status===target.status);
 const anyComplaint=sorted.length>0||Array.from(model.communication.values()).some(x=>x.job_id===j.id);
 if(!c.release_at&&!c.open_complaint_id&&model.communicationAvailable&&!anyComplaint){
  box.append(el('p','Der Partnerbetrieb hat deinen Auftrag als fertiggestellt gemeldet. Bitte prüfe die vereinbarte Leistung.'));
  const clock=el('p','','nd24-a-clock');clock.dataset.nd24CompletionDeadline=String(Date.parse(c.review_after));
  box.append(clock,el('p','Die 6-Stunden-Schutzfrist wird getestet. Der Ablauf führt derzeit nicht automatisch zur Abnahme oder Zahlungsfreigabe.','muted'));
 }
 if(c.open_complaint_id){
  box.append(el('p','Die Verwaltung begleitet deine Beschwerde. Eine noch nicht autorisierte Übertragung bleibt gesperrt.','nd24-a-warn'));
  if(currentOK){
   const last=current.messages.at(-1);
   if(!last||Date.parse(current.last_partner_response_at)>Date.parse(last.created_at))
    box.append(el('p',!current.forwarded?'Deine Meldung wird durch die Verwaltung geprüft.':!current.acknowledged_at?'An den Partner weitergeleitet – Rückmeldung ausstehend.':'Partner hat geantwortet – die Verwaltung prüft.'));
   if(last)box.append(customerMessage(last));
  }else box.append(el('p','Aktuelle Rückmeldung derzeit nicht vollständig verfügbar. Bitte aktualisieren.','muted'));
  if(c.transfer_state==='succeeded')box.append(el('p','Die Zahlung wurde bereits übertragen. Die Verwaltung prüft die weitere Abwicklung.'));
 }else if(c.release_at){
  box.append(el('p','Abnahme und interne Zahlungsfreigabe gespeichert.','nd24-a-ok'));
  const states={queued:'Übertragung vorgemerkt',submitting:'Übertragung wird geprüft',succeeded:'Partnerbetrag an das Stripe-Konto übertragen',review:'Übertragung wird manuell geprüft',retryable_failed:'Übertragung wird erneut geprüft'};
  box.append(el('p',states[c.transfer_state]||'Zahlungsfreigabe gespeichert; Transferstatus noch nicht bestätigt.'));
 }else if(sorted.length){
  box.append(el('p','Die Beschwerdebearbeitung ist abgeschlossen. Bitte entscheide erneut über die Abnahme. Die Schutzfrist startet nicht erneut.','nd24-a-warn'));
  if(currentOK&&current.messages.length)box.append(customerMessage(current.messages.at(-1)));
 }else if(!anyComplaint){
  if(!model.communicationAvailable)box.append(el('p','Bitte aktualisiere den Kommunikationsstatus.','muted'));
 }
 // Entscheidung zuerst, freiwillige Bewertungen und Historie erst darunter.
 if(!c.open_complaint_id){
  if(c.release_at){
   const later=el('details');later.append(el('summary','Nachträglich ein Problem melden'),completionDecision(j,c,true));box.append(later);
  }else{
   const coherent=sorted.every(x=>x.status==='resolved'&&model.communication.get(x.id)?.status==='resolved');
   if(sorted.length&&(!model.communicationAvailable||!coherent))
    box.append(el('p','Bitte aktualisiere die geprüfte Rückmeldung, bevor du erneut über die Abnahme entscheidest.','nd24-a-warn'));
   else box.append(completionDecision(j,c,false));
  }
 }
 if(sorted.length){
  const history=el('details',null,'nd24-a-history');
  history.append(el('summary','Beschwerdeverlauf und freiwillige Bewertungen ('+sorted.length+')'));
  sorted.forEach((complaint,i)=>history.append(complaintCommunicationPanel(complaint,model,i+1)));
  box.append(history);
 }
 return box;
}
function completionDecision(j,c,late){
 const form=el('form',null,'nd24-a-form');
 const group=el('fieldset');group.append(el('legend',late?'Melde einen Mangel oder ein Problem.':'Wurde die zwischen dir und dem Partnerbetrieb vereinbarte Leistung vertragsgemäß erbracht?'));
 const values=late?[['declined','Problem melden']]:[['accepted','Ja, Leistung abnehmen'],['declined','Nein, ein Problem melden'],['accepted_with_reservation','Abnahme mit Mängelvorbehalt']];
 const choices=[];
 for(const [v,label] of values){
  const l=el('label',null,'nd24-a-choice'),input=el('input');input.type='radio';input.name='completionDecision';input.value=v;input.required=true;
  l.append(input,el('span',label));group.append(l);choices.push(input);
 }
 if(late)choices[0].checked=true;
 const extra=el('fieldset');extra.append(el('legend','Hast du zusätzliche Arbeiten direkt mit dem Partnerbetrieb vereinbart? (optional)'));
 const extraChoices=[];
 for(const [v,text] of [['true','Ja'],['false','Nein']]){
  const l=el('label',null,'nd24-a-choice'),r=el('input');r.type='radio';r.name='completionExtra';r.value=v;l.append(r,el('span',text));extra.append(l);extraChoices.push(r);
 }
 extra.append(el('p','Separat vereinbarte Zusatzleistungen verändern den hier hinterlegten Zahlungsbetrag nicht.','muted'));
 const noteLabel=el('label','Bitte beschreibe den Mangel oder das Problem. Keine sensiblen Daten.','nd24-a-note'),note=el('textarea');
 note.maxLength=1000;note.rows=4;noteLabel.append(note);
 const amount=el('p','Bereits bezahlt · Freizugebender Partnerbetrag: '+orderMoney.format(Number(c.partner_gross_cent)/100),'nd24-a-amount');
 const btn=el('button',late?'Problem melden':'Abnahme erklären','full');btn.type='submit';
 const feedback=el('p','','review-error');feedback.setAttribute('role','status');
 function selected(){return choices.find(x=>x.checked)?.value||''}
 function sync(){
  const v=selected();noteLabel.hidden=v!=='declined'&&v!=='accepted_with_reservation';note.required=!noteLabel.hidden;
  extra.hidden=late||v!=='accepted';amount.hidden=v!=='accepted';
  btn.textContent=v==='accepted'?'Abnahme bestätigen und Partnerbetrag freigeben':v==='accepted_with_reservation'?'Abnahme unter Vorbehalt melden':v==='declined'?'Beschwerde melden':'Bitte Entscheidung wählen';
  btn.disabled=!v;
 }
 for(const x of choices)x.addEventListener('change',sync);
 form.append(group,extra,noteLabel,amount,feedback,btn);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(accountBusy||checkoutWrite||!activeUser||!uuid.test(j.id)||!form.reportValidity())return;
  const decision=selected(),text=decision==='accepted'?'':note.value.trim();
  if(!decision||decision!=='accepted'&&!text){feedback.textContent='Bitte beschreibe das Problem.';note.focus();return;}
  if(decision==='accepted'&&!confirm('Möchtest du die vereinbarte Leistung abnehmen und die interne Freigabe des Partnerbetrags bestätigen?'))return;
  const eVal=extraChoices.find(x=>x.checked)?.value;
  const args={p_job_id:j.id,p_decision:decision,p_extra_work:decision==='accepted'&&eVal!=null?eVal==='true':null,p_note:text};
  const key=JSON.stringify([activeUser,args]);
  if(!completionRequests.has(key))completionRequests.set(key,crypto.randomUUID());
  args.p_request_id=completionRequests.get(key);
  feedback.textContent='';
  await accountAction(async run=>{
   try{
    const result=await rpc('nd24_completion_decide_v1',args);
    if(run!==epoch)return;
    if(!result||!['accepted','pending','declined','accepted_with_reservation'].includes(result.acceptance_state))throw Error('COMPLETION_RESULT');
    completionRequests.delete(key);
    if(decision==='accepted'&&result.acceptance_state==='accepted')pendingFinalReview.add(j.id);
    else pendingFinalReview.delete(j.id);
    message('accountMsg',decision==='accepted'?'Deine Abnahme wurde gespeichert. Die Bewertung ist freiwillig.':'Deine Meldung wurde gespeichert. Die Verwaltung prüft den Vorgang.','ok');
    await loadJobs(run);
   }catch(error){
    if(run!==epoch)return;
    feedback.textContent='Vorgang nicht bestätigt. Bitte Status aktualisieren, bevor du es erneut versuchst.';
    throw error;
   }
  },btn);
 });
 sync();return form;
}
function completionComplaintReview(c){
 const form=el('form',null,'review nd24-a-review');
 form.append(el('h3','Wie zufrieden bist du mit unserem Beschwerdemanagement?'),el('p','Deine Bewertung ist freiwillig und bleibt intern.','review-intro'));
 const score=el('select');score.required=true;const first=el('option','Bitte Sterne wählen');first.value='';score.append(first);
 for(let n=5;n>=1;n--){const o=el('option','★'.repeat(n)+'☆'.repeat(5-n)+' · '+n+' von 5');o.value=String(n);score.append(o);}
 const ratingLabel=el('label','Gesamtbewertung');ratingLabel.append(score);
 const solved=el('fieldset');solved.append(el('legend','Konnten wir dein Problem lösen?'));const answers=[];
 for(const [v,txt] of [['true','Ja'],['false','Nein']]){const r=el('input');r.type='radio';r.name='complaintSolved';r.value=v;r.required=true;const l=el('label',null,'nd24-a-choice');l.append(r,el('span',txt));solved.append(l);answers.push(r);}
 const comment=el('textarea');comment.maxLength=1000;comment.rows=3;comment.placeholder='Optional: Was können wir verbessern?';
 const com=el('label','Kommentar (optional)');com.append(comment);
 const button=el('button','Beschwerdemanagement bewerten','full');button.type='submit';
 form.append(ratingLabel,solved,com,button);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!activeUser||accountBusy||!uuid.test(c.id)||!form.reportValidity())return;
  const a=answers.find(r=>r.checked)?.value;
  if(!a||!/^[1-5]$/.test(score.value))return;
  await accountAction(async run=>{
   const ok=await rpc('nd24_submit_completion_complaint_review_v1',{p_complaint_id:c.id,p_rating:Number(score.value),p_problem_solved:a==='true',p_comment:comment.value.trim()});
   if(ok!==true)throw Error('COMPLAINT_REVIEW');if(run!==epoch)return;
   message('accountMsg','Vielen Dank. Dein Feedback zum Beschwerdemanagement wurde gespeichert.','ok');await loadJobs(run);
  },button);
 });
 return form;
}

function jobSignature(rows){return JSON.stringify(rows)}
function setHistory(rows){
 lastJobs=rows;historySignature=jobSignature(rows);
 nd24ComplaintUI?.update(rows);
 stripeUI?.update(rows);
 updateCheckoutProgress();
}
function completedCheckoutInHistory(){
 const intent=checkoutIntent();
 return !!intent&&!!activeUser&&!!lastJobs.find(j=>j.id===intent.jobId&&j.status==='confirmed'&&j.bearbeitungsstatus==='completed')&&
  Array.from($('pastJobs').children).some(card=>card.dataset.jobId===intent.jobId);
}
async function refreshLiveHistory(force=false){
 if(!activeUser||accountBusy||checkoutBusy||checkoutWrite||historyPollBusy||document.visibilityState==='hidden')return;
 if(document.activeElement?.matches?.('#jobs input,#jobs textarea,#jobs select,#pastJobs input,#pastJobs textarea,#pastJobs select'))return;
 const live=lastJobs.some(j=>liveCustomerJob(j));
 const now=Date.now(),interval=force?4000:(live||historyReadFailed?10000:30000);
 if(lastHistoryPollAt&&now-lastHistoryPollAt<interval)return;
 lastHistoryPollAt=now;
 const run=epoch;historyPollBusy=true;
 try{
  const [rows,completion]=await Promise.all([rpc('nd24_get_my_customer_jobs'),readCompletion()]);
  if(run===epoch){
   if(document.activeElement?.matches?.('#jobs input,#jobs textarea,#jobs select,#pastJobs input,#pastJobs textarea,#pastJobs select'))return;
   if(force||historyReadFailed||jobSignature(rows)!==historySignature||completion.sig!==completionModel.sig)await loadJobs(run,rows,completion);
   else message('historyStatus','');
  }
 }catch{
  if(run===epoch){historyReadFailed=true;message('historyStatus','Aktueller Auftragsstatus vorübergehend nicht verfügbar. Die letzte Anzeige bleibt erhalten.','error')}
 }finally{if(run===epoch)historyPollBusy=false;}
}
async function loadJobs(run=epoch,prefetchedRows=null,prefetchedCompletion=null){
 const seq=++historyLoadSeq;
 try{
  const [rows,publications,completion]=await Promise.all([
   prefetchedRows===null?rpc('nd24_get_my_customer_jobs'):Promise.resolve(prefetchedRows),
   rpc('nd24_get_my_platform_reviews').catch(()=>null),
   prefetchedCompletion===null?readCompletion():Promise.resolve(prefetchedCompletion)
  ]);
  if(run!==epoch||seq!==historyLoadSeq)return false;
  // Commit the lists before publishing the new status. Never mark progress
  // completed while the matching history card has failed to render.
  renderJobs(rows,publications,completion);
  completionModel=completion;updateCompletionClocks();
  setHistory(rows);historyReadFailed=false;message('historyStatus','');return true;
 }catch{
  if(run===epoch&&seq===historyLoadSeq){
   historyReadFailed=true;
   message('historyStatus','Auftragshistorie konnte nicht aktualisiert werden. Die letzte bestätigte Anzeige bleibt erhalten. Bitte erneut versuchen.','error');
  }
  return false;
 }
}
async function accountAction(action,button){
  if(accountBusy||checkoutWrite||!activeUser)return;const run=epoch;accountBusy=true;
  button.disabled=true;for(const id of ['refresh','claim','saveProfile','logout'])$(id).disabled=true;
  message('accountMsg','');
  try{await action(run)}catch{if(run===epoch)message('accountMsg','Vorgang nicht möglich. Prüfe die Eingaben, deine Anmeldung und gegebenenfalls die E-Mail-Adresse der Gastanfrage.','error')}
  finally{if(run===epoch){accountBusy=false;button.disabled=false;for(const id of ['refresh','saveProfile','logout'])$(id).disabled=false;$('claim').disabled=!profile||!claimAllowed}}
}
$('emailForm').addEventListener('submit',e=>{e.preventDefault();if($('emailForm').reportValidity())signInTest($('email').value)});
$('codeForm').addEventListener('submit',e=>e.preventDefault());
// ND24: lokale Plausibilitätsprüfung. Keine Aussage über Echtheit,
// Erreichbarkeit oder Übereinstimmung von Straße, Hausnummer und PLZ.
function nd24NormalizePhone(value){
 let v=String(value??'').replace(/[\u00a0\u202f]/g,' ').trim();
 if(v.length<1||v.length>40||!/^[+0-9 ()/ .-]+$/.test(v))return null;
 v=v.replace(/^(\+49|0049)[ .-]*\(0\)/,'+49').replace(/[ ()/.-]/g,'');
 if(v.startsWith('00'))v='+'+v.slice(2);
 else if(v.startsWith('0'))v='+49'+v.slice(1);
 if(!/^\+[1-9][0-9]{6,14}$/.test(v)||v.startsWith('+49')&&!/^\+49[1-9][0-9]{4,12}$/.test(v))return null;
 return v;
}
function nd24AddressError(address,postcode){
 const a=String(address??'').replace(/[\u00a0\u202f]/g,' ').trim(), z=String(postcode??'').trim();
 if(!/^[0-9]{5}$/.test(z)||z==='00000')return 'Bitte eine fünfstellige deutsche PLZ eingeben.';
 if(a.length<3||a.length>250||/[\u0000-\u001f\u007f-\u009f]/.test(a)||
    !/\p{L}.*[0-9]+[ ]*[A-Za-z]?(?:[ ]*[-/–][ ]*[0-9]+[ ]*[A-Za-z]?)?$/u.test(a))
   return 'Bitte Straße und Hausnummer vollständig eingeben.';
 return '';
}

$('profileForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!$('profileForm').reportValidity())return;
  const name=$('name').value.trim(),phone=nd24NormalizePhone($('phone').value),address=$('address').value.trim(),plz=$('plz').value.trim();
  if(!name||Boolean(address)!==Boolean(plz)){message('accountMsg','Bitte Name und entweder die vollständige Standardadresse oder keine Standardadresse angeben.','error');return}
  if(!phone){message('accountMsg','Bitte eine plausible Telefonnummer mit Vorwahl eingeben.','error');return}
  if(address){const error=nd24AddressError(address,plz);if(error){message('accountMsg',error,'error');return}}
  await accountAction(async run=>{const result=await rpc('nd24_save_customer_profile',{p_name:name,p_telefon:phone,p_adresse:address||null,p_plz:plz||null});if(run!==epoch)return;fillProfile(result.profile);showCustomerSecurity();message('accountMsg','Dein Kundenprofil wurde gespeichert.','ok');await updateClaimPanel(run)},$('saveProfile'));
  await syncCheckout(true);
});
$('claim').addEventListener('click',async()=>{
  const token=guestToken();if(!profile||!token||!claimAllowed)return;
  await accountAction(async run=>{await rpc('nd24_claim_customer_job',{p_token:token});if(run!==epoch)return;claimAllowed=false;$('claimPanel').hidden=true;message('accountMsg','Die Anfrage wurde deinem Kundenkonto hinzugefügt.','ok');await Promise.all([loadJobs(run),updateClaimPanel(run)])},$('claim'));
});
$('refresh').addEventListener('click',async()=>{
 await accountAction(async run=>{
  if(!profile||$('profileForm').hidden){
   const result=await rpc('nd24_get_customer_profile');if(run!==epoch)return;
   fillProfile(result.profile);showCustomerSecurity();
  }
  await loadJobs(run);if(run!==epoch)return;
  await updateClaimPanel(run);
 },$('refresh'));
 if(!completedCheckoutInHistory())await syncCheckout(true);
});
$('logout').addEventListener('click',async()=>{
  if(accountBusy||checkoutWrite)return;

  accountBusy=true;
  $('logout').disabled=true;
  try{
    const {error}=await client.auth.signOut({scope:'local'});
    if(error)throw error;
    loginScreen();
    // Erst nach bestätigter Abmeldung zur Hauptseite wechseln.
    // Replace ersetzt den aktuellen Konto-Eintrag im Browserverlauf.
    if(!checkoutIntent())window.location.replace('./index.html');
  }catch{
    message(activeUser?'accountMsg':'authMsg','Abmelden fehlgeschlagen. Bitte erneut versuchen.','error');
  }finally{accountBusy=false;$('logout').disabled=false}
});
// Kundenkonto – freiwilliger Passkey, E-Mail-Code bleibt verfügbar.
let customerKeysEnabled=false;
function showCustomerSecurity(){
 if(!$('ckPanel'))return;
 $('ckPanel').hidden=true;
 $('ckFallback').hidden=true;
}
function clearKeys(){
 if(!$('ckPanel'))return;
 $('ckFallback').hidden=true;$('ckList').replaceChildren();$('ckPanel').open=false;$('ckPanel').hidden=true;
 message('ckMsg','');$('ckAdd').disabled=false;$('ckReload').disabled=false;$('ckOthers').disabled=false;
}
function setupCustomerKeys(){
 if(!$('ckPanel'))return;
 const auth=client.auth;
 const supported=!!(window.isSecureContext&&window.PublicKeyCredential&&window.navigator?.credentials&&
   typeof auth.signInWithPasskey==='function'&&typeof auth.registerPasskey==='function');
 customerKeysEnabled=!!(auth.passkey?.list&&auth.passkey?.update&&auth.passkey?.delete);
 $('ckLoginBox').hidden=!supported;
 $('ckAdd').hidden=!supported||!customerKeysEnabled;
 $('ckReload').hidden=!customerKeysEnabled;
 $('ckSupport').hidden=supported&&customerKeysEnabled;
 if(!customerKeysEnabled)$('ckSupport').textContent='Die Passkey-Verwaltung ist nicht verfügbar. Bitte lade die Seite neu. Die Anmeldung per E-Mail bleibt möglich.';
 $('ckLogin').addEventListener('click',async()=>{
  if(!supported||requestBusy||activeUser)return;
  setAuthBusy(true);message('authMsg','Bestätige die Anmeldung auf deinem Gerät.');
  try{
   const {data,error}=await auth.signInWithPasskey();
   if(error||!data?.session||!data.user?.id)throw error||Error();
   message('authMsg','');await enterAccount(data.user);
  }catch{
   message('authMsg','Passkey-Anmeldung nicht abgeschlossen. Versuche es erneut oder nutze den E-Mail-Code.','error');
  }finally{setAuthBusy(false)}
 });
 $('ckPanel').addEventListener('toggle',()=>{if($('ckPanel').open)return manageKeys('list')});
 $('ckReload').addEventListener('click',()=>manageKeys('list'));
 $('ckAdd').addEventListener('click',()=>manageKeys('add'));
 $('ckOthers').addEventListener('click',()=>manageKeys('others'));
}
async function manageKeys(op,key,version){
 if(!activeUser||accountBusy||(!customerKeysEnabled&&op!=="others")||!$('ckPanel').open||version!=null&&version!==epoch)return;
 const uid=activeUser,run=epoch,valid=()=>run===epoch&&activeUser===uid;
 const list=$('ckList'),auth=client.auth;
 let label;
 if(op==='rename'){
  const value=window.prompt('Name des Passkeys (maximal 120 Zeichen)',key.friendly_name||'');
  if(value===null)return;
  label=value.trim();
  if(!label||label.length>120||/[\x00-\x1f\x7f]/.test(label)){message('ckMsg','Bitte gib einen Namen mit 1 bis 120 Zeichen ein.','error');return}
 }
 if(op==='delete'&&!window.confirm('Passkey „'+(key.friendly_name||'Ohne Namen')+'“ · '+key.id.slice(0,8)+' wirklich entfernen?\n'+
  (list.children.length===1?'Dies ist der letzte angezeigte Passkey. Prüfe zuerst deinen E-Mail-Zugang.\n':'')+
  'Das gilt für alle synchronisierten Geräte und alle Bereiche dieses Kontos. Offene Sitzungen bleiben bestehen.'))return;
 if(op==='others'&&!window.confirm('Alle anderen Sitzungen dieses Kontos abmelden? Auch andere Bereiche desselben Kontos sind betroffen. Hier bleibst du angemeldet. Passkeys und Push-Abos bleiben bestehen.'))return;
 if(!valid())return;
 accountBusy=true;
 const locks=['ckAdd','ckReload','ckOthers','logout','refresh','saveProfile','claim'];
 for(const id of locks)$(id).disabled=true;
 let saved='';
 message('ckMsg',op==='add'?'Bestätige den neuen Passkey auf deinem Gerät.':op==='list'?'Passkeys werden geladen …':'Änderung wird bestätigt …');
 try{
  if(op==='others'){
   const res=await auth.getUser();
   if(!valid())return;
   if(res.error||res.data?.user?.id!==uid)throw Error();
   const done=await auth.signOut({scope:'others'});
   if(!done||done.error)throw Error();
   if(valid())message('ckMsg','Andere Sitzungen können ihren Zugang nicht mehr verlängern. Bereits angezeigte Daten können noch sichtbar sein.','ok');
   return;
  }
  list.replaceChildren();
  if(op==='add'){
   const {data,error}=await auth.registerPasskey();
   if(error||!data?.id)throw error||Error();
   saved='Passkey eingerichtet. ';
  }else if(op==='delete'||op==='rename'){
   const args={passkeyId:key.id};
   const result=op==='delete'?await auth.passkey.delete(args):await auth.passkey.update({...args,friendlyName:label});
   if(!result||result.error)throw Error();
   saved=op==='delete'?'Passkey entfernt. ':'Name gespeichert. ';
  }
  if(!valid())return;
  const {data,error}=await auth.passkey.list();
  if(!valid())return;
  if(error||!Array.isArray(data)||data.some(k=>!k||typeof k.id!=='string'||!k.id))throw Error();
  message('ckMsg',saved+(data.length===0?'Noch kein Passkey eingerichtet.':data.length===1?'1 Passkey registriert.':data.length+' Passkeys registriert.'),saved?'ok':'');
  for(const item of data){
   const row=el('div',null,'ck-row'),title=(item.friendly_name||'Passkey')+' · '+item.id.slice(0,8);
   const actions=el('div',null,'actions');
   for(const [type,text] of [['rename','Umbenennen'],['delete','Entfernen']]){
    const button=el('button',text,type==='delete'?'ck-remove':'secondary');
    button.type='button';button.setAttribute('aria-label',text+' – '+title);
    button.addEventListener('click',()=>{if(valid()&&list.children.length)return manageKeys(type,item,run)});
    actions.append(button);
   }
   row.append(el('strong',title),el('p','Erstellt am '+(date(item.created_at)||'–')+' · Zuletzt genutzt '+(date(item.last_used_at)||'–'),'muted'),actions);
   list.append(row);
  }
 }catch{
  if(valid())message('ckMsg',saved||op==='list'?saved+'Liste konnte nicht geladen werden. Bitte aktualisieren.':op==='add'?'Einrichtung nicht bestätigt. Prüfe die Liste oder versuche es mit einem anderen Passwortmanager.':'Änderung nicht bestätigt. Bitte prüfe die Verbindung und versuche es erneut.','error');
 }finally{
  if(valid()){
   accountBusy=false;
   for(const id of locks)$(id).disabled=false;
   $('claim').disabled=!profile||!claimAllowed;
  }
 }
}

// Authenticated checkout. Routing IDs are untrusted; ownership, offer and
// deadline are revalidated on the server. No real payment is made here.
let checkoutData=null,checkoutOwner=null,checkoutBusy=false,checkoutWrite=false,
 checkoutBlocked=false,checkoutFresh=false,checkoutOffset=0,checkoutNote='',checkoutShown='';
const orderMoney=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
function resetCheckoutRuntime(){
 stripeUI?.reset();checkoutMode=null;
 checkoutData=null;checkoutOwner=null;checkoutBusy=false;checkoutWrite=false;
 checkoutBlocked=false;checkoutFresh=false;checkoutOffset=0;checkoutNote='';checkoutShown='';
 lastJobs=[];historySignature='';historyPollBusy=false;historyReadFailed=false;lastHistoryPollAt=0;historyLoadSeq++;renderedJobCards.clear();completionModel=emptyCompletion();completionRequests.clear();pendingFinalReview.clear();
 $('checkoutFinished').hidden=true;orderText('pastJobsHeading','Meine Auftragshistorie');
 $('contactSettings').open=false;
 $('checkoutConsent').checked=false;
 $('checkoutDetails').replaceChildren();$('checkoutOfferChoice').replaceChildren();
 $('checkoutAlternatives').hidden=true;$('checkoutOrder').hidden=true;
 $('checkoutProgress').hidden=true;$('checkoutClock').hidden=true;
 $('checkoutCancel').hidden=true;$('checkoutRetry').hidden=true;
}
function orderPrice(o){
 const a=['anfahrt','notdienstzuschlag','arbeitspreis','materialpauschale','mwst','vermittlungsgebuehr']
  .map(k=>o?.[k]!=null&&o[k]!==''&&Number.isFinite(Number(o[k]))&&Number(o[k])>=0?Number(o[k]):null);
 if(a.some(x=>x===null)||a[4]>100)return null;
 const [travel,extra,hour,material,tax,fee]=a,cents=n=>Math.round((n+Number.EPSILON)*100);
 const net=cents(travel)+cents(extra)+cents(hour)+cents(material),vat=Math.round(net*tax/100);
 return {travel,extra,hour,material,tax,fee,net:net/100,vat:vat/100,gross:(net+vat)/100,total:(net+vat+cents(fee))/100};
}
function orderArrival(o){
 const start=Date.parse(o?.angebot_erstellt_am),mins=Number(o?.ankunft_minuten);
 if(!Number.isFinite(start)||!Number.isInteger(mins)||mins<1||mins>1440)return 'Geplante Ankunft nicht verfügbar';
 const d=new Date(start+mins*60000);
 return 'Geplante Ankunft: '+d.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'})+' · '+
  d.toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+' Uhr';
}
function checkoutNow(){return Date.now()+checkoutOffset}
function checkoutPending(){
 return checkoutFresh&&checkoutData?.status==='pending'&&
  Number.isFinite(Date.parse(checkoutData.deadline))&&Date.parse(checkoutData.deadline)>checkoutNow();
}
function availableCheckoutOffers(){
 if(!checkoutPending())return [];
 return (Array.isArray(checkoutData.offers)?checkoutData.offers:[]).filter(o=>
  uuid.test(o.id||'')&&o.status==='offered'&&orderPrice(o)&&Date.parse(o.expires_at)>checkoutNow());
}
function currentCheckoutOffer(){
 const intent=checkoutIntent();
 if(checkoutData?.status==='confirmed')return checkoutData.offers?.find(o=>o.status==='selected')||null;
 return availableCheckoutOffers().find(o=>o.id===intent?.offerId)||null;
}
function checkoutContext(){
 const intent=checkoutIntent(),token=guestToken();
 if(!intent||!token||!activeUser||!profile)return null;
 return {jobId:intent.jobId,offerId:intent.offerId,token,userId:activeUser,run:epoch};
}
function orderContextValid(s,checkSelection=false){
 const now=checkoutContext();
 return !!s&&!!now&&s.run===now.run&&s.userId===now.userId&&s.token===now.token&&
  s.jobId===now.jobId&&(!checkSelection||s.offerId===now.offerId);
}
function checkoutIsBound(){
 const ctx=checkoutContext();
 return !!ctx&&checkoutOwner?.jobId===ctx.jobId&&checkoutOwner?.userId===ctx.userId&&checkoutOwner?.token===ctx.token;
}
function orderText(id,value){if($(id).textContent!==value)$(id).textContent=value}
function renderOrderOffer(o){
 const card=el('div',null,'order-detail'),c=orderPrice(o);
 card.append(el('h3',o.partner_name||'Partnerbetrieb'),el('p',orderArrival(o),'order-eta'));
 if(c){
  const t=el('table',null,'order-prices');t.setAttribute('aria-label','Preisübersicht für eine Arbeitsstunde');
  for(const [label,amount,total] of [
   ['Anfahrt netto',c.travel],['Notdienstzuschlag netto',c.extra],['Arbeitspreis pro Stunde netto',c.hour],
   ['Materialpauschale netto',c.material],['Zwischensumme netto',c.net],['MwSt. ('+c.tax+' %)',c.vat],
   ['Handwerkerkosten brutto (1 Std.)',c.gross],['Vermittlungsgebühr (Demo)',c.fee],['Beispiel-Gesamtpreis',c.total,true]
  ]){
   const row=el('tr',null,total?'order-total':''),th=el('th',label);th.scope='row';
   row.append(th,el('td',orderMoney.format(amount)));t.append(row);
  }
  card.append(t,el('p','Weitere Arbeitszeit oder zusätzlicher Materialbedarf werden separat mit dem Fachbetrieb abgestimmt.','small muted'));
 }
 if(checkoutData?.status==='confirmed'&&o.status==='selected'&&o.partner_phone)card.append(el('p','Telefon: '+o.partner_phone));
 return card;
}
function updateCheckoutProgress(){
 if(checkoutMode==='stripe_sandbox'){$('checkoutProgress').hidden=true;$('checkoutPanel').hidden=true;$('checkoutFinished').hidden=true;return}
 const finished=completedCheckoutInHistory();
 $('checkoutFinished').hidden=!finished;
 if(finished){$('checkoutPanel').hidden=true;$('checkoutProgress').hidden=true;return}
 if(!checkoutData||checkoutData.status!=='confirmed'||!checkoutIsBound()){$('checkoutProgress').hidden=true;return}
 $('checkoutPanel').hidden=false;
 $('checkoutProgress').hidden=false;
 const row=lastJobs.find(j=>j.id===checkoutData.id);
 const stage=row?.bearbeitungsstatus==='completed'?2:row?.bearbeitungsstatus==='in_progress'?1:0;
 for(const [i,id] of ['orderConfirmed','orderWorking','orderComplete'].entries()){
  const node=$(id);node.className=i<stage?'done':i===stage?'current':'';
  if(i===stage)node.setAttribute('aria-current','step');else node.removeAttribute('aria-current');
 }
 orderText('checkoutProgressText',stage===2?'Der Partner hat den Auftrag abgeschlossen. Die Bewertung ist in deiner Auftragshistorie verfügbar.':
  stage===1?'Der Partner hat mit der Bearbeitung begonnen.':'Der Auftrag wurde dem Partner zugeordnet. Die geplante Ankunft findest du oben.');
}
function updateOrderControls(){
 if(checkoutMode!=='demo'){$('checkoutOrder').hidden=true;$('checkoutConfirm').disabled=true;$('checkoutConsent').disabled=true;return}
 const ctx=checkoutContext(),bound=checkoutIsBound(),o=currentCheckoutOffer(),
  pending=bound&&checkoutPending(),ready=pending&&!!o;
 const locked=checkoutBusy||accountBusy||checkoutWrite;
 $('checkoutOrder').hidden=!ready;
 $('checkoutConsent').disabled=!ready||locked;
 $('checkoutConfirm').disabled=!ready||locked||!$('checkoutConsent').checked;
 $('checkoutCancel').hidden=!(bound&&checkoutData?.status==='pending');
 $('checkoutCancel').disabled=!pending||locked||!Number.isInteger(checkoutData?.search_round);
 $('checkoutRetry').disabled=locked;
 $('checkoutOfferChoice').disabled=locked||!pending;
 $('checkoutClock').hidden=!bound||checkoutData?.status!=='pending';
 if(!$('checkoutClock').hidden){
  const end=Date.parse(checkoutData.deadline),sec=Number.isFinite(end)?Math.max(0,Math.ceil((end-checkoutNow())/1000)):0;
  orderText('checkoutClock','Suchzeit '+String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0'));
  if(sec===0){$('checkoutConsent').checked=false;$('checkoutOrder').hidden=true;$('checkoutConfirm').disabled=true}
 }
 if(ctx&&bound&&checkoutData?.status==='pending'&&!checkoutPending()&&checkoutFresh){
  orderText('checkoutMessage','Die Suchzeit ist abgelaufen. Der endgültige Status wird geprüft.');
 }
}
function renderCheckoutData(){
 renderCheckoutIntro();
 if(!checkoutIsBound()||!checkoutData)return;
 const data=checkoutData,offer=currentCheckoutOffer(),offers=availableCheckoutOffers();
 const fingerprint=JSON.stringify([data.status,offer,offers.map(o=>[o.id,o.partner_name,orderPrice(o)?.total,orderArrival(o)])]);
 if(checkoutShown!==fingerprint){
  checkoutShown=fingerprint;
  $('checkoutConsent').checked=false;
  $('checkoutDetails').replaceChildren(...(offer?[renderOrderOffer(offer)]:[]));
  const select=$('checkoutOfferChoice');select.replaceChildren();
  if(!offer){const placeholder=el('option','Bitte ein verfügbares Angebot wählen');placeholder.value='';placeholder.disabled=true;select.append(placeholder)}
  for(const o of offers){const item=el('option',(o.partner_name||'Partnerbetrieb')+' · '+orderMoney.format(orderPrice(o).total));item.value=o.id;select.append(item)}
  select.value=offer?.id||'';
 }
 $('checkoutAlternatives').hidden=!(data.status==='pending'&&offers.length&&(offers.length>1||!offer));
 $('checkoutRetry').hidden=checkoutFresh||data.status==='confirmed';
 if(data.status==='confirmed'){
  orderText('checkoutHeading','Dein bestätigter Demo-Auftrag');
  orderText('checkoutMessage','Demo-Auftrag erfolgreich bestätigt. Es wurde kein Geld abgebucht.');
 }else if(data.status==='timeout'){
  orderText('checkoutHeading',data.search_closed===true?'Suche beendet':'Suche wird beendet');
  orderText('checkoutMessage',data.search_closed===true?'Die Anfrage wurde nicht beauftragt. Es entstehen keine Kosten.':'Die Angebotszeit ist abgelaufen. Der endgültige Abschluss wird geprüft.');
 }else {
  orderText('checkoutHeading','Dein ausgewähltes Angebot');
  orderText('checkoutMessage',checkoutNote||(!checkoutFresh?'Angebotsstatus momentan nicht verfügbar. Bitte erneut prüfen.':
   !offer?'Das ausgewählte Angebot ist nicht mehr verfügbar. Wähle bei Bedarf ein anderes Angebot.':
    'Die Anfrage ist deinem Kundenkonto zugeordnet. Prüfe die Konditionen und bestätige anschließend ausdrücklich.'));
 }
 updateCheckoutProgress();updateOrderControls();
}
function acceptCheckoutData(data,ctx){
 if(!orderContextValid(ctx)||data?.id!==ctx.jobId||!['pending','confirmed','timeout'].includes(data.status))throw Error('CHECKOUT_STATUS');
 const server=Date.parse(data.server_now);
 if(Number.isFinite(server))checkoutOffset=server-Date.now();
 const changed=checkoutData?.status!==data.status;
 checkoutData=data;checkoutFresh=true;checkoutNote='';
 renderCheckoutData();return changed;
}
async function syncCheckout(force=false){
 const ctx=checkoutContext();
 if(!ctx){renderCheckoutIntro();return}
 if(checkoutMode==='stripe_sandbox'&&checkoutIsBound()){
  if(force)void stripeUI?.refresh(true);
  renderCheckoutIntro();return;
 }
 if(accountBusy||checkoutBusy||checkoutWrite||(!force&&(checkoutBlocked||checkoutData?.status==='confirmed'||(checkoutData?.status==='timeout'&&checkoutData.search_closed===true))))return;
 checkoutBusy=true;checkoutNote='';checkoutBlocked=false;updateOrderControls();
 try{
  if(!checkoutIsBound()){
   orderText('checkoutMessage','Anmeldung und Zuordnung werden geprüft …');
   const {data,error}=await client.auth.getUser();
   if(error||data?.user?.id!==ctx.userId)throw Error('AUTH');
   if(!orderContextValid(ctx))return;
   const linked=await rpc('nd24_claim_customer_job',{p_token:ctx.token});
   if(!orderContextValid(ctx))return;
   if(linked!==ctx.jobId)throw Error('OWNERSHIP');
   checkoutOwner={jobId:ctx.jobId,userId:ctx.userId,token:ctx.token};
  }
  const mode=await rpc('nd24_get_customer_stripe_checkout',{p_job_id:ctx.jobId});
  if(!orderContextValid(ctx))return;
  if(mode?.id!==ctx.jobId||!['demo','stripe_sandbox'].includes(mode.mode))throw Error('PAYMENT_MODE');
  if(mode.mode==='stripe_sandbox'){
   if(!stripeUI)throw Error('STRIPE_UI_UNAVAILABLE');
   checkoutMode='stripe_sandbox';checkoutData=null;checkoutFresh=false;checkoutBlocked=true;
   stripeUI.prefer(ctx.jobId,ctx.offerId);
   renderCheckoutIntro();
   await loadJobs(ctx.run);
   return;
  }
  checkoutMode='demo';
  const status=await rpc('nd24_customer_offers_status',{p_token:ctx.token});
  if(!orderContextValid(ctx))return;
  const changed=acceptCheckoutData(status,ctx);
  if(changed)await loadJobs(ctx.run);
 }catch{
  if(!orderContextValid(ctx))return;
  checkoutFresh=false;$('checkoutConsent').checked=false;
  if(!checkoutIsBound()){
   checkoutBlocked=true;checkoutData=null;checkoutShown='';$('checkoutDetails').replaceChildren();
   orderText('checkoutMessage','Die Anfrage konnte nicht diesem Kundenkonto zugeordnet werden. Bitte prüfe die E-Mail-Adresse oder melde dich mit dem richtigen Konto an.');
  }else{
   checkoutNote='Der Angebotsstatus konnte nicht geprüft werden. Keine Bestätigung möglich, bis die Verbindung wiederhergestellt ist.';
   orderText('checkoutMessage',checkoutNote);
  }
  $('checkoutRetry').hidden=false;
 }finally{if(ctx.run===epoch){checkoutBusy=false;updateOrderControls()}}
}
function changeCheckoutOffer(id){
 if(checkoutBusy||checkoutWrite||accountBusy||!checkoutIsBound()||!availableCheckoutOffers().some(o=>o.id===id))return;
 const intent=checkoutIntent();
 try{sessionStorage.setItem(CHECKOUT_KEY,JSON.stringify({...intent,offerId:id}))}
 catch{checkoutFresh=false;orderText('checkoutMessage','Auswahl konnte nicht gespeichert werden. Bitte erneut prüfen.');updateOrderControls();return}
 checkoutShown='';checkoutNote='';renderCheckoutData();
}
async function confirmCheckout(){
 if(checkoutMode!=='demo')return;
 const ctx=checkoutContext(),offer=currentCheckoutOffer();
 if(!ctx||!offer||!checkoutPending()||!checkoutIsBound()||!$('checkoutConsent').checked||checkoutBusy||accountBusy||checkoutWrite)return;
 checkoutWrite=true;checkoutBusy=true;checkoutNote='';updateOrderControls();
 orderText('checkoutMessage','Bestellung wird abschließend geprüft …');
 try{
  const verified=await client.auth.getUser();
  if(verified.error||verified.data?.user?.id!==ctx.userId||!orderContextValid(ctx,true)||!checkoutPending()||!$('checkoutConsent').checked)throw Error('AUTH_OR_OFFER');
  const data=await rpc('nd24_confirm_customer_offer',{p_token:ctx.token,p_offer_id:ctx.offerId,p_demo_payment_confirmed:true});
  if(!orderContextValid(ctx,true))return;
  if(data?.id!==ctx.jobId||data.status!=='confirmed'||!data.offers?.some(o=>o.status==='selected'&&o.id===ctx.offerId))throw Error('CONFIRM_NOT_VERIFIED');
  acceptCheckoutData(data,ctx);
  await loadJobs(ctx.run);
 }catch{
  if(!orderContextValid(ctx))return;
  checkoutFresh=false;$('checkoutConsent').checked=false;
  orderText('checkoutMessage','Die Bestätigung konnte nicht sicher festgestellt werden. Der Status wird erneut geprüft. Bitte nicht erneut bestellen, bevor der Status feststeht.');
  $('checkoutRetry').hidden=false;
 }finally{
  if(ctx.run===epoch){checkoutWrite=false;checkoutBusy=false;updateOrderControls();if(!checkoutFresh)syncCheckout(true)}
 }
}
async function cancelCheckout(){
 if(checkoutMode!=='demo')return;
 const ctx=checkoutContext(),round=checkoutData?.search_round;
 if(!ctx||!checkoutIsBound()||!checkoutPending()||!Number.isInteger(round)||checkoutBusy||accountBusy||checkoutWrite)return;
 if(!window.confirm('Anfrage wirklich abbrechen? Alle Angebote verfallen. Es entstehen keine Kosten.'))return;
 checkoutWrite=true;checkoutBusy=true;updateOrderControls();
 try{
  const data=await rpc('nd24_cancel_open_search',{p_token:ctx.token,p_expected_round:round});
  if(!orderContextValid(ctx))return;
  acceptCheckoutData(data,ctx);
  if(data.status!=='timeout'||data.search_closed!==true)orderText('checkoutMessage','Die Beendigung wurde noch nicht bestätigt. Bitte Status erneut prüfen.');
  await loadJobs(ctx.run);
 }catch{
  if(!orderContextValid(ctx))return;
  checkoutFresh=false;$('checkoutConsent').checked=false;
  orderText('checkoutMessage','Abbruch nicht bestätigt. Der aktuelle Status wird erneut geprüft.');$('checkoutRetry').hidden=false;
 }finally{if(ctx.run===epoch){checkoutWrite=false;checkoutBusy=false;updateOrderControls();if(!checkoutFresh)syncCheckout(true)}}
}
$('checkoutConsent').addEventListener('change',updateOrderControls);
$('checkoutConfirm').addEventListener('click',confirmCheckout);
$('checkoutCancel').addEventListener('click',cancelCheckout);
$('checkoutRetry').addEventListener('click',()=>syncCheckout(true));
$('checkoutOfferChoice').addEventListener('change',()=>changeCheckoutOffer($('checkoutOfferChoice').value));

async function initialize(){
  if(!window.supabase){$('loading').textContent='Die Anmeldung konnte nicht geladen werden. Bitte lade die Seite erneut.';return}
  try{
    try{window.localStorage.removeItem('nd24-online-test-nd24-customer-auth-v1')}catch{}
    client=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storage:window.sessionStorage,storageKey:'nd24-online-test-nd24-customer-auth-v2-tab',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
    renderCheckoutIntro();
    try{/* Passkeys bleiben deaktiviert. */}catch{
      if($('ckPanel')){
       $('ckLoginBox').hidden=true;$('ckAdd').hidden=true;$('ckReload').hidden=true;$('ckOthers').hidden=true;
       $('ckSupport').hidden=false;$('ckSupport').textContent='Die Sicherheitsfunktionen konnten nicht geladen werden. Bitte aktualisiere die Seite.';
      }
    }
    client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'&&activeUser)loginScreen();else if(event==='SIGNED_IN'&&activeUser&&session?.user?.id!==activeUser)window.location.reload()});
    const {data,error}=await client.auth.getSession();if(error)throw error;
    if(data?.session){
      const res=await client.auth.getUser();if(res.error||!res.data?.user){loginScreen();message('authMsg','Bitte melde dich erneut an.','error');return}
      await enterAccount(res.data.user)
    }else loginScreen();
    tick=setInterval(cooldown,1000);
    setInterval(updateOrderControls,1000);
    setInterval(updateCompletionClocks,1000);
    setInterval(()=>{if(document.visibilityState!=='hidden')syncCheckout(false)},5000);
    const syncStatus=$('nd24CustomerSync');
    let syncTimer=0;
    function reportSync(text){clearTimeout(syncTimer);syncStatus.textContent=text;syncStatus.hidden=!text;
      if(text)syncTimer=setTimeout(()=>{syncStatus.hidden=true;syncStatus.textContent=''},4000);
    }
    function editingOrder(){return !!document.activeElement?.matches?.('#jobs input,#jobs textarea,#jobs select,#pastJobs input,#pastJobs textarea,#pastJobs select,#profileForm input,#profileForm textarea,#profileForm select,#nd24StripePanel select,#nd24StripePanel input,#nd24ComplaintPanel textarea,#nd24ComplaintPanel input,#nd24ComplaintPanel select');}
    let recoveryAt=0;
    async function refreshQuietly(force=false,gesture=false){
      if(!activeUser||accountBusy||checkoutBusy||checkoutWrite||historyPollBusy||document.visibilityState==='hidden'||editingOrder())return;
      // Recover transient initial profile-read failure; never overwrite a visible draft.
      if($('profileForm').hidden){
        if(Date.now()-recoveryAt<15000)return;
        recoveryAt=Date.now();
        $('refresh').click();
        return;
      }
      if(gesture)reportSync('Aufträge werden geprüft …');
      const run=epoch;await refreshLiveHistory(force);
      if(run!==epoch)return;
      if(force)await syncCheckout(false);
      if(gesture&&run===epoch)reportSync(historyReadFailed?'Verbindung vorübergehend nicht verfügbar.':'');
    }
    setInterval(()=>{void refreshQuietly()},10000);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){syncCheckout(false);void refreshQuietly(true)}});
    window.addEventListener('pageshow',e=>{if(e.persisted)void refreshQuietly(true)});
    window.addEventListener('online',()=>{void refreshQuietly(true)});
    window.ND24DashboardLayout?.attachPullRefresh($('account'),()=>refreshQuietly(true,true),reportSync);
  }catch{loginScreen();message('authMsg','Die Verbindung zur Anmeldung konnte nicht hergestellt werden. Bitte versuche es später erneut.','error');$('send').disabled=!client}
}
initialize();
