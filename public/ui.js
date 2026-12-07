/* Smart Pantry — shared UI: modals, toasts, recipe components, inventory forms */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U, h=U.esc, I=SP.icon;
const UI = SP.UI = {};
SP.ui = {kitchenTab:'all', q:'', sort:'expiry', status:'all', cat:'', recTab:'gen', recOpts:['have'], recMeal:'', recFocus:'', generated:[], removed:[], chat:[], suggest:null, suggestBusy:false, swapFrom:null};

/* ---------- modal ---------- */
let stack=[];
UI.modal = ({title, body, foot='', wide=false, onMount, onClose}) => {
  const root=document.getElementById('modals');
  const el=document.createElement('div'); el.className='scrim';
  el.innerHTML=`<div class="sheet${wide?' wide':''}" role="dialog" aria-modal="true" aria-label="${h(title)}"><header><h2>${h(title)}</h2><button class="iconbtn" data-close aria-label="Close">${I('x')}</button></header><div class="sb">${body}</div>${foot?`<footer>${foot}</footer>`:''}</div>`;
  root.appendChild(el);
  const prevFocus=document.activeElement;
  const close=()=>{ if(!el.isConnected) return; el.remove(); stack=stack.filter(x=>x!==close); onClose&&onClose(); prevFocus&&prevFocus.focus&&prevFocus.focus(); };
  el.addEventListener('click',e=>{ if(e.target===el||e.target.closest('[data-close]')) close(); });
  stack.push(close);
  const sheet=el.querySelector('.sheet');
  const api={el:sheet, close, $:s=>sheet.querySelector(s), $$:s=>[...sheet.querySelectorAll(s)],
    setBody(html){ sheet.querySelector('.sb').innerHTML=html; },
    setFoot(html){ let f=sheet.querySelector('footer'); if(!f){ f=document.createElement('footer'); sheet.appendChild(f);} f.innerHTML=html; f.hidden=!html; }};
  onMount&&onMount(api);
  setTimeout(()=>{ const f=sheet.querySelector('input:not([type=checkbox]):not([type=file]),select,textarea'); if(f && window.innerWidth>700) f.focus(); },60);
  return api;
};
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && stack.length) stack[stack.length-1](); });
UI.confirm = (title, text, okLabel='Confirm', danger=false) => new Promise(res=>{
  let done=false;
  const m=UI.modal({title, body:`<p>${h(text)}</p>`, foot:`<button class="btn" data-close>Cancel</button><button class="btn ${danger?'pri danger':'pri'}" data-ok>${h(okLabel)}</button>`, onClose:()=>{ if(!done) res(false); }});
  m.$('[data-ok]').onclick=()=>{ done=true; m.close(); res(true); };
});

/* ---------- toast ---------- */
let toastTimer;
UI.toast = (msg, undo) => {
  document.querySelectorAll('.toast').forEach(t=>t.remove());
  const t=document.createElement('div'); t.className='toast'; t.setAttribute('role','status');
  t.innerHTML=`<span>${h(msg)}</span>${undo?'<button>Undo</button>':''}`;
  if (undo) t.querySelector('button').onclick=()=>{ undo(); t.remove(); };
  document.body.appendChild(t); clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.remove(), undo?6000:3200);
};
UI.thinking = (text='Thinking…', stop=true) => `<div class="thinking"><span class="spin"></span><span class="tt">${h(text)}</span>${stop?'<button class="btn sm ghost" data-stop style="margin-left:auto">Stop</button>':''}</div>`;
UI.err = e => `<div class="err" role="alert">${h(e&&e.message&&e.code==='allergen'?e.message:SP.AI.errorText(e))}</div>`;

/* ---------- light markdown for assistant ---------- */
UI.md = text => {
  const lines=h(text).split('\n'); let out='', inList=false;
  const inline=s=>s.replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g,'$1<i>$2</i>');
  for (const l of lines){
    const m=l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (m){ if(!inList){out+='<ul>';inList=true;} out+=`<li>${inline(m[1])}</li>`; continue; }
    if (inList){out+='</ul>';inList=false;}
    if (l.trim()) out+=`<p>${inline(l.replace(/^#+\s*/,''))}</p>`;
  }
  if (inList) out+='</ul>';
  return out;
};

/* ---------- recipe components ---------- */
UI.findRecipe = id => S.recipes.find(r=>r.id===id) || SP.ui.generated.find(r=>r.id===id) || (SP.ui.suggest||[]).find(r=>r.id===id);
UI.haveCount = r => { const real=r.ingredients.filter(i=>!i.basic); return [real.filter(i=>i.fromInventory).length, real.length]; };
UI.recipeCard = r => {
  const [have,total]=UI.haveCount(r);
  return `<article class="rc">
    <div class="art">${SP.plateArt(r.name, r.ingredients)}</div>
    <div class="body">
      <div class="row between"><span class="badge">${h(SP.MEAL_NAMES[r.mealType]||r.mealType)}</span>${r.usesExpiring?.length?`<span class="badge warn">Uses expiring food</span>`:''}</div>
      <h3>${h(r.name)}</h3>
      <p class="small muted">${h(r.description)}</p>
      <div class="meta"><span>${I('clock','width=15 height=15 style="vertical-align:-2px"')} ${r.prepMinutes+r.cookMinutes} min</span><span>${h(r.difficulty)}</span><span>${r.nutrition.calories} kcal</span><span>${r.nutrition.protein} g protein</span></div>
      <div class="row between small"><span>${have} of ${total} ingredients in your kitchen</span><span class="num">${U.money(r.estCost)} <span class="est">est.</span></span></div>
      <div class="foot"><button class="btn sm pri" data-act="openRecipe" data-id="${r.id}">View recipe</button><button class="btn sm" data-act="toggleSave" data-id="${r.id}" aria-pressed="${!!r.saved}">${I('heart', r.saved?'fill="currentColor"':'')} ${r.saved?'Saved':'Save'}</button></div>
    </div></article>`;
};
UI.recipeModal = (r, opts={}) => {
  let servings=r.servings;
  const scale=()=>servings/r.servings;
  const body=()=>{
    const k=scale(); const [have,total]=UI.haveCount(r);
    return `<div class="rd">
      <div class="art">${SP.plateArt(r.name,r.ingredients)}</div>
      <p class="muted" style="margin-bottom:14px">${h(r.description)}</p>
      <div class="row" style="gap:6px 18px;margin-bottom:16px;font-size:14.5px">
        <span>Prep ${r.prepMinutes} min</span><span>Cook ${r.cookMinutes} min</span><span>${h(r.difficulty)}</span>
        <span class="row" style="gap:4px">Serves <button class="iconbtn" data-sv="-1" aria-label="Fewer servings" style="width:36px;height:36px">−</button><b class="num">${servings}</b><button class="iconbtn" data-sv="1" aria-label="More servings" style="width:36px;height:36px">+</button></span>
      </div>
      <div class="macros" style="margin-bottom:6px"><div><b>${r.nutrition.calories}</b><span>kcal</span></div><div><b>${r.nutrition.protein}g</b><span>protein</span></div><div><b>${r.nutrition.carbs}g</b><span>carbs</span></div><div><b>${r.nutrition.fat}g</b><span>fat</span></div></div>
      <p class="note" style="margin-bottom:18px">${I('info')} Per serving, estimated${r.nutrition.fibre?` · fibre ${r.nutrition.fibre} g`:''}. Cost about <b class="num">&nbsp;${U.money(r.estCost*k)}&nbsp;</b> total, <span class="num">&nbsp;${U.money(r.estCost*k/servings)}&nbsp;</span> a serve. These are estimates, not live prices.</p>
      <div class="grid g2" style="align-items:start">
        <section><div class="cardhead"><h3>Ingredients</h3><span class="small muted">${have}/${total} in your kitchen</span></div>
          ${r.ingredients.map((i,ix)=>`<div class="ing"><div><div>${h(i.name)}</div><div class="row" style="gap:6px;margin-top:2px">${i.basic?'<span class="badge">Basic</span>':i.fromInventory?'<span class="badge ok">In kitchen</span>':'<span class="badge warn">Need to buy</span>'}${opts.readonly?'':`<button class="btn sm ghost" data-sub="${ix}" style="min-height:28px;padding:0 8px">Replace</button>`}</div></div><span class="q">${h(U.qty(U.round(i.qty*k,i.qty*k<10?1:0),i.unit))}</span></div>`).join('')}
          <div id="subbox" style="margin-top:10px"></div>
        </section>
        <section><h3>Method</h3><ol>${r.steps.map(s=>`<li>${h(s)}</li>`).join('')||'<li class="muted">No steps yet.</li>'}</ol>
          ${r.storage?`<div class="card flat" style="margin-top:16px;padding:14px"><b class="small">Storage</b><p class="small" style="margin-top:4px">${h(r.storage)}</p></div>`:''}
        </section>
      </div>
      <hr class="s"><div class="row between"><span class="small muted">Your rating</span><span class="stars">${[1,2,3,4,5].map(n=>`<button data-rate="${n}" class="${n<=(r.rating||0)?'on':''}" aria-label="${n} star${n>1?'s':''}">★</button>`).join('')}</span></div>
    </div>`;
  };
  const foot = () => opts.readonly ? '' : `<button class="btn" data-a="save">${I('heart', r.saved?'fill="currentColor"':'')} ${r.saved?'Saved':'Save'}</button>
    ${r.missing.length?`<button class="btn" data-a="shop">${I('cart')} Add ${r.missing.length} missing to list</button>`:''}
    <button class="btn" data-a="plan">${I('cal')} Add to plan</button>
    <button class="btn pri" data-a="cooked">${I('check')} Mark as cooked</button>`;
  const m=UI.modal({title:r.name, body:body(), foot:foot(), wide:true});
  const refresh=()=>{ m.setBody(body()); m.setFoot(foot()); };
  m.el.addEventListener('click', async e=>{
    const sv=e.target.closest('[data-sv]'); if(sv){ servings=Math.max(1,Math.min(20,servings+ +sv.dataset.sv)); refresh(); return; }
    const rt=e.target.closest('[data-rate]'); if(rt){ r.rating=+rt.dataset.rate; await SP.Store.saveRecipe(r); refresh(); SP.App.render(); return; }
    const sb=e.target.closest('[data-sub]'); if(sb){ substitute(r, +sb.dataset.sub, m, refresh); return; }
    const a=e.target.closest('[data-a]'); if(!a) return;
    if (a.dataset.a==='save'){ await UI.toggleSave(r); refresh(); }
    if (a.dataset.a==='shop'){ const k=scale(); const n=SP.Shop.addItems(r.ingredients.filter(i=>!i.fromInventory&&!i.basic).map(i=>({name:i.name,qty:U.round(i.qty*k,1),unit:i.unit,category:i.category,est:i.estCost*k})),'recipe'); UI.toast(`Added ${n} item${n==1?'':'s'} to your shopping list`); SP.App.render(); }
    if (a.dataset.a==='plan'){ UI.addToPlanModal(r); }
    if (a.dataset.a==='cooked'){ m.close(); UI.cookedModal(r, {servings, ...opts}); }
  });
  return m;
};
async function substitute(r, ix, m, refresh){
  const ing=r.ingredients[ix]; const box=m.$('#subbox'); const ctl=new AbortController();
  box.innerHTML=UI.thinking(`Finding a swap for ${ing.name}…`);
  box.querySelector('[data-stop]').onclick=()=>ctl.abort();
  try{
    const res=await SP.AI.substitute(r, ing.name, ctl.signal);
    const rep=res&&res.replacement; if(!rep||!rep.name) throw {code:'invalid_json'};
    const cand={name:String(rep.name),qty:+rep.qty||ing.qty,unit:String(rep.unit||ing.unit),category:SP.CATEGORIES.includes(rep.category)?rep.category:SP.guessCategory(rep.name),estCost:+rep.estCost||0};
    const hits=SP.Guard.check({name:'',ingredients:[cand]}); if(hits.length) throw {code:'allergen',message:`Suggested ${cand.name} contains ${hits.join(', ')}. Try again.`};
    cand.fromInventory = SP.Inv.available(cand.name,cand.unit) >= U.toBase(cand.qty,cand.unit).q*0.9;
    r.ingredients[ix]=cand;
    if (res.nutrition) for (const k of ['calories','protein','carbs','fat','fibre']) if (isFinite(+res.nutrition[k])) r.nutrition[k]=Math.round(+res.nutrition[k]);
    if (res.stepNote) r.steps.push('Swap note: '+String(res.stepNote));
    r.missing=r.ingredients.filter(i=>!i.fromInventory&&!i.basic).map(i=>i.name);
    r.estCost=U.round(r.ingredients.reduce((s,i)=>s+(+i.estCost||0),0),2);
    if (S.recipes.some(x=>x.id===r.id)) await SP.Store.saveRecipe(r);
    refresh(); UI.toast(`Replaced ${ing.name} with ${cand.name}`);
  }catch(e){ box.innerHTML=UI.err(e); }
}
UI.toggleSave = async r => {
  r.saved=!r.saved;
  if (r.saved || r.rating || r.cookedCount || r.inPlan) await SP.Store.saveRecipe(r); else await SP.Store.deleteRecipe(r.id);
  UI.toast(r.saved?'Saved to your recipes':'Removed from saved recipes'); SP.App.render();
};
UI.addToPlanModal = r => {
  const plan=SP.Plan.current();
  if (!plan){ UI.toast('Create a meal plan first'); location.hash='#planner'; return; }
  const m=UI.modal({title:'Add to meal plan', body:`<p class="muted" style="margin-bottom:14px">${h(r.name)} → ${h(plan.name)}</p><div class="formgrid"><label class="f">Day<select class="in" id="pd">${SP.DAYS.map((d,i)=>`<option value="${i}" ${i===U.dayIndex()?'selected':''}>${d}</option>`).join('')}</select></label><label class="f">Meal<select class="in" id="pk">${SP.MEALS.map(k=>`<option value="${k}" ${k===(SP.MEALS.includes(r.mealType)?r.mealType:'dinner')?'selected':''}>${SP.MEAL_NAMES[k]}</option>`).join('')}</select></label></div><p class="note" style="margin-top:12px">${I('info')} Anything already in that slot is replaced.</p>`, foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="pok">Add</button>`});
  m.$('#pok').onclick=async()=>{
    const di=+m.$('#pd').value, k=m.$('#pk').value;
    plan.days[di].entries[k]={id:U.id(), name:r.name, description:r.description, servings:r.servings, prepMinutes:r.prepMinutes, cookMinutes:r.cookMinutes, leftover:false, ingredients:U.clone(r.ingredients), nutrition:{...r.nutrition}, estCost:r.estCost, usesExpiring:r.usesExpiring||[], recipeId:r.id, cooked:false};
    r.inPlan=true; await SP.Store.saveRecipe(r); await SP.Store.savePlan(plan);
    m.close(); UI.toast(`Added to ${SP.DAYS[di]} ${SP.MEAL_NAMES[k].toLowerCase()}`); SP.App.render();
  };
};

/* ---------- mark as cooked: deduct inventory + log nutrition ---------- */
UI.cookedModal = (r, opts={}) => {
  const servings=opts.servings||r.servings; const k=servings/r.servings;
  const rows=r.ingredients.map((ing,ix)=>{
    if (ing.basic) return '';
    const matches=SP.Inv.match(ing.name);
    const sel=matches[0];
    let q=ing.qty*k, unit=ing.unit;
    if (sel && U.sameDim(unit, sel.unit)) { q=U.fromBase(U.toBase(q,unit).q, U.toBase(1,sel.unit).u, sel.unit); unit=sel.unit; }
    return `<div class="item" style="grid-template-columns:minmax(0,1fr) auto" data-row="${ix}">
      <div><div class="t">${h(ing.name)} <span class="muted small">· recipe uses ${h(U.qty(U.round(ing.qty*k,1),ing.unit))}</span></div>
        <select class="in" data-pick style="margin-top:6px;min-height:40px"><option value="">Don't take from kitchen</option>${matches.map((it,i)=>`<option value="${it.id}" ${i===0?'selected':''}>${h(it.name)} — ${h(U.qty(it.quantity,it.unit))} (${h(it.location)})</option>`).join('')}</select></div>
      <label class="f" style="width:120px">Used<span class="row" style="gap:4px;flex-wrap:nowrap"><input class="in num" data-q type="number" min="0" step="any" value="${U.round(q,2)}" style="width:80px"><span class="small" data-u>${h(sel?sel.unit:unit)}</span></span></label>
    </div>`;
  }).join('');
  const m=UI.modal({title:'Mark as cooked', wide:true, body:`
    <p class="muted" style="margin-bottom:12px">${h(r.name)} · ${servings} serving${servings>1?'s':''}. Check the amounts you actually used. They'll come out of your kitchen.</p>
    <div class="list">${rows||'<p class="muted">No ingredients to deduct.</p>'}</div>
    <hr class="s">
    <label class="check"><input type="checkbox" id="lognut" checked> Log nutrition for <input class="in num" id="eat" type="number" min="0" max="20" step="0.5" value="1" style="width:76px;min-height:38px"> serving(s) I ate</label>
    <p class="note">${I('info')} Nutrition is estimated per serving. Leftovers stay in your plan if you cooked extra.</p>`,
    foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="cok">Confirm cooked</button>`});
  m.$$('[data-row]').forEach(row=>{
    const pick=row.querySelector('[data-pick]');
    pick.onchange=()=>{ const it=S.inventory.items.find(i=>i.id===pick.value); const ing=r.ingredients[+row.dataset.row]; const u=row.querySelector('[data-u]'); const qi=row.querySelector('[data-q]');
      if (it){ let q=ing.qty*k; if(U.sameDim(ing.unit,it.unit)) q=U.fromBase(U.toBase(q,ing.unit).q,U.toBase(1,it.unit).u,it.unit); qi.value=U.round(q,2); u.textContent=it.unit; } };
  });
  m.$('#cok').onclick=async()=>{
    let used=0;
    for (const row of m.$$('[data-row]')){
      const id=row.querySelector('[data-pick]').value; const q=+row.querySelector('[data-q]').value;
      if (id && q>0){ const it=S.inventory.items.find(i=>i.id===id); if(it){ SP.Inv.consume(id,q,it.unit,'cooked'); used++; } }
    }
    if (m.$('#lognut').checked){ const n=+m.$('#eat').value||0; if(n>0) SP.Nutri.log({name:r.name, servings:n, source:'cooked', calories:r.nutrition.calories*n, protein:r.nutrition.protein*n, carbs:r.nutrition.carbs*n, fat:r.nutrition.fat*n, fibre:(r.nutrition.fibre||0)*n}); }
    r.cookedCount=(r.cookedCount||0)+1; r.lastCooked=U.today();
    if (!opts.planEntry) await SP.Store.saveRecipe(r);
    if (opts.planEntry){ const {plan,di,k:mk}=opts.planEntry; const e=plan.days[di].entries[mk]; if(e){ e.cooked=true; e.cookedAt=U.now(); } await SP.Store.savePlan(plan); }
    m.close(); UI.toast(`Cooked! ${used} ingredient${used==1?'':'s'} updated in your kitchen`); SP.App.render();
  };
};

/* ---------- inventory forms ---------- */
UI.itemForm = (item, {title, onSave, prefill={}}={}) => {
  const it=Object.assign({name:'',category:'',quantity:1,unit:'pcs',location:SP.ui.kitchenTab!=='all'&&SP.ui.kitchenTab!=='expiry'?SP.ui.kitchenTab:'fridge',purchased:U.today(),expiry:'',dateType:'use-by',value:'',notes:''}, prefill, item||{});
  const m=UI.modal({title:title||(item?'Edit item':'Add to kitchen'), body:`<form id="itf" class="formgrid" novalidate>
    <label class="f full">Ingredient name<input class="in" name="name" required value="${h(it.name)}" placeholder="e.g. Chicken breast" autocomplete="off"></label>
    <label class="f">Category<select class="in" name="category">${SP.CATEGORIES.map(c=>`<option ${c===(it.category||SP.guessCategory(it.name))?'selected':''}>${c}</option>`).join('')}</select></label>
    <label class="f">Storage<select class="in" name="location">${SP.LOCATIONS.map(l=>`<option value="${l.id}" ${l.id===it.location?'selected':''}>${l.name}</option>`).join('')}</select></label>
    <label class="f">Quantity<input class="in" name="quantity" type="number" min="0" step="any" value="${h(it.quantity)}" required></label>
    <label class="f">Unit<select class="in" name="unit">${SP.UNITS.map(u=>`<option ${u===it.unit?'selected':''}>${u}</option>`).join('')}</select></label>
    <label class="f">Purchase date<input class="in" name="purchased" type="date" value="${h(it.purchased)}"></label>
    <label class="f">Expiry date<span class="row" style="flex-wrap:nowrap;gap:6px"><input class="in" name="expiry" type="date" value="${h(it.expiry)}"><button type="button" class="btn sm" id="sugx" title="Fill a typical date for this kind of food">Typical</button></span></label>
    <label class="f">Date type<select class="in" name="dateType"><option value="use-by" ${it.dateType==='use-by'?'selected':''}>Use-by (safety)</option><option value="best-before" ${it.dateType==='best-before'?'selected':''}>Best-before (quality)</option></select></label>
    <label class="f">Estimated value (AUD)<span class="row" style="flex-wrap:nowrap;gap:6px"><input class="in" name="value" type="number" min="0" step="0.01" value="${h(it.value)}" placeholder="0.00"><button type="button" class="btn sm" id="sugv">Estimate</button></span></label>
    <label class="f full">Notes<input class="in" name="notes" value="${h(it.notes)}" placeholder="Optional"></label>
    <p class="note full">${I('info')} Copy the date from the packaging. A "Typical" date is only a guide and never means food is safe to eat. Use-by dates are about safety, best-before dates about quality.</p>
  </form>`, foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="itok">${item?'Save changes':'Add item'}</button>`});
  const f=m.$('#itf');
  f.name.addEventListener('blur',()=>{ if(!item && f.name.value){ const c=SP.guessCategory(f.name.value); f.category.value=c; f.location.value=SP.defaultLocation(c,f.name.value); } });
  m.$('#sugx').onclick=()=>{ f.expiry.value=U.addDays(f.purchased.value||U.today(), SP.suggestShelfDays(f.category.value,f.location.value)); f.dateType.value = ['Meat and seafood','Dairy'].includes(f.category.value)&&f.location.value!=='freezer'?'use-by':'best-before'; UI.toast('Typical date filled. Check it against the pack'); };
  m.$('#sugv').onclick=()=>{ const p=SP.Pricing.estimate(f.name.value,+f.quantity.value||1,f.unit.value,f.category.value); f.value.value=p.aud.toFixed(2); UI.toast(p.source==='builtin'?'Estimated from typical supermarket prices':'Rough category estimate. Adjust if needed'); };
  const save=()=>{
    const d=Object.fromEntries(new FormData(f)); d.name=d.name.trim();
    if (!d.name){ f.name.focus(); f.name.setCustomValidity('Enter a name'); f.name.reportValidity(); return; }
    d.quantity=+d.quantity||0; d.value=+d.value||0;
    onSave ? onSave(d) : (item ? SP.Inv.update(item.id,d) : SP.Inv.add(d));
    m.close(); UI.toast(item?'Saved':`${d.name} added to your ${SP.LOCATIONS.find(l=>l.id===d.location).name.toLowerCase()}`); SP.App.render();
  };
  m.$('#itok').onclick=save; f.addEventListener('submit',e=>{e.preventDefault();save();});
  return m;
};
UI.consumeModal = (item, action) => {
  const verb = action==='discarded' ? 'Discard' : 'Use';
  const m=UI.modal({title:`${verb} ${item.name}`, body:`<p class="muted" style="margin-bottom:12px">You have ${h(U.qty(item.quantity,item.unit))}.${action==='discarded'?' Discarded food counts toward your food-waste tracking.':''}</p>
    <div class="row" style="flex-wrap:nowrap"><input class="in num" id="cq" type="number" min="0" step="any" value="${item.quantity}" style="max-width:160px"><span>${h(item.unit)}</span><button class="btn sm" id="call">All</button></div>`,
    foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="cok">${verb}</button>`});
  m.$('#call').onclick=()=>m.$('#cq').value=item.quantity;
  m.$('#cok').onclick=()=>{ const q=+m.$('#cq').value; if(!(q>0)) return; const v=SP.Inv.consume(item.id,q,item.unit,action); m.close(); UI.toast(action==='discarded'?`Discarded (about ${U.money(v)} of food)`:`Marked ${U.qty(q,item.unit)} as used`); SP.App.render(); };
};
UI.itemActions = item => {
  const st=SP.Expiry.status(item); const adv=SP.Expiry.advice(item);
  const m=UI.modal({title:item.name, body:`
    <div class="row" style="margin-bottom:12px"><span class="badge ${st.cls}">${h(st.label)}</span><span class="muted small">${h(U.qty(item.quantity,item.unit))} · ${h(SP.LOCATIONS.find(l=>l.id===item.location)?.name||'')} · ${h(item.category)}${item.value?` · ${U.money(item.value)}`:''}</span>${item.demo?'<span class="demo">Sample</span>':''}</div>
    ${adv?`<div class="warnbox" style="margin-bottom:14px">${h(adv)}</div>`:''}
    ${item.notes?`<p class="small" style="margin-bottom:12px">${h(item.notes)}</p>`:''}
    <div class="grid g4" style="gap:10px">
      <button class="btn" data-a="used">${I('check')} Mark used</button>
      <button class="btn" data-a="discarded">${I('trash')} Discarded</button>
      <button class="btn" data-a="ok">${I('leaf')} Still available</button>
      <button class="btn" data-a="edit">${I('edit')} Edit</button>
    </div>
    <hr class="s"><p class="small muted" style="margin-bottom:8px">Move to</p>
    <div class="seg">${SP.LOCATIONS.map(l=>`<button data-mv="${l.id}" aria-pressed="${l.id===item.location}">${l.name}</button>`).join('')}</div>
    <hr class="s"><div class="row between"><span class="small muted">Added ${U.fmtShort((item.created_at||'').slice(0,10))}${item.purchased?` · bought ${U.fmtShort(item.purchased)}`:''}${item.expiry?` · ${item.dateType||'use-by'} ${U.fmtShort(item.expiry)}`:''}</span><button class="btn sm danger ghost" data-a="del">${I('trash')} Delete</button></div>`});
  m.el.addEventListener('click',e=>{
    const mv=e.target.closest('[data-mv]'); if(mv){ SP.Inv.move(item.id,mv.dataset.mv); m.close(); UI.toast(`Moved to ${mv.textContent.toLowerCase()}`); SP.App.render(); return; }
    const a=e.target.closest('[data-a]'); if(!a) return; const k=a.dataset.a;
    if (k==='used'||k==='discarded'){ m.close(); UI.consumeModal(item,k); }
    if (k==='ok'){ SP.Inv.update(item.id,{reviewedAt:U.today()}); SP.Inv.log('kept',item,0,0); m.close(); UI.toast('Marked as still available. Check it again before eating'); SP.App.render(); }
    if (k==='edit'){ m.close(); UI.itemForm(item); }
    if (k==='del'){ const rec=SP.Inv.remove(item.id); m.close(); SP.App.render(); UI.toast(`Deleted ${item.name}`, ()=>{ SP.Inv.restore(rec); SP.App.render(); }); }
  });
};
})();
