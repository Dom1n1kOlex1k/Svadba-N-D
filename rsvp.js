/* Svadba N&D: verejný formulár na potvrdenie účasti (bez prihlásenia). */
(function(){
  'use strict';
  const C=window.SVADBA_CONFIG||{},$=id=>document.getElementById(id);
  const f=$('f'),err=$('err'),more=$('more');
  const params=new URLSearchParams(location.search);
  let code=(params.get('k')||'').trim().toUpperCase();
  const started=Date.now();
  if(!code)$('codebox').hidden=false;
  const radio=n=>{const r=f.querySelector(`input[name="${n}"]:checked`);return r?r.value:''};
  f.addEventListener('change',e=>{if(e.target.name==='attend')more.hidden=radio('attend')!=='yes'});
  const show=m=>{err.textContent=m;err.hidden=!m;if(m)err.scrollIntoView({block:'center',behavior:'smooth'})};
  const rpc=(fn,body)=>fetch(C.url.replace(/\/$/,'')+'/rest/v1/rpc/'+fn,{method:'POST',headers:{'apikey':C.anonKey,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const MSG={bad_code:'Kód z oznámenia nesedí alebo je formulár už uzavretý. Skontrolujte kód, prosím.',bad_name:'Napíšte, prosím, svoje meno.',bad_attend:'Vyberte, prosím, či prídete.',busy:'Práve odpovedá veľa hostí naraz. Skúste to o pár minút.',full:'Formulár je momentálne uzavretý. Napíšte nám, prosím, priamo.',too_big:'Text je príliš dlhý, skráťte ho, prosím.'};
  f.addEventListener('submit',async e=>{
    e.preventDefault();show('');
    if($('web').value||Date.now()-started<2500){$('f').hidden=true;$('done').hidden=false;$('donemsg').textContent='Odpoveď sme prijali.';return}
    if(!code)code=$('code').value.trim().toUpperCase();
    const name=$('name').value.trim(),attend=radio('attend');
    if(!code){show('Zadajte, prosím, kód z oznámenia.');$('code').focus();return}
    if(name.length<2){show(MSG.bad_name);$('name').focus();return}
    if(!attend){show(MSG.bad_attend);return}
    const n=id=>Math.max(0,Math.min(20,parseInt($(id).value,10)||0));
    const data={name,attend,adults:attend==='yes'?Math.max(1,n('adults')):0,kids:attend==='yes'?n('kids'):0,companions:$('companions').value.trim(),
      diet:$('diet').value.trim(),stay:attend==='yes'?radio('stay'):'no',transport:attend==='yes'?radio('transport'):'no',contact:$('contact').value.trim(),message:$('message').value.trim()};
    const b=$('send');b.disabled=true;b.textContent='Odosielam…';
    try{
      const r=await rpc('rsvp_submit',{p_code:code,p_data:data});
      if(!r.ok){let j={};try{j=await r.json()}catch(x){}const k=Object.keys(MSG).find(k=>String(j.message||'').includes(k));
        if(k==='bad_code'&&params.get('k')){code='';$('codebox').hidden=false}
        show(k?MSG[k]:'Odoslanie sa nepodarilo. Skúste to, prosím, znova.');return}
      f.hidden=true;$('done').hidden=false;
      $('donemsg').textContent=attend==='yes'?(()=>{const n=data.adults+data.kids;return 'Tešíme sa na vás'+(n>1?' ('+n+(n<5?' osoby':' osôb')+')':'')+'.'})():'Mrzí nás to, ďakujeme, že ste dali vedieť.';
      window.scrollTo({top:0,behavior:'smooth'});
    }catch(x){show('Bez pripojenia na internet. Skúste to, prosím, znova.')}
    finally{b.disabled=false;b.textContent='Odoslať odpoveď'}
  });
})();
