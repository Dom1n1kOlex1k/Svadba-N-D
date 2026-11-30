/* Svadba N&D: Supabase backend (prihlásenie e-mailom + zdieľané údaje v reálnom čase).
   Poskytuje rovnaké rozhranie ako pôvodné úložisko: db.collection(c).doc(id).set/update/delete/onSnapshot, db.doc('c/id'). */
(function(){
  'use strict';
  const CACHE='svadba-cache-v1';
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function note(msg){let t=document.getElementById('toast');if(!t){t=document.createElement('div');t.id='toast';t.setAttribute('role','status');document.body.appendChild(t)}t.textContent=msg;t.classList.add('on');clearTimeout(note.h);note.h=setTimeout(()=>t.classList.remove('on'),4000)}

  function banner(msg){let b=document.getElementById('sbbanner');if(!b){b=document.createElement('div');b.id='sbbanner';b.setAttribute('role','alert');b.style.cssText='position:fixed;left:0;right:0;top:0;z-index:2000;background:#fbeae7;color:#7a271e;border-bottom:2px solid #a1352b;padding:12px 16px;font:15px/1.45 Raleway,system-ui,sans-serif';document.body.appendChild(b)}b.textContent=msg}
  /* ---------- data adapter ---------- */
  function sbDb(sb){
    const st={},L=[];let ready=false;
    try{const c=JSON.parse(localStorage.getItem(CACHE)||'null');if(c&&typeof c==='object')Object.assign(st,c)}catch(e){}
    const hadCache=Object.keys(st).length>0;
    const col=c=>st[c]=st[c]||{};
    const save=()=>{try{localStorage.setItem(CACHE,JSON.stringify(st))}catch(e){}};
    const clone=d=>JSON.parse(JSON.stringify(d));
    const snapC=c=>({docs:Object.entries(col(c)).map(([id,d])=>({id,exists:true,data:()=>clone(d)}))});
    const snapD=(c,id)=>{const d=col(c)[id];return{id,exists:!!d,data:()=>d?clone(d):undefined}};
    const fire=l=>{try{l.cb(l.id?snapD(l.c,l.id):snapC(l.c))}catch(e){console.error(e)}};
    const emit=c=>{clearTimeout(emit.t);emit.t=setTimeout(save,400);if(!ready&&!hadCache)return;L.forEach(l=>{if(l.c===c)fire(l)})};
    const fail=e=>{console.error(e);note('Zmena sa neuložila: '+((e&&e.message)||'skontrolujte pripojenie'))};
    async function load(){
      const all=[];for(let from=0;;from+=1000){const{data,error}=await sb.from('docs').select('col,id,data').order('col').order('id').range(from,from+999);if(error)throw error;all.push(...data);if(data.length<1000)break}
      const cols=new Set([...Object.keys(st),...all.map(r=>r.col),...L.map(l=>l.c)]);
      for(const k of Object.keys(st))delete st[k];
      for(const r of all)col(r.col)[r.id]=r.data||{};
      ready=true;save();cols.forEach(c=>L.forEach(l=>{if(l.c===c)fire(l)}));
    }
    let first=true;
    sb.channel('docs-sync').on('postgres_changes',{event:'*',schema:'public',table:'docs'},p=>{
      const r=(p.new&&p.new.col)?p.new:p.old;if(!r||!r.col)return;
      if(p.eventType==='DELETE')delete col(r.col)[r.id];else col(r.col)[r.id]=p.new.data||{};
      emit(r.col)}).subscribe(s=>{if(s==='SUBSCRIBED'){if(!first)load().catch(()=>{});first=false}});
    addEventListener('online',()=>load().catch(()=>{}));
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&ready)load().catch(()=>{})});
    const docRef=(c,id)=>({id,
      set:async d=>{d=clone(d);col(c)[id]=d;emit(c);const{error}=await sb.from('docs').upsert({col:c,id,data:d});if(error){fail(error);throw error}},
      update:async d=>{d=clone(d);col(c)[id]={...(col(c)[id]||{}),...d};emit(c);const{error}=await sb.rpc('docs_merge',{p_col:c,p_id:id,p_patch:d});if(error){fail(error);throw error}},
      delete:async()=>{delete col(c)[id];emit(c);const{error}=await sb.from('docs').delete().eq('col',c).eq('id',id);if(error){fail(error);throw error}},
      get:async()=>snapD(c,id),
      onSnapshot:cb=>{const l={c,id,cb};L.push(l);if(ready||hadCache)setTimeout(()=>fire(l),0);return()=>{const i=L.indexOf(l);if(i>=0)L.splice(i,1)}}});
    const newId=()=>{const a=new Uint8Array(10);crypto.getRandomValues(a);return Array.from(a,b=>'abcdefghijklmnopqrstuvwxyz0123456789'[b%36]).join('')};
    const db={collection:c=>({doc:id=>docRef(c,id||newId()),add:async d=>{const id=newId();await docRef(c,id).set(d);return{id}},
        onSnapshot:cb=>{const l={c,cb};L.push(l);if(ready||hadCache)setTimeout(()=>fire(l),0);return()=>{const i=L.indexOf(l);if(i>=0)L.splice(i,1)}}}),
      doc:p=>{const[c,id]=p.split('/');return docRef(c,id)}};
    load().catch(e=>{console.error(e);const m=(e&&e.message)||String(e);
      const hint=/does not exist|relation|schema cache|not find the table|PGRST20|42P01/i.test(m)?' Databáza ešte nemá tabuľku: v Supabase otvorte SQL Editor, vložte celý súbor supabase-schema.sql a kliknite Run, potom obnovte stránku.':/fetch|network/i.test(m)?' Skontrolujte internet a obnovte stránku.':'';
      banner('Údaje sa nepodarilo načítať zo servera'+(hadCache?' (zobrazujem posledné uložené)':'')+'. Chyba: '+m+'.'+hint)});
    return db;
  }

  /* ---------- prihlásenie (e-mail + heslo) ---------- */
  function card(icon,inner){return `<form class="lcard" novalidate>${icon?`<img src="${icon}" alt="" class="lmono">`:''}${inner}</form>`}
  function loginScreen(sb,icon){
    return new Promise(resolve=>{
      const ov=document.createElement('div');ov.className='login';document.body.appendChild(ov);document.body.style.overflow='hidden';let email='';
      const show=(msg='')=>{ov.innerHTML=card(icon,`<h1>Nikoletka &amp; Dominik</h1><p class="lsub">Svadobná aplikácia · 9. 9. 2028</p>
        <label for="le">E-mail</label><input id="le" type="email" autocomplete="username" inputmode="email" value="${esc(email)}" placeholder="meno@gmail.com">
        <label for="lp">Heslo</label><input id="lp" type="password" autocomplete="current-password">
        <button class="btn pri" type="submit">Prihlásiť sa</button>${msg?`<p class="lerr" role="alert">${msg}</p>`:''}<p class="lnote">Prístup majú len Nikoletka a Dominik. Prihlásenie ostane platné na tomto zariadení, kým sa neodhlásite.</p>`);
        const f=ov.querySelector('form');(email?f.querySelector('#lp'):f.querySelector('#le')).focus();
        f.onsubmit=async e=>{e.preventDefault();email=f.querySelector('#le').value.trim().toLowerCase();const password=f.querySelector('#lp').value;
          if(!/^\S+@\S+\.\S+$/.test(email)||!password){show('Zadajte e-mail aj heslo.');return}
          const b=f.querySelector('button');b.disabled=true;b.textContent='Prihlasujem…';
          const{data,error}=await sb.auth.signInWithPassword({email,password});
          if(error){show(/invalid|credentials/i.test(error.message)?'Nesprávny e-mail alebo heslo.':/fetch|network/i.test(error.message)?'Bez pripojenia na internet. Skúste znova.':esc(error.message));return}
          ov.remove();document.body.style.overflow='';resolve(data.session)}};
      show();
    });
  }
  function passwordScreen(sb,icon){
    const ov=document.createElement('div');ov.className='login';document.body.appendChild(ov);
    const show=(msg='',ok=false)=>{ov.innerHTML=card(icon,`<h1>Zmena hesla</h1><p class="lsub">${esc(window.SVADBA_USER||'')}</p>
      <label for="ln1">Nové heslo (aspoň 8 znakov)</label><input id="ln1" type="password" autocomplete="new-password">
      <label for="ln2">Nové heslo ešte raz</label><input id="ln2" type="password" autocomplete="new-password">
      <button class="btn pri" type="submit">Uložiť heslo</button>${msg?`<p class="${ok?'lok':'lerr'}" role="alert">${msg}</p>`:''}<p><button type="button" class="linkbtn" id="lx">Späť do aplikácie</button></p>`);
      const f=ov.querySelector('form');f.querySelector('#ln1').focus();ov.querySelector('#lx').onclick=()=>ov.remove();
      f.onsubmit=async e=>{e.preventDefault();const a=f.querySelector('#ln1').value,b=f.querySelector('#ln2').value;
        if(a.length<8){show('Heslo musí mať aspoň 8 znakov.');return}if(a!==b){show('Heslá sa nezhodujú.');return}
        const{error}=await sb.auth.updateUser({password:a});if(error){show(esc(error.message));return}show('Heslo je zmenené.',true)}};
    show();
  }

  window.cloudDb=async function(icon){
    const C=window.SVADBA_CONFIG||{};
    if(!C.url||!C.anonKey||/DOPLNIT/.test(C.url+C.anonKey))return{err:'Aplikácia ešte nie je napojená na databázu. Chýba adresa a kľúč Supabase v súbore config.js.'};
    if(!window.supabase||!window.supabase.createClient)return{err:'Nepodarilo sa načítať knižnicu Supabase. Obnovte stránku.'};
    const sb=window.supabase.createClient(C.url,C.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'svadba-auth'}});
    window.SB=sb;
    let{data:{session}}=await sb.auth.getSession();
    window.SVADBA_ICON=icon;
    if(!session)session=await loginScreen(sb,icon);
    window.SVADBA_USER=session.user&&session.user.email||'';
    sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'){try{localStorage.removeItem(CACHE)}catch(e){}location.reload()}});
    return{db:sbDb(sb)};
  };
  document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('[data-chpw]');if(c&&window.SB){passwordScreen(window.SB,window.SVADBA_ICON);return}const b=e.target.closest&&e.target.closest('[data-logout]');if(!b||!window.SB)return;b.disabled=true;window.SB.auth.signOut().finally(()=>{try{localStorage.removeItem(CACHE)}catch(x){}location.reload()})});
})();
