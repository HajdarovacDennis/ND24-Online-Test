'use strict';
(() => {
 const key = "sb_publishable_UM3U58Hl3B-xsPzUWV_W9Q_O4z3WvED";
 const exactOrigin = "https://hajdarovacdennis.github.io";
 const pathPrefix = "/ND24-Online-Test/";
 const apiUrl = "https://uuajrwzfqktrgxpwfuam.supabase.co";
 const ready = location.origin === exactOrigin && location.pathname.startsWith(pathPrefix)
    && /^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key);
 const customerKeys = [
   'nd24-online-test-nd24_customer_demo_token_v2',
   'nd24-online-test-nd24_customer_demo_token_v1',
   'nd24-online-test-nd24_checkout_intent_v1',
   'nd24-online-test-nd24_customer_previous_requests_v1',
   'nd24-online-test-nd24_stripe_return_job_v1'
 ];
 const ownerKey='nd24-online-test-customer-owner-v1';
 function clearCustomer(){
   customerKeys.forEach(k=>sessionStorage.removeItem(k));
   sessionStorage.removeItem(ownerKey);
 }
 function bindCustomer(user){
   if(sessionStorage.getItem(ownerKey)!==user){clearCustomer();sessionStorage.setItem(ownerKey,user);}
 }
 window.ND24_LOCAL_CONFIG=Object.freeze({ready,apiUrl,publicKey:ready?key:'',clearCustomer,bindCustomer});
 if(!ready && !['/ND24-Online-Test/','/ND24-Online-Test/index.html'].includes(location.pathname)){
   document.addEventListener('DOMContentLoaded',()=>{
    const body=document.body;body.replaceChildren();
    const p=document.createElement('p');p.textContent='Online-Test nicht konfiguriert. Bitte nur die freigegebene Test-URL verwenden.';
    p.style.cssText='padding:24px;font:18px system-ui';body.append(p);
   });
 }
})();
