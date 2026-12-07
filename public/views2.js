/* Smart Pantry — views: planner, shopping, budget, nutrition */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U, h=U.esc, I=SP.icon, UI=SP.UI, ui=SP.ui, V=SP.V, ACT=SP.ACT;

/* ================= PLANNER ================= */
V.planner = () => {
  const plan=SP.Plan.current();
  const head=`<div class="pagehead"><div><h1>AI Meal Planner</h1><p>Seven days built from your kitchen, expiring food first, within your budget, diet and targets.</p></div>
    <div class="row"><button class="btn" data-act="plansList">${I('dup')} Saved plans <span class="muted">${S.plans.length}</span></button><button class="btn pri" data-act="newPlan">${I('spark')} ${plan?'New plan':'Generate my meal plan'}</button></div></div>`;
  if (ui.planBusy) return head+`<section class="card"><h3>Planning your week</h3>${UI.thinking(ui.planMsg||'Reading your kitchen…')}<p class="note" style="margin-top:12px">${I('info')} A full week usually takes one to two minutes.</p></section>`;
  if (!plan) return head+(ui.planErr?UI.err(ui.planErr):'')+`<div class="card flat empty"><h3>No plan this week</h3><p>Choose who you're feeding and which meals to plan. Smart Pantry will draft the week and build a shopping list.</p><button class="btn pri big" style="margin-top:18px" data-act="newPlan">${I('spark')} Generate My Meal Plan</button></div>`;
  const ents=SP.Plan.entries(plan), cost=SP.Plan.cost(plan), prog=SP.Plan.progress(plan);
  const meals=SP.MEALS.filter(k=>plan.meals.includes(k)||plan.days.some(d=>d.entries[k]));
  const fromInv=ents.reduce((s,e)=>s+(e.m.ingredients||[]).filter(i=>i.fromInventory).reduce((a,i)=>a+(+i.estCost||0),0),0);
  const avgKcal=Math.round(plan.days.reduce((s,d,i)=>s+SP.Nutri.planDay(plan,i).calories,0)/7);
  return head+(ui.planErr?UI.err(ui.planErr):'')+`
  <div class="row between" style="margin-bottom:14px"><div><h2>${h(plan.name)}</h2><p class="small muted" style="margin-top:4px">${plan.people} ${plan.people==1?'person':'people'} · ${h((SP.BUDGET_MODES.find(m=>m.id===plan.mode)||{}).name||'')} · ${U.money(plan.budget,0)} budget</p></div>
    <div class="row"><button class="btn sm" data-act="renamePlan">${I('edit')} Rename</button><button class="btn sm" data-act="dupPlan" data-id="${plan.id}">${I('dup')} Duplicate</button><button class="btn sm pri" data-act="shopFromPlan">${I('cart')} Build shopping list</button></div></div>
  <div class="grid g4" style="margin-bottom:18px">
    <div class="card stat"><div class="l">Estimated meal cost</div><div class="v num">${U.money(cost,0)}</div><div class="small muted">${U.money(cost/Math.max(1,ents.filter(e=>!e.m.leftover).length))} per meal · est.</div></div>
    <div class="card stat"><div class="l">Covered by your kitchen</div><div class="v num">${U.money(fromInv,0)}</div><div class="small muted">ingredient value you already own</div></div>
    <div class="card stat"><div class="l">Avg per person per day</div><div class="v num">${avgKcal}<span style="font-size:18px"> kcal</span></div><div class="small muted">${S.profile.targetsOn.calories?`target ${S.profile.targets.calories}`:'no target set'}</div></div>
    <div class="card stat"><div class="l">Cooked</div><div class="v num">${prog.done}/${prog.total}</div><div style="margin-top:10px">${V.meter(prog.done,prog.total||1)}</div></div>
  </div>
  ${ui.swapFrom?`<div class="banner"><span>${I('swap','width=18 height=18 style="vertical-align:-4px"')} Tap another slot to swap with <b>${h(plan.days[ui.swapFrom.di].entries[ui.swapFrom.k]?.name||'')}</b>.</span><button class="btn sm" data-act="cancelSwap">Cancel</button></div>`:`<p class="small muted" style="margin-bottom:10px">Drag meals to swap them, or open a meal for options.</p>`}
  <div class="week" id="week">${plan.days.map((d,di)=>{const date=U.addDays(plan.weekStart,di); const isToday=date===U.today(); const n=SP.Nutri.planDay(plan,di);
    return `<div class="day"><h4>${d.day.slice(0,3)}${isToday?' · today':''} <small>${U.fmtShort(date)}</small></h4>
      ${meals.map(k=>{const m=d.entries[k]; const picked=ui.swapFrom&&ui.swapFrom.di===di&&ui.swapFrom.k===k;
        return m?`<div class="slot${m.cooked?' cooked':''}${picked?' picked':''}" draggable="true" data-act="openSlot" data-di="${di}" data-k="${k}" tabindex="0" role="button" aria-label="${SP.MEAL_NAMES[k]}: ${h(m.name)}"><div class="k"><span>${SP.MEAL_NAMES[k]}</span>${m.cooked?'<span>Cooked</span>':m.leftover?'<span>Leftovers</span>':''}</div><div class="n">${h(m.name)}</div><div class="x num">${m.nutrition.calories} kcal · ${m.leftover?'$0':U.money(m.estCost,0)}</div></div>`
          :`<div class="slot empty" data-act="openSlot" data-di="${di}" data-k="${k}" tabindex="0" role="button">+ ${SP.MEAL_NAMES[k]}</div>`}).join('')}
      <div class="small muted" style="padding:2px 4px">${n.calories} kcal · ${n.protein} g protein</div></div>`}).join('')}</div>
  ${plan.notes?`<p class="note" style="margin-top:14px">${I('info')} ${h(plan.notes)}</p>`:''}
  ${plan.flagged?.length?`<div class="warnbox" style="margin-top:12px">Removed for your allergies: ${h(plan.flagged.join('; '))}. Fill those slots by opening them.</div>`:''}
  <p class="note" style="margin-top:10px">${I('info')} Per-serving nutrition and meal costs are estimates.</p>`;
};
let planCtl=null;
SP.stopPlan = () => planCtl&&planCtl.abort();
ACT.newPlan = () => {
  const p=S.profile; const ws=U.weekStart(); const next=U.addDays(ws,7);
  const m=UI.modal({title:'Generate my meal plan', body:`<form id="pf" class="stackv" novalidate>
    <div><span class="small muted">Household</span><div class="seg" id="ppl" style="margin-top:6px">${[1,2,3,4,'5+'].map(n=>`<button type="button" data-n="${n}" aria-pressed="${(n==='5+'?p.household>=5:p.household==n)}">${n}${n===1?' person':''}</button>`).join('')}</div>
      <label class="f" id="pcust" style="margin-top:8px;max-width:200px" ${p.household>=5?'':'hidden'}>Number of people<input class="in" name="people" type="number" min="5" max="20" value="${Math.max(5,p.household)}"></label></div>
    <div><span class="small muted">Meals to plan</span><div class="chips" style="margin-top:6px">${SP.MEALS.map(k=>`<label class="chip" style="cursor:pointer"><input type="checkbox" name="meal" value="${k}" ${p.meals.includes(k)?'checked':''} style="accent-color:var(--ink)"> ${SP.MEAL_NAMES[k]}</label>`).join('')}</div></div>
    <div class="formgrid">
      <label class="f">Week<select class="in" name="week"><option value="${ws}">This week (from Mon ${U.fmtShort(ws)})</option><option value="${next}">Next week (from Mon ${U.fmtShort(next)})</option></select></label>
      <label class="f">Weekly budget (AUD)<input class="in" name="budget" type="number" min="10" step="5" value="${p.budget}"></label>
      <label class="f">Budget mode<select class="in" name="mode">${SP.BUDGET_MODES.map(b=>`<option value="${b.id}" ${b.id===p.budgetMode?'selected':''}>${b.name}</option>`).join('')}</select></label>
    </div>
    <label class="f">Anything else? (optional)<textarea class="in" name="note" placeholder="e.g. quick dinners on weeknights, fish twice, no lunch on Saturday"></textarea></label>
    <p class="note">${I('info')} Uses your diet, allergies (strict), dislikes and nutrition targets from Settings.</p></form>`,
    foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="pgo">${I('spark')} Generate plan</button>`});
  let people=p.household>=5?Math.max(5,p.household):p.household;
  m.$('#ppl').onclick=e=>{ const b=e.target.closest('[data-n]'); if(!b) return; m.$$('#ppl button').forEach(x=>x.setAttribute('aria-pressed',x===b)); const n=b.dataset.n; m.$('#pcust').hidden=n!=='5+'; people=n==='5+'?+m.$('[name=people]').value||5:+n; };
  m.$('[name=people]').oninput=e=>people=Math.max(5,+e.target.value||5);
  m.$('#pgo').onclick=()=>{
    const f=m.$('#pf'); const meals=[...f.querySelectorAll('[name=meal]:checked')].map(x=>x.value);
    if (!meals.length){ UI.toast('Choose at least one meal'); return; }
    const cfg={people, meals, weekStart:f.week.value, budget:+f.budget.value||p.budget, mode:(SP.BUDGET_MODES.find(b=>b.id===f.mode.value)||{}).name, modeId:f.mode.value, note:f.note.value.trim()};
    m.close(); runPlan(cfg);
  };
};
async function runPlan(cfg){
  planCtl=new AbortController(); ui.planBusy=true; ui.planErr=null; ui.planMsg='Reading your kitchen…';
  if (location.hash!=='#planner') location.hash='#planner'; else SP.App.render();
  const total=7*cfg.meals.length;
  try{
    const {plan,flagged}=await SP.AI.plan({...cfg, signal:planCtl.signal, onProgress:({text,offset=0})=>{
      const n=offset+(text.match(/"nutrition"/g)||[]).length; const msg=n?`Planned ${Math.min(n,total)} of ${total} meals…`:'Thinking through your week…';
      if (msg!==ui.planMsg){ ui.planMsg=msg; const t=document.querySelector('main .tt'); if(t) t.textContent=msg; } }});
    plan.mode=cfg.modeId; plan.flagged=flagged;
    if (!SP.Plan.entries(plan).length) throw {code:'invalid_json'};
    await SP.Store.savePlan(plan); S.profile.currentPlanId=plan.id; SP.Store.save('profile');
    const r=buildShopping(plan);
    UI.toast(`Your week is planned. ${r.n} item${r.n==1?'':'s'} added to your shopping list`);
  }catch(e){ if(e.code!=='cancelled') ui.planErr=e; }
  ui.planBusy=false; SP.App.render();
}
function buildShopping(plan){
  const {items,savedValue}=SP.Shop.fromPlan(plan);
  S.shopping.items=S.shopping.items.filter(i=>i.source!=='plan'||i.checked);
  S.shopping.items.push(...items); S.shopping.planId=plan.id; S.shopping.savedValue=savedValue; S.shopping.generatedAt=U.now();
  SP.Store.save('shopping'); return {n:items.length,savedValue};
}
ACT.shopFromPlan = () => { const plan=SP.Plan.current(); if(!plan){ UI.toast('Generate a meal plan first'); return; } const r=buildShopping(plan); UI.toast(`Shopping list built: ${r.n} item${r.n==1?'':'s'}`); location.hash='#shopping'; SP.App.render(); };
ACT.cancelSwap = () => { ui.swapFrom=null; SP.App.render(); };
async function swap(plan,a,b){
  const ea=plan.days[a.di].entries[a.k], eb=plan.days[b.di].entries[b.k];
  if (eb) plan.days[a.di].entries[a.k]=eb; else delete plan.days[a.di].entries[a.k];
  if (ea) plan.days[b.di].entries[b.k]=ea; else delete plan.days[b.di].entries[b.k];
  ui.swapFrom=null; await SP.Store.savePlan(plan); SP.App.render(); UI.toast('Meals swapped');
}
SP.planSwap = swap;
ACT.openSlot = el => {
  const plan=SP.Plan.current(); if(!plan) return; const di=+el.dataset.di, k=el.dataset.k;
  if (ui.swapFrom){ if(ui.swapFrom.di===di&&ui.swapFrom.k===k){ ui.swapFrom=null; SP.App.render(); return; } swap(plan, ui.swapFrom, {di,k}); return; }
  const m0=plan.days[di].entries[k]; const where=`${SP.DAYS[di]} ${SP.MEAL_NAMES[k].toLowerCase()}`;
  if (!m0){
    const saved=S.recipes.filter(r=>r.saved);
    const m=UI.modal({title:`Fill ${where}`, body:`<div class="stackv">
      <button class="btn pri" data-a="gen">${I('spark')} Suggest a meal with AI</button>
      <div><h3>From saved recipes</h3>${saved.length?`<div class="list">${saved.map(r=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t">${h(r.name)}</div><div class="s">${r.nutrition.calories} kcal · ${U.money(r.estCost)}</div></div><button class="btn sm" data-r="${r.id}">Add</button></div>`).join('')}</div>`:'<p class="small muted">No saved recipes yet.</p>'}</div>
      <div><h3>Add your own</h3><div class="row" style="flex-wrap:nowrap"><input class="in" id="mn" placeholder="e.g. Takeaway night, Toasted sandwiches"><button class="btn" data-a="man">Add</button></div></div></div>`});
    m.el.addEventListener('click',async e=>{
      const r=e.target.closest('[data-r]'); if(r){ const rec=S.recipes.find(x=>x.id===r.dataset.r); plan.days[di].entries[k]={id:U.id(),name:rec.name,description:rec.description,servings:rec.servings,prepMinutes:rec.prepMinutes,cookMinutes:rec.cookMinutes,leftover:false,ingredients:U.clone(rec.ingredients),nutrition:{...rec.nutrition},estCost:rec.estCost,recipeId:rec.id,cooked:false}; await SP.Store.savePlan(plan); m.close(); SP.App.render(); return; }
      const a=e.target.closest('[data-a]'); if(!a) return;
      if (a.dataset.a==='man'){ const n=m.$('#mn').value.trim(); if(!n) return; plan.days[di].entries[k]={id:U.id(),name:n,description:'Added by you',servings:plan.people,prepMinutes:0,cookMinutes:0,leftover:false,ingredients:[],nutrition:{calories:0,protein:0,carbs:0,fat:0,fibre:0},estCost:0,manual:true,cooked:false}; await SP.Store.savePlan(plan); m.close(); SP.App.render(); }
      if (a.dataset.a==='gen'){ m.close(); regenSlot(plan,di,k,''); }
    });
    return;
  }
  const mm=m0;
  const body=`<p class="muted" style="margin-bottom:12px">${h(mm.description)}</p>
    <div class="row small" style="gap:6px 16px;margin-bottom:12px"><span>${mm.servings} serving${mm.servings>1?'s':''}</span>${mm.prepMinutes+mm.cookMinutes?`<span>${mm.prepMinutes+mm.cookMinutes} min</span>`:''}<span class="num">${mm.leftover?'Leftovers · $0':U.money(mm.estCost)+' est.'}</span>${mm.cooked?'<span class="badge ok">Cooked</span>':''}</div>
    ${mm.nutrition.calories?`<div class="macros" style="margin-bottom:6px"><div><b>${mm.nutrition.calories}</b><span>kcal</span></div><div><b>${mm.nutrition.protein}g</b><span>protein</span></div><div><b>${mm.nutrition.carbs}g</b><span>carbs</span></div><div><b>${mm.nutrition.fat}g</b><span>fat</span></div></div><p class="note" style="margin-bottom:14px">Per serving, estimated.</p>`:''}
    ${mm.leftover?`<p class="small">Leftovers from ${h(mm.leftoverOf||'an earlier meal')}.</p>`:mm.ingredients.length?`<h3>Ingredients</h3>${mm.ingredients.map(i=>`<div class="ing"><span>${h(i.name)} ${i.fromInventory?'<span class="badge ok">In kitchen</span>':''}</span><span class="q">${h(U.qty(i.qty,i.unit))}</span></div>`).join('')}`:''}
    <hr class="s"><label class="f">Regenerate with a note (optional)<span class="row" style="flex-wrap:nowrap"><input class="in" id="rn" placeholder="e.g. something vegetarian, under 20 minutes"><button class="btn" data-a="regen">${I('refresh')} Regenerate</button></span></label>
    <div class="row" style="margin-top:14px"><button class="btn sm" data-a="swap">${I('swap')} Swap with…</button><button class="btn sm" data-a="edit">${I('edit')} Rename</button><button class="btn sm danger ghost" data-a="del">${I('trash')} Remove</button></div>`;
  const m=UI.modal({title:`${SP.DAYS[di]} · ${SP.MEAL_NAMES[k]}: ${mm.name}`, body, wide:false,
    foot:`${mm.leftover||mm.manual?'':`<button class="btn" data-a="full">${I('book')} Full recipe</button>`}${mm.cooked?`<button class="btn" data-a="uncook">Mark not cooked</button>`:`<button class="btn pri" data-a="cooked">${I('check')} Mark as cooked</button>`}`});
  m.el.addEventListener('click',async e=>{
    const a=e.target.closest('[data-a]'); if(!a) return; const act=a.dataset.a;
    if (act==='regen'){ const note=m.$('#rn').value.trim(); m.close(); regenSlot(plan,di,k,note); }
    if (act==='swap'){ ui.swapFrom={di,k}; m.close(); SP.App.render(); }
    if (act==='edit'){ const n=prompt2(m, mm.name); n.then(async v=>{ if(v){ mm.name=v; await SP.Store.savePlan(plan); m.close(); SP.App.render(); } }); }
    if (act==='del'){ delete plan.days[di].entries[k]; await SP.Store.savePlan(plan); m.close(); SP.App.render(); UI.toast('Removed', async()=>{ plan.days[di].entries[k]=mm; await SP.Store.savePlan(plan); SP.App.render(); }); }
    if (act==='uncook'){ mm.cooked=false; await SP.Store.savePlan(plan); m.close(); SP.App.render(); }
    if (act==='cooked'){
      m.close();
      if (mm.leftover||!mm.ingredients.length){ mm.cooked=true; await SP.Store.savePlan(plan); if(mm.nutrition.calories) SP.Nutri.log({name:mm.name,servings:1,source:'plan',calories:mm.nutrition.calories,protein:mm.nutrition.protein,carbs:mm.nutrition.carbs,fat:mm.nutrition.fat,fibre:mm.nutrition.fibre||0}); SP.App.render(); UI.toast('Marked as eaten'); return; }
      const rec=mm.recipeId&&S.recipes.find(r=>r.id===mm.recipeId);
      const r = rec || SP.AI.normaliseRecipe({...mm, mealType:k, steps:[], difficulty:'Easy'});
      r.ingredients=r.ingredients.map(i=>({...i})); UI.cookedModal(r,{planEntry:{plan,di,k}});
    }
    if (act==='full'){
      const rec=mm.recipeId&&S.recipes.find(r=>r.id===mm.recipeId);
      if (rec){ m.close(); UI.recipeModal(rec); return; }
      const ctl=new AbortController(); m.setBody(UI.thinking('Writing the full recipe…')); m.setFoot(''); m.$('[data-stop]').onclick=()=>ctl.abort();
      try{ const r=await SP.AI.expandMeal(mm, ctl.signal); r.inPlan=true; await SP.Store.saveRecipe(r); mm.recipeId=r.id; await SP.Store.savePlan(plan); m.close(); UI.recipeModal(r); }
      catch(err){ m.setBody(UI.err(err)); }
    }
  });
};
function prompt2(parent, value){
  return new Promise(res=>{ let done=false; const m=UI.modal({title:'Rename', body:`<input class="in" id="pv" value="${h(value)}">`, foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="pok">Save</button>`, onClose:()=>{ if(!done) res(null); }});
    const ok=()=>{ done=true; const v=m.$('#pv').value.trim(); m.close(); res(v||null); }; m.$('#pok').onclick=ok; m.$('#pv').onkeydown=e=>{ if(e.key==='Enter') ok(); }; });
}
SP.prompt2=prompt2;
async function regenSlot(plan,di,k,note){
  const old=plan.days[di].entries[k]; ui.regenSlot={di,k};
  const ctl=new AbortController(); const tm=UI.modal({title:`New ${SP.MEAL_NAMES[k].toLowerCase()} for ${SP.DAYS[di]}`, body:UI.thinking('Finding a meal that fits your week…')});
  tm.$('[data-stop]').onclick=()=>ctl.abort();
  try{ const m=await SP.AI.regenMeal(plan,di,k,note,ctl.signal); plan.days[di].entries[k]=m; await SP.Store.savePlan(plan); tm.close(); SP.App.render();
    UI.toast(`${SP.DAYS[di]}: ${m.name}`, old?async()=>{ plan.days[di].entries[k]=old; await SP.Store.savePlan(plan); SP.App.render(); }:null); }
  catch(e){ if(e.code==='cancelled') tm.close(); else tm.setBody(UI.err(e)); }
}
ACT.renamePlan = async () => { const plan=SP.Plan.current(); const v=await prompt2(null, plan.name); if(v){ plan.name=v; await SP.Store.savePlan(plan); SP.App.render(); } };
ACT.dupPlan = async el => {
  const src=S.plans.find(p=>p.id===el.dataset.id); if(!src) return;
  const ws=U.weekStart(); const target = src.weekStart===ws ? U.addDays(ws,7) : ws;
  const copy=U.clone(src); copy.id=U.id(); copy.weekStart=target; copy.name=`${src.name.replace(/ \(copy\)$/,'')} (copy)`; copy.created_at=null;
  copy.days.forEach(d=>{ for(const k in d.entries){ d.entries[k].cooked=false; d.entries[k].id=U.id(); } });
  await SP.Store.savePlan(copy); S.profile.currentPlanId=copy.id; SP.Store.save('profile');
  document.querySelectorAll('.scrim').forEach(x=>x.remove());
  UI.toast(`Duplicated for the week of ${U.fmtShort(target)}`); location.hash='#planner'; SP.App.render();
};
ACT.plansList = () => {
  const cur=S.profile.currentPlanId;
  const list=[...S.plans].sort((a,b)=>(b.weekStart||'')<(a.weekStart||'')?-1:1);
  const m=UI.modal({title:'Saved meal plans', body: list.length?`<div class="list">${list.map(p=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t">${h(p.name)} ${p.id===cur?'<span class="badge inv">Current</span>':''}</div><div class="s">Week of ${U.fmtShort(p.weekStart)} · ${p.people} people · ${SP.Plan.entries(p).length} meals · ${U.money(SP.Plan.cost(p),0)} est.</div></div>
    <div class="acts">${p.id!==cur?`<button class="btn sm" data-open="${p.id}">Open</button>`:''}<button class="btn sm" data-act="dupPlan" data-id="${p.id}">Duplicate</button><button class="iconbtn" data-del="${p.id}" aria-label="Delete ${h(p.name)}">${I('trash')}</button></div></div>`).join('')}</div>`:`<p class="muted">Plans you generate are saved here automatically.</p>`});
  m.el.addEventListener('click',async e=>{
    const o=e.target.closest('[data-open]'); if(o){ S.profile.currentPlanId=o.dataset.open; SP.Store.save('profile'); m.close(); location.hash='#planner'; SP.App.render(); }
    const d=e.target.closest('[data-del]'); if(d){ if(!(await UI.confirm('Delete this plan?','The plan is removed for good. Your shopping list and kitchen stay as they are.','Delete',true))) return; await SP.Store.deletePlan(d.dataset.del); if(S.profile.currentPlanId===d.dataset.del){ S.profile.currentPlanId=null; SP.Store.save('profile'); } m.close(); SP.App.render(); ACT.plansList(); }
  });
};

/* ================= SHOPPING ================= */
V.shopping = () => {
  const items=S.shopping.items, open=items.filter(i=>!i.checked), done=items.filter(i=>i.checked);
  const pending=done.filter(i=>!i.addedToKitchen);
  const groups=SP.CATEGORIES.map(c=>[c,items.filter(i=>i.category===c)]).filter(g=>g[1].length);
  return `<div class="pagehead"><div><h1>Shopping List</h1><p>Built from your meal plan, minus what's already in your kitchen. Tick items off as you shop.</p></div>
    <div class="row"><button class="btn" data-act="copyList">${I('copy')} Copy list</button><button class="btn pri" data-act="shopFromPlan">${I('refresh')} Build from meal plan</button></div></div>
  <div class="grid g4" style="margin-bottom:18px">
    <div class="card stat"><div class="l">To buy</div><div class="v num">${open.length}</div></div>
    <div class="card stat"><div class="l">Estimated cost</div><div class="v num">${U.money(SP.Shop.total(true),0)}</div><div class="small muted">of ${U.money(S.profile.budget,0)} weekly budget</div></div>
    <div class="card stat"><div class="l">Skipped (already have)</div><div class="v num">${U.money(S.shopping.savedValue||0,0)}</div><div class="small muted">kitchen items the plan uses</div></div>
  </div>
  <form class="card row" id="addshop" style="margin-bottom:18px;padding:14px" novalidate>
    <input class="in" name="name" placeholder="Add an item, e.g. 2L milk" style="flex:3 1 200px" aria-label="Item name">
    <input class="in num" name="qty" type="number" min="0" step="any" value="1" style="flex:1 1 70px;max-width:100px" aria-label="Quantity">
    <select class="in" name="unit" style="flex:1 1 80px;max-width:110px" aria-label="Unit">${SP.UNITS.map(u=>`<option ${u==='pcs'?'selected':''}>${u}</option>`).join('')}</select>
    <button class="btn pri" type="submit">${I('plus')} Add</button>
  </form>
  ${!items.length?`<div class="card flat empty"><h3>Your list is empty</h3><p>${SP.Plan.current()?'Build it from your meal plan, or add items above.':'Generate a meal plan and the list fills itself, or add items above.'}</p></div>`:`
  ${pending.length?`<div class="banner"><span><b>${pending.length}</b> ticked item${pending.length==1?'':'s'} not yet in your kitchen.</span><span class="row"><button class="btn sm pri" data-act="toKitchenAll">${I('kitchen')} Add to kitchen</button><button class="btn sm" data-act="recordSpend">${I('wallet')} Record what I spent</button></span></div>`:''}
  <section class="card" style="padding-top:4px">${groups.map(([c,list])=>`<div class="shopcat"><h3>${c}<small class="num">${U.money(list.reduce((s,i)=>s+(+i.est||0),0))}</small></h3>
    ${list.map(i=>`<div class="sitem${i.checked?' done':''}"><input type="checkbox" data-act="toggleShop" data-id="${i.id}" ${i.checked?'checked':''} aria-label="Bought ${h(i.name)}">
      <div><div class="t">${h(U.qty(i.qty,i.unit))} ${h(i.name)}</div><div class="small muted">${i.source==='plan'?'Meal plan':i.source==='recipe'?'Recipe':i.source==='assistant'?'Assistant':'Added by you'}${i.have?` · you have ${h(U.qty(...U.niceBase(i.have, U.toBase(1,i.unit).u)))}`:''}${i.addedToKitchen?' · in kitchen':''}</div></div>
      <span class="num small">${U.money(i.est)} <span class="est">est.</span></span>
      <span class="acts">${i.checked&&!i.addedToKitchen?`<button class="btn sm" data-act="toKitchen" data-id="${i.id}">→ Kitchen</button>`:''}<button class="iconbtn" data-act="editShop" data-id="${i.id}" aria-label="Edit ${h(i.name)}">${I('edit')}</button><button class="iconbtn" data-act="delShop" data-id="${i.id}" aria-label="Remove ${h(i.name)}">${I('x')}</button></span></div>`).join('')}</div>`).join('')}
    ${done.length?`<div class="row" style="margin-top:16px"><button class="btn sm" data-act="recordSpend">${I('wallet')} Record what I spent</button><button class="btn sm" data-act="clearDone">Clear ${done.length} ticked</button></div>`:''}
  </section>
  <p class="note" style="margin-top:12px">${I('info')} Prices are estimates from typical Australian supermarket prices, not live Coles or Woolworths prices.</p>`}`;
};
ACT.toggleShop = el => { const i=S.shopping.items.find(x=>x.id===el.dataset.id); if(!i) return; i.checked=el.checked; i.checkedAt=i.checked?U.now():null; SP.Store.save('shopping'); SP.App.render(); };
ACT.delShop = el => { const ix=S.shopping.items.findIndex(x=>x.id===el.dataset.id); if(ix<0) return; const [it]=S.shopping.items.splice(ix,1); SP.Store.save('shopping'); SP.App.render(); UI.toast(`Removed ${it.name}`,()=>{ S.shopping.items.splice(ix,0,it); SP.Store.save('shopping'); SP.App.render(); }); };
ACT.editShop = el => {
  const it=S.shopping.items.find(x=>x.id===el.dataset.id); if(!it) return;
  const m=UI.modal({title:'Edit item', body:`<div class="formgrid"><label class="f full">Name<input class="in" id="en" value="${h(it.name)}"></label><label class="f">Quantity<input class="in" id="eq" type="number" step="any" min="0" value="${it.qty}"></label><label class="f">Unit<select class="in" id="eu">${SP.UNITS.map(u=>`<option ${u===it.unit?'selected':''}>${u}</option>`).join('')}</select></label><label class="f">Category<select class="in" id="ec">${SP.CATEGORIES.map(c=>`<option ${c===it.category?'selected':''}>${c}</option>`).join('')}</select></label><label class="f">Estimated cost<input class="in" id="ee" type="number" step="0.01" min="0" value="${it.est}"></label></div>`, foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="eok">Save</button>`});
  m.$('#eok').onclick=()=>{ it.name=m.$('#en').value.trim()||it.name; it.qty=+m.$('#eq').value||it.qty; it.unit=m.$('#eu').value; it.category=m.$('#ec').value; it.est=+m.$('#ee').value||0; it.priceSource='user'; SP.Store.save('shopping'); m.close(); SP.App.render(); };
};
ACT.clearDone = () => { const before=[...S.shopping.items]; S.shopping.items=S.shopping.items.filter(i=>!i.checked); SP.Store.save('shopping'); SP.App.render(); UI.toast('Cleared ticked items',()=>{ S.shopping.items=before; SP.Store.save('shopping'); SP.App.render(); }); };
ACT.copyList = async () => {
  const lines=[]; for (const c of SP.CATEGORIES){ const l=S.shopping.items.filter(i=>i.category===c&&!i.checked); if(!l.length) continue; lines.push(c.toUpperCase()); l.forEach(i=>lines.push(`- ${U.qty(i.qty,i.unit)} ${i.name}`)); lines.push(''); }
  try{ await navigator.clipboard.writeText(lines.join('\n')||'Shopping list is empty'); UI.toast('Shopping list copied'); }catch(e){ UI.toast('Copy was blocked by the browser'); }
};
function toKitchen(items){
  const m=UI.modal({title:'Add purchases to kitchen', wide:true, body:`<p class="muted" style="margin-bottom:12px">Check where each item goes. Add expiry dates from the packaging now or later.</p>
    <div class="list">${items.map(i=>{const loc=SP.defaultLocation(i.category,i.name);return `<div class="item" data-i="${i.id}" style="grid-template-columns:minmax(0,1fr)"><div class="t">${h(U.qty(i.qty,i.unit))} ${h(i.name)}</div>
      <div class="formgrid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:8px;margin-top:6px"><select class="in" data-f="location" aria-label="Storage">${SP.LOCATIONS.map(l=>`<option value="${l.id}" ${l.id===loc?'selected':''}>${l.name}</option>`).join('')}</select>
      <input class="in" data-f="expiry" type="date" aria-label="Expiry date"><select class="in" data-f="dateType" aria-label="Date type"><option value="use-by">Use-by</option><option value="best-before" ${['Pantry','Frozen','Bakery'].includes(i.category)||loc==='freezer'?'selected':''}>Best-before</option></select></div></div>`}).join('')}</div>`,
    foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="kok">Add ${items.length} to kitchen</button>`});
  m.$('#kok').onclick=()=>{
    for (const row of m.$$('[data-i]')){
      const i=S.shopping.items.find(x=>x.id===row.dataset.i); if(!i) continue; const g=f=>row.querySelector(`[data-f=${f}]`).value;
      SP.Inv.add({name:i.name,quantity:i.qty,unit:i.unit,category:i.category,location:g('location'),expiry:g('expiry'),dateType:g('dateType'),value:i.est,purchased:U.today()});
      SP.Inv.log('purchased',{name:i.name,category:i.category,unit:i.unit},i.qty,i.est); i.addedToKitchen=true;
    }
    SP.Store.save('shopping'); m.close(); UI.toast(`Added ${items.length} item${items.length==1?'':'s'} to your kitchen`); SP.App.render();
  };
}
ACT.toKitchen = el => { const i=S.shopping.items.find(x=>x.id===el.dataset.id); i&&toKitchen([i]); };
ACT.toKitchenAll = () => toKitchen(S.shopping.items.filter(i=>i.checked&&!i.addedToKitchen));
ACT.recordSpend = () => {
  const est=S.shopping.items.filter(i=>i.checked&&!i.spendRecorded).reduce((s,i)=>s+(+i.est||0),0);
  const m=UI.modal({title:'Record grocery spend', body:`<div class="formgrid"><label class="f">Amount paid (AUD)<input class="in" id="sa" type="number" step="0.01" min="0" value="${est?U.round(est,2):''}" placeholder="0.00"></label><label class="f">Date<input class="in" id="sd" type="date" value="${U.today()}"></label><label class="f full">Store<input class="in" id="ss" placeholder="e.g. Woolworths, local market"></label></div><p class="note" style="margin-top:10px">${I('info')} Prefilled with the estimate for your ticked items (${U.money(est)}). Enter what your receipt says to compare.</p>`, foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="sok">Save</button>`});
  m.$('#sok').onclick=()=>{ const a=+m.$('#sa').value; if(!(a>0)){ UI.toast('Enter an amount'); return; } S.spend.entries.unshift({id:U.id(),date:m.$('#sd').value||U.today(),amount:U.round(a,2),store:m.$('#ss').value.trim(),estimate:U.round(est,2),created_at:U.now()}); S.shopping.items.forEach(i=>{ if(i.checked) i.spendRecorded=true; }); SP.Store.save('spend'); SP.Store.save('shopping'); m.close(); UI.toast(`Recorded ${U.money(a)}`); SP.App.render(); };
};

/* ================= BUDGET ================= */
V.budget = () => {
  const p=S.profile, plan=SP.Plan.current();
  const spent=SP.Budget.weekSpend(), open=SP.Shop.total(true), remaining=p.budget-spent-open;
  const ents=plan?SP.Plan.entries(plan).filter(e=>!e.m.leftover):[];
  const planCost=plan?SP.Plan.cost(plan):0; const servings=ents.reduce((s,e)=>s+(e.m.servings||1),0);
  const fromInv=plan?SP.Plan.entries(plan).reduce((s,e)=>s+(e.m.ingredients||[]).filter(i=>i.fromInventory).reduce((a,i)=>a+(+i.estCost||0),0),0):0;
  const weeks=SP.Budget.weeks(6); const series=weeks.map(w=>{ const pl=S.plans.find(x=>x.weekStart===w); return [w,SP.Budget.weekSpend(w), pl?SP.Plan.cost(pl):0]; });
  const mx=Math.max(p.budget,...series.map(s=>Math.max(s[1],s[2])))*1.1||100;
  const ws=U.weekStart(); const thisWeek=S.spend.entries.filter(e=>e.date>=ws).sort((a,b)=>b.date<a.date?-1:1);
  return `<div class="pagehead"><div><h1>Budget</h1><p>Your weekly grocery budget, what the plan should cost, and what you actually spend.</p></div><button class="btn pri" data-act="recordSpend">${I('plus')} Record spend</button></div>
  <section class="card" style="margin-bottom:18px"><div class="row between" style="align-items:flex-start">
    <div><div class="small muted">Weekly budget</div><div style="font-family:var(--serif);font-size:clamp(40px,6vw,60px);line-height:1">${U.money(p.budget,0)}</div></div>
    <div class="stackv" style="gap:8px"><div class="chips">${[50,75,100,150,200].map(v=>`<button class="chip" data-act="setBudget" data-v="${v}" aria-pressed="${p.budget===v}">$${v}</button>`).join('')}</div>
    <div class="row" style="flex-wrap:nowrap"><input class="in num" id="bcustom" type="number" min="10" step="5" placeholder="Custom" style="max-width:140px" aria-label="Custom budget"><button class="btn sm" data-act="setBudgetCustom">Set</button></div></div></div>
    <hr class="s"><div class="small muted" style="margin-bottom:8px">Budget mode: how hard the planner chases savings</div>
    <div class="grid g4" style="gap:10px">${SP.BUDGET_MODES.map(b=>`<button class="card${p.budgetMode===b.id?'':' flat'}" style="text-align:left;cursor:pointer;padding:14px;${p.budgetMode===b.id?'border-color:var(--ink);border-width:2px':''}" data-act="setMode" data-v="${b.id}" aria-pressed="${p.budgetMode===b.id}"><b>${b.name}</b><div class="small muted" style="margin-top:4px">${b.d}</div></button>`).join('')}</div>
  </section>
  <div class="grid g4" style="margin-bottom:18px">
    <div class="card stat"><div class="l">Spent this week</div><div class="v num">${U.money(spent,0)}</div><div class="small muted">from receipts you recorded</div></div>
    <div class="card stat"><div class="l">Estimated shopping cost</div><div class="v num">${U.money(open,0)}</div><div class="small muted">open shopping list (est.)</div></div>
    <div class="card stat"><div class="l">Remaining</div><div class="v num" style="${remaining<0?'color:var(--bad)':''}">${U.money(remaining,0)}</div><div class="small muted">budget − spent − list</div></div>
    <div class="card stat"><div class="l">Potential savings</div><div class="v num">${U.money(Math.max(fromInv,S.shopping.savedValue||0),0)}</div><div class="small muted">plan ingredients you already own</div></div>
    <div class="card stat"><div class="l">Cost per meal</div><div class="v num">${ents.length?U.money(planCost/ents.length):'—'}</div><div class="small muted">current plan, est.</div></div>
    <div class="card stat"><div class="l">Cost per serving</div><div class="v num">${servings?U.money(planCost/servings):'—'}</div><div class="small muted">current plan, est.</div></div>
  </div>
  <div class="grid g2" style="margin-bottom:18px">
    <section class="card"><div class="cardhead"><h3>Estimated vs actual</h3><span class="small muted">6 weeks</span></div>
      <div class="bars" style="height:190px">${series.map(([w,a,e])=>`<div class="b"><div class="pair"><i class="alt" style="height:${e/mx*100}%" title="Plan estimate ${U.money(e)}"></i><i style="height:${a/mx*100}%" title="Actual ${U.money(a)}"></i></div><span>${U.fmtShort(w)}</span></div>`).join('')}<div class="tgt" style="bottom:calc(${p.budget/mx*100}% + 18px)"><em>budget</em></div></div>
      <p class="small muted" style="margin-top:10px"><span class="dot" style="color:var(--line2)"></span> Plan estimate &nbsp; <span class="dot"></span> Actual spend</p></section>
    <section class="card"><div class="cardhead"><h3>This week's receipts</h3><span class="small muted num">${U.money(spent)}</span></div>
      ${thisWeek.length?`<div class="list">${thisWeek.map(e=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto auto"><div><div class="t">${h(e.store||'Groceries')}</div><div class="s">${U.fmtDate(e.date)}${e.estimate?` · estimate was ${U.money(e.estimate)}`:''}</div></div><b class="num">${U.money(e.amount)}</b><button class="iconbtn" data-act="delSpend" data-id="${e.id}" aria-label="Delete entry">${I('trash')}</button></div>`).join('')}</div>`:`<p class="small muted">No spending recorded this week. Record a receipt to compare it with the estimates.</p>`}</section>
  </div>
  <section class="card"><div class="cardhead"><h3>Price sources</h3></div>
    <div class="list">${SP.Pricing.providers.map(pv=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t">${h(pv.name)}</div><div class="s">${h(pv.desc)}</div></div><span class="badge ${pv.connected?'ok':''}">${pv.connected?(pv.live?'Live':'Active · estimates'):'Not connected'}</span></div>`).join('')}</div>
    <p class="note" style="margin-top:10px">${I('info')} Smart Pantry never shows estimates as live prices. Retailer connections plug into the same pricing module once a permitted data source is available.</p></section>`;
};
ACT.setBudget = el => { S.profile.budget=+el.dataset.v; SP.Store.save('profile'); SP.App.render(); };
ACT.setBudgetCustom = () => { const v=+document.getElementById('bcustom').value; if(v>=10&&v<=5000){ S.profile.budget=Math.round(v); SP.Store.save('profile'); SP.App.render(); } else UI.toast('Enter an amount from $10 to $5000'); };
ACT.setMode = el => { S.profile.budgetMode=el.dataset.v; SP.Store.save('profile'); SP.App.render(); };
ACT.delSpend = el => { const ix=S.spend.entries.findIndex(e=>e.id===el.dataset.id); if(ix<0) return; const [e]=S.spend.entries.splice(ix,1); SP.Store.save('spend'); SP.App.render(); UI.toast('Entry deleted',()=>{ S.spend.entries.splice(ix,0,e); SP.Store.save('spend'); SP.App.render(); }); };

/* ================= NUTRITION ================= */
V.nutrition = () => {
  const p=S.profile, tg=p.targets, on=p.targetsOn, t=SP.Nutri.dayTotals();
  const keys=[['calories','Calories','kcal'],['protein','Protein','g'],['carbs','Carbohydrates','g'],['fat','Fat','g'],['fibre','Fibre','g']];
  const days=[...Array(7)].map((_,i)=>U.addDays(U.weekStart(),i)); const tot=days.map(d=>SP.Nutri.dayTotals(d));
  const mx=Math.max(on.calories?tg.calories:0,...tot.map(x=>x.calories))*1.15||2000;
  const logs=S.nutrition.logs.filter(l=>l.date===U.today());
  const plan=SP.Plan.current();
  const wk=tot.reduce((a,x)=>{for(const k of ['calories','protein','carbs','fat','fibre'])a[k]+=x[k];return a},{calories:0,protein:0,carbs:0,fat:0,fibre:0}); const logged=tot.filter(x=>x.count).length||1;
  return `<div class="pagehead"><div><h1>Nutrition</h1><p>Calories and macros from what you cook and log. All targets are optional, and every figure is an estimate.</p></div><button class="btn pri" data-act="logMeal">${I('plus')} Log a meal</button></div>
  <div class="grid g2" style="margin-bottom:18px">
    <section class="card"><div class="cardhead"><h3>Today</h3><span class="small muted">${U.fmtDate(U.today())}</span></div>
      ${keys.map(([k,n,u])=>`<div style="margin-bottom:12px"><div class="row between small"><span>${n}</span><span class="num">${Math.round(t[k])}${on[k]?` / ${tg[k]}`:''} ${u}</span></div>${on[k]?V.meter(t[k],tg[k]):'<div class="meter"><i style="width:0"></i></div>'}</div>`).join('')}
    </section>
    <section class="card"><div class="cardhead"><h3>Logged today</h3><span class="small muted">${logs.length}</span></div>
      ${logs.length?`<div class="list">${logs.map(l=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto auto"><div><div class="t">${h(l.name)}</div><div class="s">${l.servings} serving${l.servings==1?'':'s'} · ${Math.round(l.protein)} g protein · ${Math.round(l.carbs)} g carbs · ${Math.round(l.fat)} g fat</div></div><span class="num">${Math.round(l.calories)} kcal</span><button class="iconbtn" data-act="delLog" data-id="${l.id}" aria-label="Delete ${h(l.name)}">${I('trash')}</button></div>`).join('')}</div>`:`<p class="small muted">Nothing logged yet. Meals you mark as cooked are logged automatically.</p>`}
    </section>
  </div>
  <div class="grid g2" style="margin-bottom:18px">
    <section class="card"><div class="cardhead"><h3>This week</h3><span class="small muted">calories per day</span></div>
      <div class="bars">${days.map((d,i)=>`<div class="b"><i style="height:${tot[i].calories/mx*100}%" title="${Math.round(tot[i].calories)} kcal"></i><span>${SP.DAYS[i].slice(0,3)}</span></div>`).join('')}${on.calories?`<div class="tgt" style="bottom:calc(${tg.calories/mx*100}% + 18px)"><em>${tg.calories}</em></div>`:''}</div>
      <p class="small muted" style="margin-top:12px">Daily average on logged days: <b class="num">${Math.round(wk.calories/logged)} kcal</b>, <b class="num">${Math.round(wk.protein/logged)} g</b> protein, <b class="num">${Math.round(wk.carbs/logged)} g</b> carbs, <b class="num">${Math.round(wk.fat/logged)} g</b> fat${wk.fibre?`, <b class="num">${Math.round(wk.fibre/logged)} g</b> fibre`:''}.</p></section>
    <section class="card"><div class="cardhead"><h3>Daily targets</h3><span class="small muted">optional</span></div>
      <form id="tgf" class="list">${keys.map(([k,n,u])=>`<div class="item" style="grid-template-columns:auto minmax(0,1fr) auto"><input type="checkbox" name="on_${k}" ${on[k]?'checked':''} aria-label="Track ${n}" style="width:20px;height:20px;accent-color:var(--ink)"><span>${n}</span><span class="row" style="flex-wrap:nowrap;gap:6px"><input class="in num" name="${k}" type="number" min="0" step="1" value="${tg[k]}" style="width:100px;min-height:38px" aria-label="${n} target"><span class="small muted" style="width:28px">${u}</span></span></div>`).join('')}</form>
      <button class="btn sm pri" style="margin-top:10px" data-act="saveTargets">Save targets</button></section>
  </div>
  ${plan?`<section class="card"><div class="cardhead"><h3>Current meal plan: per person per day</h3><span class="small muted">estimates</span></div><div class="scroll"><table class="tbl stack"><thead><tr><th>Day</th><th class="r">Calories</th><th class="r">Protein</th><th class="r">Carbs</th><th class="r">Fat</th></tr></thead><tbody>${plan.days.map((d,i)=>{const n=SP.Nutri.planDay(plan,i);return `<tr><td>${d.day}</td><td class="r num">${n.calories}</td><td class="r num">${n.protein} g</td><td class="r num">${n.carbs} g</td><td class="r num">${n.fat} g</td></tr>`}).join('')}</tbody></table></div></section>`:''}`;
};
ACT.saveTargets = () => { const f=document.getElementById('tgf'); for (const k of ['calories','protein','carbs','fat','fibre']){ S.profile.targets[k]=Math.max(0,+f[k].value||0); S.profile.targetsOn[k]=f['on_'+k].checked; } SP.Store.save('profile'); UI.toast('Targets saved'); SP.App.render(); };
ACT.delLog = el => { const ix=S.nutrition.logs.findIndex(l=>l.id===el.dataset.id); if(ix<0) return; const [l]=S.nutrition.logs.splice(ix,1); SP.Store.save('nutrition'); SP.App.render(); UI.toast('Removed',()=>{ S.nutrition.logs.splice(ix,0,l); SP.Store.save('nutrition'); SP.App.render(); }); };
ACT.logMeal = () => {
  const plan=SP.Plan.current(); const di=plan?U.diffDays(U.today(),plan.weekStart):-1;
  const todays = plan&&di>=0&&di<7 ? SP.MEALS.map(k=>[k,plan.days[di].entries[k]]).filter(x=>x[1]&&x[1].nutrition.calories) : [];
  const saved=S.recipes.filter(r=>r.saved||r.cookedCount);
  const m=UI.modal({title:'Log a meal', body:`<div class="stackv">
    ${todays.length?`<div><h3>From today's plan</h3><div class="list">${todays.map(([k,x])=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t">${h(x.name)}</div><div class="s">${SP.MEAL_NAMES[k]} · ${x.nutrition.calories} kcal per serving</div></div><button class="btn sm" data-pk="${k}">Log 1 serving</button></div>`).join('')}</div></div>`:''}
    ${saved.length?`<div><h3>From your recipes</h3><select class="in" id="lr"><option value="">Choose a recipe…</option>${saved.map(r=>`<option value="${r.id}">${h(r.name)} (${r.nutrition.calories} kcal)</option>`).join('')}</select></div>`:''}
    <div><h3>Describe it</h3><div class="row" style="flex-wrap:nowrap"><input class="in" id="ld" placeholder="e.g. two slices of toast with peanut butter"><button class="btn" id="lest">${I('spark')} Estimate</button></div><div id="lestout" style="margin-top:8px"></div></div>
    <div><h3>Or enter it yourself</h3><div class="formgrid"><label class="f full">Name<input class="in" id="ln"></label>${['calories','protein','carbs','fat','fibre'].map(k=>`<label class="f">${k==='calories'?'Calories (kcal)':k[0].toUpperCase()+k.slice(1)+' (g)'}<input class="in num" data-n="${k}" type="number" min="0" step="1"></label>`).join('')}<label class="f">Servings<input class="in num" id="ls" type="number" min="0.5" step="0.5" value="1"></label></div></div>
  </div>`, foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="lok">Log</button>`});
  const fill=(name,n)=>{ m.$('#ln').value=name; for (const k of ['calories','protein','carbs','fat','fibre']) m.$(`[data-n=${k}]`).value=Math.round(+n[k]||0); };
  const sel=m.$('#lr'); if(sel) sel.onchange=()=>{ const r=S.recipes.find(x=>x.id===sel.value); if(r) fill(r.name,r.nutrition); };
  m.el.addEventListener('click',e=>{ const b=e.target.closest('[data-pk]'); if(!b) return; const x=plan.days[di].entries[b.dataset.pk]; SP.Nutri.log({name:x.name,servings:1,source:'plan',...x.nutrition}); m.close(); UI.toast(`Logged ${x.name}`); SP.App.render(); });
  m.$('#lest').onclick=async()=>{
    const d=m.$('#ld').value.trim(); if(!d) return; const out=m.$('#lestout'); out.innerHTML=UI.thinking('Estimating…',false);
    try{ const s=await SP.AI.get(); if(!s) throw {code:'unavailable_here'};
      const r=await s.json(`Estimate the nutrition of this food as eaten (one serving as described), using Australian food composition data where possible: "${d}". Reply with only JSON: {"name": string (short), "calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number}`,{modelTier:'quick'});
      fill(String(r.name||d),r); out.innerHTML=`<p class="note">${I('info')} AI estimate. Adjust if you know better.</p>`; }
    catch(err){ out.innerHTML=UI.err(err); }
  };
  m.$('#lok').onclick=()=>{ const name=m.$('#ln').value.trim(); if(!name){ UI.toast('Add a name or pick a meal'); return; } const s=+m.$('#ls').value||1; const n={}; for (const k of ['calories','protein','carbs','fat','fibre']) n[k]=(+m.$(`[data-n=${k}]`).value||0)*s; SP.Nutri.log({name,servings:s,source:'manual',...n}); m.close(); UI.toast(`Logged ${name}`); SP.App.render(); };
};
})();
