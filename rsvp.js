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
    const pair=(inp,lab,id)=>{n.querySelector(inp).id=id+i;n.querySelector(lab).setAttribute('for',id+i)};
    pair('.pn','.pnl','pn');pair('.pc','.pcl','pc');pair('.pa','.pal','pa');pair('.pal2','.pall','pl');pair('.pn1','.pn1l','na');pair('.pn2','.pn2l','nb');pair('.pn3','.pn3l','nc');
    n.querySelector('.pc').addEventListener('change',e=>{const v=e.target.value;n.querySelector('.pagew').hidden=v==='adult';n.querySelector('.pneeds').hidden=v!=='kid'});
    n.querySelector('.prm').addEventListener('click',()=>{n.remove();renumber()});
    plist.appendChild(n);renumber();if(focus)n.querySelector('.pn').focus();
  }
  function renumber(){
    [...plist.children].forEach((n,i)=>{const pn=n.querySelector('.pn'),nm=$('name').value.trim();
      n.querySelector('.prm').hidden=i===0;pn.parentElement.hidden=i===0;
      if(i===0){pn.value=nm;n.querySelector('.pt').textContent=nm||'Vy'}else n.querySelector('.pt').textContent=(i+1)+'. osoba'});
    $('addp').hidden=plist.children.length>=MAXP;
  }
  $('name').addEventListener('input',renumber);
  $('addp').addEventListener('click',()=>addPerson(true));
  addPerson(false);

  /* ---------- zobrazenie ---------- */
  function sync(){const coming=radio('party')==='yes'||radio('church')==='yes';
    $('whobox').hidden=!coming;$('staybox').hidden=radio('party')!=='yes'}
  f.addEventListener('change',sync);
  function applyCfg(c){cfg=c&&typeof c==='object'?c:{};const d=skDate(cfg.deadline);
    $('deadline').hidden=!d;if(d)$('deadline').textContent='Prosíme o odpoveď do '+d;sync()}
  async function loadCfg(){
    if(!code){$('codebox').hidden=false;return}
    try{const r=await rpc('rsvp_info',{p_code:code});
      if(r.ok){const j=await r.json();if(j===null){code='';$('codebox').hidden=false;show('Kód v odkaze nesedí. Zadajte, prosím, kód z oznámenia.')}else applyCfg(j)}}catch(e){}
  }
  applyCfg({});loadCfg();
  $('code').addEventListener('change',async()=>{const c=$('code').value.trim().toUpperCase();if(c.length<4)return;
    try{const r=await rpc('rsvp_info',{p_code:c});if(r.ok){const j=await r.json();if(j){code=c;show('');applyCfg(j)}}}catch(e){}});

  /* ---------- odoslanie ---------- */
  const MSG={bad_code:'Kód z oznámenia nesedí alebo už odpovede nezbierame. Skontrolujte, prosím, kód.',bad_name:'Napíšte, prosím, svoje meno a priezvisko.',busy:'Práve odpovedá veľa ľudí naraz. Skúste to, prosím, o pár minút.',full:'Odpovede už nezbierame. Ozvite sa nám, prosím, priamo.',too_big:'Niektorý text je príliš dlhý, skráťte ho, prosím.'};
  f.addEventListener('submit',async e=>{
    e.preventDefault();show('');
    if($('web').value||Date.now()-started<2500){f.hidden=true;$('done').hidden=false;$('donemsg').textContent='Ďakujeme.';return}
    if(!code)code=$('code').value.trim().toUpperCase();
    const name=$('name').value.trim(),church=radio('church'),party=radio('party'),coming=church==='yes'||party==='yes';
    if(!code){show('Zadajte, prosím, kód z oznámenia.');$('code').focus();return}
    if(name.length<2){show(MSG.bad_name);$('name').focus();return}
    if(!party||!church){show('Vyberte, prosím, či prídete na oslavu aj na sobáš.');return}
    if(coming&&[...plist.children].some((n,i)=>i>0&&!n.querySelector('.pn').value.trim())){show('Doplňte, prosím, meno každej pridanej osoby, alebo ju odstráňte.');return}
    const persons=coming?[...plist.children].map(n=>{const cat=n.querySelector('.pc').value;return{name:n.querySelector('.pn').value.trim(),cat,kid:cat!=='adult',
      age:cat!=='adult'?n.querySelector('.pa').value.trim():'',needs:cat==='kid'?['.pn1','.pn2','.pn3'].filter(k=>n.querySelector(k).checked).map(k=>n.querySelector(k).value):[],
      allergy:n.querySelector('.pal2').value.trim()}}).filter(p=>p.name):[{name}];
    const data={name,side:$('side').value,church,party,persons,attend:coming?'yes':'no',adults:persons.filter(p=>!p.kid).length,kids:persons.filter(p=>p.kid).length,
      stay:party==='yes'?radio('stay'):'',contact:$('contact').value.trim()};
    const b=$('send');b.disabled=true;b.textContent='Odosielam…';
    try{
      const r=await rpc('rsvp_submit',{p_code:code,p_data:data});
      if(!r.ok){let j={};try{j=await r.json()}catch(x){}const k=Object.keys(MSG).find(k=>String(j.message||'').includes(k));
        if(k==='bad_code'){code='';$('codebox').hidden=false}
        show(k?MSG[k]:'Odpoveď sa nepodarilo odoslať. Skúste to, prosím, ešte raz.');return}
      f.hidden=true;$('done').hidden=false;
      $('donemsg').textContent=coming?'Ďakujeme, tešíme sa na vás.':'Škoda, ale ďakujeme, že ste dali vedieť.';
      window.scrollTo({top:0,behavior:'smooth'});
    }catch(x){show('Nie ste pripojení na internet. Skúste to, prosím, ešte raz.')}
    finally{b.disabled=false;b.textContent='Odoslať odpoveď'}
  });
})();
