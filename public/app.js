/* Smart Pantry — shell, router, event delegation, boot */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U, h=U.esc, I=SP.icon, UI=SP.UI, ui=SP.ui, V=SP.V, ACT=SP.ACT;

const NAV=[['dashboard','Dashboard','home'],['kitchen','My Kitchen','kitchen'],['recipes','Discover Recipes','book'],['planner','AI Meal Planner','cal'],['shopping','Shopping List','cart'],['budget','Budget','wallet'],['nutrition','Nutrition','pulse'],['preferences','Settings','gear']];
const BOTTOM=[['dashboard','Home','home'],['kitchen','Kitchen','kitchen'],['recipes','Recipes','book'],['planner','Plan','cal'],['shopping','Shop','cart']];
const ROUTES=new Set([...NAV.map(n=>n[0]),'assistant']);
const route = () => { const r=location.hash.slice(1); return ROUTES.has(r)?r:'dashboard'; };

SP.App = {
  render(){
    const main=document.getElementById('view');
    if (SP.Auth.state!=='signedIn' || !S.ready){ document.body.classList.add('onboarding'); main.innerHTML=SP.Auth.view(); setNav(null); return; }
    const r=route();
    document.body.classList.toggle('onboarding', !S.profile.onboarded);
    if (!S.profile.onboarded){ main.innerHTML=V.onboarding(); setNav(null); return; }
    const y=window.scrollY, same=main.dataset.route===r;
    let html='';
    try{ html=(V[r]||V.dashboard)(); }catch(e){ console.error(e); html=`<div class="err">This screen hit a problem: ${h(e.message)}. Your data is safe; try reloading.</div>`; }
    main.innerHTML=(S.persistent?'':`<div class="banner"><span>${I('info','width=16 height=16 style="vertical-align:-3px"')} Couldn't load your data${S.loadError?` (${h(S.loadError)})`:''}, so changes aren't being saved.</span><button class="btn sm" data-act="retryLoad">Try again</button></div>`)+html;
    main.dataset.route=r; setNav(r);
    if (same) window.scrollTo(0,y); else window.scrollTo(0,0);
    if (r==='planner') bindDrag();
    document.title=`${(NAV.find(n=>n[0]===r)||['','Assistant'])[1]} · Smart Pantry`;
  }
};
function setNav(r){
  document.querySelectorAll('[data-nav]').forEach(a=>{ if(a.dataset.nav===r) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  const more=document.getElementById('morebtn'); if(more){ if(['budget','nutrition','preferences','assistant'].includes(r)) more.setAttribute('aria-current','page'); else more.removeAttribute('aria-current'); }
}
function shell(){
  document.getElementById('sidenav').innerHTML=NAV.map(([id,n,ic])=>`<a href="#${id}" data-nav="${id}">${I(ic)}<span>${n}</span></a>`).join('');
  document.getElementById('bottom').innerHTML=BOTTOM.map(([id,n,ic])=>`<a href="#${id}" data-nav="${id}">${I(ic)}<span>${n}</span></a>`).join('')+`<button id="morebtn" data-act="more" aria-label="More sections">${I('more')}<span>More</span></button>`;
  document.querySelectorAll('[data-logo]').forEach(e=>e.innerHTML=SP.logo);
  document.querySelectorAll('[data-ask]').forEach(e=>e.innerHTML=`${I('chat')} Ask the assistant`);
}
ACT.more = () => {
  const m=UI.modal({title:'More', body:`<div class="list">${[['budget','Budget','wallet'],['nutrition','Nutrition','pulse'],['assistant','Kitchen Assistant','chat'],['preferences','Settings','gear']].map(([id,n,ic])=>`<a class="item" href="#${id}" style="grid-template-columns:auto minmax(0,1fr);text-decoration:none" data-go><span class="ico">${I(ic)}</span><span class="t">${n}</span></a>`).join('')}</div>`});
  m.el.addEventListener('click',e=>{ if(e.target.closest('[data-go]')) m.close(); });
};

/* ---------- drag and drop meal swapping ---------- */
function bindDrag(){
  const wk=document.getElementById('week'); if(!wk) return;
  let from=null;
  wk.addEventListener('dragstart',e=>{ const s=e.target.closest('.slot[draggable]'); if(!s) return; from={di:+s.dataset.di,k:s.dataset.k}; e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain','meal'); }catch(_){} });
  wk.addEventListener('dragover',e=>{ const s=e.target.closest('.slot'); if(!s||!from) return; e.preventDefault(); wk.querySelectorAll('.over').forEach(x=>x!==s&&x.classList.remove('over')); s.classList.add('over'); });
  wk.addEventListener('dragleave',e=>{ const s=e.target.closest('.slot'); s&&s.classList.remove('over'); });
  wk.addEventListener('drop',e=>{ const s=e.target.closest('.slot'); if(!s||!from) return; e.preventDefault(); const to={di:+s.dataset.di,k:s.dataset.k}; if(to.di!==from.di||to.k!==from.k) SP.planSwap(SP.Plan.current(),from,to); from=null; });
  wk.addEventListener('dragend',()=>{ from=null; wk.querySelectorAll('.over').forEach(x=>x.classList.remove('over')); });
}

/* ---------- delegation ---------- */
document.addEventListener('click',e=>{
  if (e.target.closest('[data-stop]') && !e.target.closest('.sheet')){ ACT.stop(); SP.stopGen&&SP.stopGen(); SP.stopPlan&&SP.stopPlan(); return; }
  const el=e.target.closest('[data-act]'); if(!el) return;
  const fn=ACT[el.dataset.act]; if(!fn) return;
  if (el.tagName==='A' && el.dataset.act!=='kitchenTab') e.preventDefault();
  if (el.tagName==='A' && el.dataset.act==='kitchenTab') e.preventDefault();
  try{ const r=fn(el,e); if(r&&r.catch) r.catch(err=>{ console.error(err); UI.toast('Something went wrong'); }); }catch(err){ console.error(err); UI.toast('Something went wrong'); }
});
document.addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ') && e.target.matches('.slot[role=button]')){ e.preventDefault(); e.target.click(); } });
let kt;
document.addEventListener('input',e=>{
  const b=e.target.dataset&&e.target.dataset.bind; if(!b) return;
  ui[b]=e.target.value;
  if (['q','sort','status','cat'].includes(b)){ clearTimeout(kt); kt=setTimeout(()=>{ const k=document.getElementById('klist'); if(k) k.innerHTML=V.kitchenList(); }, b==='q'?120:0); }
});
document.addEventListener('submit',e=>{
  if (e.target.id==='addshop'){ e.preventDefault(); const f=e.target; const raw=f.name.value.trim(); if(!raw) return;
    let name=raw, qty=+f.qty.value||1, unit=f.unit.value;
    const m=raw.match(/^(\d+(?:\.\d+)?)\s*(kg|g|ml|l|L|pcs|pack|can|bunch)?\s+(.+)$/i); if(m){ qty=+m[1]; if(m[2]) unit=m[2].toLowerCase()==='l'?'L':m[2].toLowerCase(); name=m[3]; }
    SP.Shop.addItems([{name,qty,unit}],'manual'); SP.App.render(); setTimeout(()=>document.querySelector('#addshop [name=name]')?.focus(),0); }
});
window.addEventListener('hashchange',()=>{ document.querySelectorAll('.scrim').forEach(x=>x.remove()); SP.App.render(); });
let saveErrShown=0;
SP.onSaveError = e => { if(!e) return; if(Date.now()-saveErrShown<8000) return; saveErrShown=Date.now(); UI.toast(e.code==='quota_exceeded'?'Storage is full. Delete old plans or recipes to keep saving':'Couldn\'t save that change. Check your connection'); };

ACT.retryLoad = () => { SP.Store.reset(); SP.Auth.load(); };

/* ---------- boot ---------- */
shell();
SP.Auth.init();
})();
