/* Svadba N&D: verejný formulár na potvrdenie účasti (bez prihlásenia). */
(function(){
  'use strict';
  const C=window.SVADBA_CONFIG||{},$=id=>document.getElementById(id);
  const f=$('f'),err=$('err'),plist=$('persons'),tpl=$('ptpl');
  const params=new URLSearchParams(location.search);
  let code=(params.get('k')||'').trim().toUpperCase(),cfg={};
  const started=Date.now(),MAXP=12;
  const radio=n=>{const r=f.querySelector(`input[name="${n}"]:checked`);return r?r.value:''};
  const rpc=(fn,body)=>fetch(C.url.replace(/\/$/,'')+'/rest/v1/rpc/'+fn,{method:'POST',headers:{'apikey':C.anonKey,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const show=m=>{err.textContent=m;err.hidden=!m;if(m)err.scrollIntoView({block:'center',behavior:'smooth'})};
  const skDate=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');return m?`${+m[3]}. ${+m[2]}. ${m[1]}`:''};

  /* ---------- osoby ---------- */
  let uid=0;
  function addPerson(focus){
    if(plist.children.length>=MAXP)return;
    const n=tpl.content.firstElementChild.cloneNode(true),i=++uid;
    const set=(sel,attr,val)=>n.querySelector(sel).setAttribute(attr,val);
    set('.pn','id','pn'+i);set('.pnl','for','pn'+i);set('.pk','id','pk'+i);set('.pkl','for','pk'+i);
    set('.pa','id','pa'+i);set('.pal','for','pa'+i);set('.pd','id','pd'+i);set('.pdl','for','pd'+i);set('.pal2','id','pl'+i);set('.pall','for','pl'+i);
    n.querySelector('.pk').addEventListener('change',e=>{n.querySelector('.pagew').hidden=!e.target.checked});
    n.querySelector('.prm').addEventListener('click',()=>{n.remove();renumber()});
    plist.appendChild(n);renumber();if(focus)n.querySelector('.pn').focus();
  }
  function renumber(){
    [...plist.children].forEach((n,i)=>{n.querySelector('.pt').textContent=i===0?'Vy':'Osoba '+(i+1);n.querySelector('.prm').hidden=i===0;
      const pn=n.querySelector('.pn');pn.parentElement.hidden=i===0;if(i===0){pn.value=$('name').value;n.querySelector('.pt').textContent='Vy'+($('name').value.trim()?' ('+$('name').value.trim()+')':'')}});
    $('addp').hidden=plist.children.length>=MAXP;
  }
  $('name').addEventListener('input',()=>{const p=plist.querySelector('.pn');if(p)p.value=$('name').value;renumber()});
  $('addp').addEventListener('click',()=>addPerson(true));
  addPerson(false);

  /* ---------- zobrazenie podľa odpovedí a nastavenia ---------- */
  function sync(){
    const coming=radio('church')==='yes'||radio('party')==='yes',party=radio('party')==='yes';
    $('whobox').hidden=!coming;
    $('staybox').hidden=!(party&&cfg.stay!==false);
    $('staymore').hidden=radio('stay')!=='yes';
    $('ridebox').hidden=!(coming&&cfg.ride!==false);
    $('songbox').hidden=!(party&&cfg.song!==false);
  }
  f.addEventListener('change',sync);
  function applyCfg(c){
    cfg=c&&typeof c==='object'?c:{};
    const d=skDate(cfg.deadline);$('deadline').hidden=!d;if(d)$('deadline').textContent='Prosíme o odpoveď do '+d;
    const note=String(cfg.note||'').trim();$('cfgnote').hidden=!note;$('cfgnote').textContent=note;
    $('plushint').textContent=cfg.plusOne==='no'?'Napíšte, prosím, každého zvlášť (seba a osoby uvedené na oznámení, aj deti).':cfg.plusOne==='yes'?'Napíšte, prosím, každého zvlášť, aj seba, deti a sprievod.':'Napíšte, prosím, každého zvlášť, aj seba a deti.';
    sync();
  }
  async function loadCfg(){
    if(!code){$('codebox').hidden=false;applyCfg({});return}
    try{const r=await rpc('rsvp_info',{p_code:code});
      if(r.ok){const j=await r.json();if(j===null){code='';$('codebox').hidden=false;show('Kód v odkaze nesedí alebo je formulár už uzavretý. Zadajte, prosím, kód z oznámenia.')}applyCfg(j||{})}
      else applyCfg({})}catch(e){applyCfg({})}
  }
  applyCfg({});loadCfg();
  $('code').addEventListener('change',async()=>{const c=$('code').value.trim().toUpperCase();if(c.length<4)return;
    try{const r=await rpc('rsvp_info',{p_code:c});if(r.ok){const j=await r.json();if(j){code=c;show('');applyCfg(j)}}}catch(e){}});

  /* ---------- odoslanie ---------- */
  const MSG={bad_code:'Kód z oznámenia nesedí alebo je formulár už uzavretý. Skontrolujte kód, prosím.',bad_name:'Napíšte, prosím, svoje meno.',busy:'Práve odpovedá veľa hostí naraz. Skúste to o pár minút.',full:'Formulár je momentálne uzavretý. Napíšte nám, prosím, priamo.',too_big:'Text je príliš dlhý, skráťte ho, prosím.'};
  f.addEventListener('submit',async e=>{
    e.preventDefault();show('');
    if($('web').value||Date.now()-started<2500){f.hidden=true;$('done').hidden=false;$('donemsg').textContent='Odpoveď sme prijali.';return}
    if(!code)code=$('code').value.trim().toUpperCase();
    const name=$('name').value.trim(),church=radio('church'),party=radio('party'),coming=church==='yes'||party==='yes';
    if(!code){show('Zadajte, prosím, kód z oznámenia.');$('code').focus();return}
    if(name.length<2){show(MSG.bad_name);$('name').focus();return}
    if(!church||!party){show('Vyberte, prosím, či prídete na sobáš aj na hostinu.');return}
    const persons=coming?[...plist.children].map(n=>({name:n.querySelector('.pn').value.trim(),kid:n.querySelector('.pk').checked,
      age:n.querySelector('.pk').checked?n.querySelector('.pa').value.trim():'',diet:n.querySelector('.pd').value,allergy:n.querySelector('.pal2').value.trim()})).filter(p=>p.name):[{name}];
    const unnamed=coming&&[...plist.children].some((n,i)=>i>0&&!n.querySelector('.pn').value.trim());
    if(unnamed){show('Doplňte, prosím, meno každej pridanej osoby alebo ju odstráňte.');return}
    const stayOn=party==='yes'&&cfg.stay!==false,rideOn=coming&&cfg.ride!==false;
    const data={name,church,party,persons,attend:coming?'yes':'no',adults:persons.filter(p=>!p.kid).length,kids:persons.filter(p=>p.kid).length,
      stay:stayOn?radio('stay'):'',nights:stayOn&&radio('stay')==='yes'?['fri','sat'].filter(x=>$('n'+x).checked):[],roommates:stayOn&&radio('stay')==='yes'?$('roommates').value.trim():'',
      rideTo:rideOn?String($('rto').checked):'false',rideHome:rideOn?String($('rhome').checked):'false',
      song:party==='yes'&&cfg.song!==false?$('song').value.trim():'',contact:$('contact').value.trim(),message:$('message').value.trim()};
    const b=$('send');b.disabled=true;b.textContent='Odosielam…';
    try{
      const r=await rpc('rsvp_submit',{p_code:code,p_data:data});
      if(!r.ok){let j={};try{j=await r.json()}catch(x){}const k=Object.keys(MSG).find(k=>String(j.message||'').includes(k));
        if(k==='bad_code'){code='';$('codebox').hidden=false}
        show(k?MSG[k]:'Odoslanie sa nepodarilo. Skúste to, prosím, znova.');return}
      f.hidden=true;$('done').hidden=false;
      const n=persons.length;
      $('donemsg').textContent=coming?'Tešíme sa na vás'+(n>1?' ('+n+(n<5?' osoby':' osôb')+')':'')+'.':'Mrzí nás to, ďakujeme, že ste dali vedieť.';
      window.scrollTo({top:0,behavior:'smooth'});
    }catch(x){show('Bez pripojenia na internet. Skúste to, prosím, znova.')}
    finally{b.disabled=false;b.textContent='Odoslať odpoveď'}
  });
})();
