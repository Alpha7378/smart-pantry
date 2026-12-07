/* Smart Pantry — views: dashboard, kitchen, scanners, recipes */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U, h=U.esc, I=SP.icon, UI=SP.UI, ui=SP.ui;
const V = SP.V = SP.V || {}; const ACT = SP.ACT = SP.ACT || {};

const greet = () => { const hr=new Date().getHours(); return hr<12?'Good morning':hr<17?'Good afternoon':'Good evening'; };
const meter = (v,max) => `<div class="meter${max&&v>max?' over':''}"><i style="width:${max?Math.min(100,Math.max(0,v/max*100)):0}%"></i></div>`;
V.meter=meter;

/* ================= DASHBOARD ================= */
V.dashboard = () => {
  const p=S.profile, inv=SP.Inv.live(), b=SP.Expiry.buckets(), plan=SP.Plan.current();
  const soon=[...b.expired,...b.d1,...b.d3,...b.d7];
  const spent=SP.Budget.weekSpend(), openShop=SP.Shop.total(true), remaining=p.budget-spent-openShop;
  const todayIx=U.dayIndex(); const inWeek = plan && U.diffDays(U.today(),plan.weekStart)>=0 && U.diffDays(U.today(),plan.weekStart)<7;
  const todays = plan && inWeek ? SP.MEALS.map(k=>[k,plan.days[U.diffDays(U.today(),plan.weekStart)].entries[k]]).filter(x=>x[1]) : [];
  const dinner = todays.find(x=>x[0]==='dinner')?.[1] || todays[0]?.[1];
  const t=SP.Nutri.dayTotals(), tg=p.targets, on=p.targetsOn;
  const prog=plan?SP.Plan.progress(plan):{done:0,total:0};
  const counts=SP.LOCATIONS.map(l=>[l,inv.filter(i=>i.location===l.id).length]);
  const sug=ui.suggest;
  return `
  ${!inv.length?`<div class="banner"><span>Your kitchen is empty. Add what you have to unlock recipes and plans that use it.</span><span class="row"><button class="btn sm pri" data-act="addItem">${I('plus')} Add items</button><button class="btn sm" data-act="loadSample">Load sample kitchen</button></span></div>`:''}
  <section class="hero">
    <div class="lead">
      <h1>${greet()}${p.name?`, ${h(p.name)}`:''}.</h1>
      <p>${inv.length} item${inv.length==1?'':'s'} in your kitchen${soon.length?` · ${soon.length} to use soon`:''} · <span class="num">${U.money(Math.max(0,remaining),0)}</span> left in this week's food budget.</p>
      <div class="row" style="margin-top:auto;padding-top:8px">
        <button class="btn big" data-act="newPlan">${I('spark')} Generate My Meal Plan</button>
        <button class="btn big out" data-act="whatCanICook">${I('book')} What Can I Cook?</button>
      </div>
    </div>
    <div class="plate">${SP.plateArt(dinner?dinner.name:'Chicken broccoli rice bowl', dinner?dinner.ingredients:['chicken','broccoli','rice','capsicum'])}</div>
  </section>

  <div class="grid g3">
    <section class="card">
      <div class="cardhead"><h3>Today's meals</h3><a class="small" href="#planner">Planner</a></div>
      ${todays.length ? `<div class="list">${todays.map(([k,m])=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="s">${SP.MEAL_NAMES[k]}</div><div class="t">${h(m.name)}</div></div>${m.cooked?'<span class="badge ok">Cooked</span>':`<button class="btn sm" data-act="openSlot" data-di="${U.diffDays(U.today(),plan.weekStart)}" data-k="${k}">Open</button>`}</div>`).join('')}</div>`
        : `<p class="muted small">${plan?'Nothing planned for today.':'No meal plan for this week yet.'}</p><button class="btn sm" style="margin-top:12px" data-act="newPlan">Plan my week</button>`}
    </section>

    <section class="card">
      <div class="cardhead"><h3>Use soon</h3><a class="small" href="#kitchen" data-act="kitchenTab" data-tab="expiry">See all</a></div>
      ${soon.length?`<div class="list">${soon.slice(0,5).map(i=>{const st=SP.Expiry.status(i);return `<div class="item" style="grid-template-columns:minmax(0,1fr) auto;cursor:pointer" data-act="itemActions" data-id="${i.id}"><div><div class="t">${h(i.name)}</div><div class="s">${h(U.qty(i.quantity,i.unit))} · ${h(i.location)}</div></div><span class="badge ${st.cls}">${h(st.label)}</span></div>`}).join('')}</div>
        <button class="btn sm" style="margin-top:12px" data-act="cookExpiring">${I('spark')} Recipes for these</button>`
        :`<p class="muted small">Nothing expiring in the next 7 days.</p>`}
    </section>

    <section class="card stat">
      <div class="cardhead"><h3>Weekly budget</h3><a class="small" href="#budget">Budget</a></div>
      <div class="l">Remaining this week</div><div class="v num">${U.money(remaining,0)}</div>
      <div style="margin:14px 0 8px">${meter(spent+openShop,p.budget)}</div>
      <p class="small muted">${U.money(spent,0)} spent · ${U.money(openShop,0)} on your list (est.) · ${U.money(p.budget,0)} budget</p>
    </section>

    <section class="card">
      <div class="cardhead"><h3>Today's nutrition</h3><a class="small" href="#nutrition">Details</a></div>
      ${(on.calories||on.protein)?['calories','protein'].filter(k=>on[k]).map(k=>`<div style="margin-bottom:12px"><div class="row between small"><span>${k==='calories'?'Calories':'Protein'}</span><span class="num">${Math.round(t[k])} / ${tg[k]}${k==='calories'?' kcal':' g'}</span></div>${meter(t[k],tg[k])}</div>`).join(''):'<p class="muted small">No targets set. Targets are optional.</p>'}
      <button class="btn sm" data-act="logMeal">${I('plus')} Log a meal</button>
    </section>

    <section class="card">
      <div class="cardhead"><h3>My kitchen</h3><a class="small" href="#kitchen">Open</a></div>
      <div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${counts.map(([l,n])=>`<a href="#kitchen" data-act="kitchenTab" data-tab="${l.id}" class="card flat" style="padding:12px;text-decoration:none"><div class="small muted">${l.name}</div><div style="font-family:var(--serif);font-size:28px">${n}</div></a>`).join('')}</div>
      <p class="small muted" style="margin-top:10px">About ${U.money(SP.Inv.totalValue(),0)} of food on hand (est.)</p>
    </section>

    <section class="card">
      <div class="cardhead"><h3>Shopping</h3><a class="small" href="#shopping">List</a></div>
      ${S.shopping.items.filter(i=>!i.checked).length?`<p><b>${S.shopping.items.filter(i=>!i.checked).length}</b> item${S.shopping.items.filter(i=>!i.checked).length==1?'':'s'} to buy · about <b class="num">${U.money(openShop)}</b></p><p class="small muted" style="margin-top:6px">${h(S.shopping.items.filter(i=>!i.checked).slice(0,5).map(i=>i.name).join(', '))}${S.shopping.items.filter(i=>!i.checked).length>5?'…':''}</p>`:'<p class="muted small">Your list is empty.</p>'}
      ${plan?`<button class="btn sm" style="margin-top:12px" data-act="shopFromPlan">${I('cart')} Build from meal plan</button>`:''}
    </section>

    <section class="card">
      <div class="cardhead"><h3>Meal plan progress</h3><span class="small muted">${plan?h(plan.name):''}</span></div>
      ${plan?`<div class="stat"><div class="v num">${prog.done}<span style="font-size:20px;color:var(--mute)"> / ${prog.total}</span></div><div class="l">meals cooked</div></div><div style="margin-top:12px">${meter(prog.done,prog.total||1)}</div>`:'<p class="muted small">Generate a plan to track your week.</p>'}
    </section>
  </div>

  <section style="margin-top:28px">
    <div class="pagehead" style="margin-bottom:16px"><div><h2>Recommended for you</h2><p>Recipes built from what you have, starting with food that needs using.</p></div>
      <button class="btn" data-act="suggest" ${ui.suggestBusy?'disabled':''}>${I('refresh')} ${sug?'New ideas':'Suggest recipes'}</button></div>
    <div id="sugbox">${ui.suggestBusy?UI.thinking('Reading your kitchen and writing recipes…'):ui.suggestErr?UI.err(ui.suggestErr):sug&&sug.length?`<div class="grid g3">${sug.map(UI.recipeCard).join('')}</div>`:
      (S.recipes.filter(r=>r.saved).length?`<div class="grid g3">${S.recipes.filter(r=>r.saved).slice(0,3).map(UI.recipeCard).join('')}</div>`:`<div class="card flat empty"><h3>Ideas on demand</h3><p>Tap “Suggest recipes” and Smart Pantry will write three recipes around your kitchen.</p></div>`)}</div>
  </section>`;
};
let sugCtl=null;
ACT.suggest = async () => {
  if (!SP.Inv.live().length){ UI.toast('Add some food to your kitchen first'); return; }
  sugCtl=new AbortController(); ui.suggestBusy=true; ui.suggestErr=null; SP.App.render();
  const b=SP.Expiry.buckets(); const exp=[...b.d1,...b.d3,...b.d7].map(i=>i.name).slice(0,6);
  try{ const {recipes}=await SP.AI.recipes({options:['have','plus3'], count:3, focus: exp.length?`Use up food expiring soon: ${exp.join(', ')}.`:'', signal:sugCtl.signal}); ui.suggest=recipes; }
  catch(e){ if(e.code!=='cancelled') ui.suggestErr=e; }
  ui.suggestBusy=false; SP.App.render();
};
ACT.stop = () => { sugCtl&&sugCtl.abort(); };
ACT.whatCanICook = () => { ui.recTab='gen'; ui.recOpts=['have']; ui.recFocus=''; location.hash='#recipes'; setTimeout(()=>ACT.generate(),50); };
ACT.cookExpiring = () => { const b=SP.Expiry.buckets(); const names=[...b.d1,...b.d3,...b.d7].map(i=>`${U.qty(i.quantity,i.unit)} ${i.name}`); ui.recTab='gen'; ui.recOpts=['have','plus3']; ui.recFocus=names.length?`Use up: ${names.slice(0,6).join(', ')}`:''; location.hash='#recipes'; setTimeout(()=>ACT.generate(),50); };
ACT.loadSample = () => {
  for (const [name,category,quantity,unit,location,days,dateType,value] of SP.SAMPLE_KITCHEN)
    SP.Inv.add({name,category,quantity,unit,location,expiry:U.addDays(U.today(),days),dateType,value,purchased:U.addDays(U.today(),-2),demo:true,notes:'Sample item'});
  UI.toast('Sample kitchen loaded. Items are marked “Sample”'); SP.App.render();
};

/* ================= KITCHEN ================= */
V.kitchen = () => {
  const inv=SP.Inv.live(); const tab=ui.kitchenTab;
  const demo=inv.some(i=>i.demo);
  return `<div class="pagehead"><div><h1>My Kitchen</h1><p>Everything in your fridge, freezer and pantry. Smart Pantry plans around it.</p></div>
    <div class="row"><button class="btn" data-act="scanPhoto">${I('camera')} Photo scan</button><button class="btn" data-act="scanBarcode">${I('barcode')} Barcode</button><button class="btn pri" data-act="addItem">${I('plus')} Add item</button></div></div>
  <div class="row between" style="margin-bottom:16px">
    <div class="seg" role="tablist">${[['all','All',inv.length],...SP.LOCATIONS.map(l=>[l.id,l.name,inv.filter(i=>i.location===l.id).length]),['expiry','Use soon & waste',null]].map(([id,n,c])=>`<button data-act="kitchenTab" data-tab="${id}" aria-pressed="${tab===id}">${n}${c!=null?` <span class="muted">${c}</span>`:''}</button>`).join('')}</div>
    ${demo?`<button class="btn sm ghost" data-act="removeSample">Remove sample items</button>`:''}
  </div>
  ${tab==='expiry'?V.expiry():`
  <div class="row" style="margin-bottom:10px">
    <label class="sr" for="kq">Search</label><div style="position:relative;flex:1 1 240px"><span style="position:absolute;left:12px;top:12px;color:var(--mute)">${I('search','width=18 height=18')}</span><input id="kq" class="in" data-bind="q" placeholder="Search your kitchen" value="${h(ui.q)}" style="padding-left:38px"></div>
    <select class="in" data-bind="sort" style="width:auto" aria-label="Sort">${[['expiry','Soonest expiry'],['name','Name A–Z'],['recent','Recently added'],['value','Value'],['qty','Stock level']].map(([v,n])=>`<option value="${v}" ${ui.sort===v?'selected':''}>${n}</option>`).join('')}</select>
    <select class="in" data-bind="status" style="width:auto" aria-label="Filter by status">${[['all','All dates'],['soon','Expiring soon'],['expired','Expired'],['fresh','Fresh'],['none','No date']].map(([v,n])=>`<option value="${v}" ${ui.status===v?'selected':''}>${n}</option>`).join('')}</select>
    <select class="in" data-bind="cat" style="width:auto" aria-label="Filter by category"><option value="">All categories</option>${SP.CATEGORIES.map(c=>`<option ${ui.cat===c?'selected':''}>${c}</option>`).join('')}</select>
  </div>
  <section class="card" style="padding:6px 18px" id="klist">${V.kitchenList()}</section>`}`;
};
V.kitchenList = () => {
  let items=SP.Inv.live(); const tab=ui.kitchenTab;
  if (!items.length) return `<div class="empty"><h3>Your kitchen is empty</h3><p>Add items by hand, snap a photo of your fridge, or scan a barcode.</p><div class="row" style="justify-content:center;margin-top:16px"><button class="btn pri" data-act="addItem">${I('plus')} Add item</button><button class="btn" data-act="loadSample">Load sample kitchen</button></div></div>`;
  if (tab!=='all') items=items.filter(i=>i.location===tab);
  const q=ui.q.trim().toLowerCase(); if (q) items=items.filter(i=>(i.name+' '+i.category+' '+(i.notes||'')).toLowerCase().includes(q));
  if (ui.cat) items=items.filter(i=>i.category===ui.cat);
  if (ui.status!=='all') items=items.filter(i=>SP.Expiry.status(i).key===ui.status);
  const sorters={expiry:(a,b)=>(a.expiry||'9999')<(b.expiry||'9999')?-1:(a.expiry||'9999')>(b.expiry||'9999')?1:a.name.localeCompare(b.name), name:(a,b)=>a.name.localeCompare(b.name), recent:(a,b)=>(b.created_at||'')<(a.created_at||'')?-1:1, value:(a,b)=>(b.value||0)-(a.value||0), qty:(a,b)=>(a.quantity||0)-(b.quantity||0)};
  items.sort(sorters[ui.sort]||sorters.expiry);
  if (!items.length) return `<div class="empty"><p>No items match.</p></div>`;
  const total=items.reduce((s,i)=>s+(+i.value||0),0);
  return `<div class="list">${items.map(i=>{const st=SP.Expiry.status(i);return `<div class="item kitem">
      <div class="ico" aria-hidden="true">${h(i.name.charAt(0).toUpperCase())}</div>
      <button style="all:unset;cursor:pointer;display:block" data-act="itemActions" data-id="${i.id}"><div class="t">${h(i.name)} ${i.demo?'<span class="demo">Sample</span>':''}</div><div class="s"><span class="num">${h(U.qty(i.quantity,i.unit))}</span> · ${h(SP.LOCATIONS.find(l=>l.id===i.location)?.name||'')} · ${h(i.category)}${i.value?` · <span class="num">${U.money(i.value)}</span>`:''}</div></button>
      <div class="acts"><span class="badge ${st.cls}" title="${h(i.dateType||'use-by')}">${h(st.label)}</span><button class="iconbtn wide-only" data-act="useItem" data-id="${i.id}" aria-label="Mark ${h(i.name)} used" title="Mark used">${I('check')}</button><button class="iconbtn wide-only" data-act="editItem" data-id="${i.id}" aria-label="Edit ${h(i.name)}" title="Edit">${I('edit')}</button><button class="iconbtn" data-act="itemActions" data-id="${i.id}" aria-label="More actions for ${h(i.name)}" title="More">${I('more')}</button></div>
    </div>`}).join('')}</div>
    <p class="small muted" style="padding:12px 0">${items.length} item${items.length==1?'':'s'} · about ${U.money(total)} (est.)</p>`;
};
V.expiry = () => {
  const b=SP.Expiry.buckets(); const ws=SP.Budget.wasteStats(28);
  const col=(title,list,empty)=>`<section class="card"><div class="cardhead"><h3>${title}</h3><span class="small muted">${list.length}</span></div>${list.length?`<div class="list">${list.map(i=>{const st=SP.Expiry.status(i);return `<div class="item" style="grid-template-columns:minmax(0,1fr)"><div><div class="row between"><span class="t">${h(i.name)}</span><span class="badge ${st.cls}">${h(st.label)}</span></div><div class="s">${h(U.qty(i.quantity,i.unit))} · ${h(i.location)} · ${h(i.dateType||'use-by')} ${U.fmtShort(i.expiry)}</div>
    <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-act="useItem" data-id="${i.id}">Used</button><button class="btn sm" data-act="discardItem" data-id="${i.id}">Discarded</button><button class="btn sm ghost" data-act="keepItem" data-id="${i.id}">Still available</button></div></div></div>`}).join('')}</div>`:`<p class="small muted">${empty}</p>`}</section>`;
  const weeks=SP.Budget.weeks(6); const wd=weeks.map(w=>{const we=U.addDays(w,6);let u=0,d=0;for(const e of S.history.entries){if(e.date<w||e.date>we)continue;if(e.action==='used'||e.action==='cooked')u+=e.value||0;if(e.action==='discarded')d+=e.value||0;}return [w,u,d];});
  const mx=Math.max(10,...wd.map(x=>Math.max(x[1],x[2])));
  return `${b.expired.length?`<div class="warnbox" style="margin-bottom:16px"><b>${b.expired.length} item${b.expired.length==1?' is':'s are'} past date.</b> Past use-by: throw it out. Past best-before: check quality first. Smart Pantry never decides food is safe from a date alone.</div>`:''}
  <div class="row between" style="margin-bottom:14px"><p class="muted">Use these first. Recipes can be built around them.</p><button class="btn pri" data-act="cookExpiring">${I('spark')} Recipes to use them up</button></div>
  <div class="rail" style="margin-bottom:18px">${col('Within 24 hours',b.d1,'Nothing due in the next day.')}${col('Within 3 days',b.d3,'Nothing due in 2–3 days.')}${col('Within 7 days',b.d7,'Nothing due this week.')}</div>
  ${b.expired.length?`<div style="margin-bottom:18px">${col('Past date',b.expired,'')}</div>`:''}
  <section class="card"><div class="cardhead"><h3>Food waste</h3><span class="small muted">Last 4 weeks</span></div>
    <div class="grid g4" style="margin-bottom:18px">
      <div class="stat"><div class="l">Used in time</div><div class="v num">${U.money(ws.usedVal,0)}</div><div class="small muted">${ws.used} times</div></div>
      <div class="stat"><div class="l">Thrown out</div><div class="v num">${U.money(ws.discVal,0)}</div><div class="small muted">${ws.disc} items</div></div>
      <div class="stat"><div class="l">Saved from the bin</div><div class="v num">${ws.rate==null?'—':ws.rate+'%'}</div><div class="small muted">of food logged as used or discarded</div></div>
    </div>
    <div class="bars" style="height:150px">${wd.map(([w,u,d])=>`<div class="b"><div class="pair"><i style="height:${u/mx*100}%" title="Used ${U.money(u)}"></i><i class="alt" style="height:${d/mx*100}%;background:var(--bad);opacity:.7" title="Discarded ${U.money(d)}"></i></div><span>${U.fmtShort(w)}</span></div>`).join('')}</div>
    <p class="small muted" style="margin-top:10px"><span class="dot" style="color:var(--ink)"></span> Value used &nbsp; <span class="dot" style="color:var(--bad)"></span> Value discarded · by week, estimated from item values</p>
  </section>`;
};
ACT.kitchenTab = el => { ui.kitchenTab=el.dataset.tab; if(location.hash!=='#kitchen') location.hash='#kitchen'; else SP.App.render(); };
ACT.addItem = () => UI.itemForm(null);
ACT.editItem = el => { const it=S.inventory.items.find(i=>i.id===el.dataset.id); it&&UI.itemForm(it); };
ACT.itemActions = el => { const it=S.inventory.items.find(i=>i.id===el.dataset.id); it&&UI.itemActions(it); };
ACT.useItem = el => { const it=S.inventory.items.find(i=>i.id===el.dataset.id); it&&UI.consumeModal(it,'used'); };
ACT.discardItem = el => { const it=S.inventory.items.find(i=>i.id===el.dataset.id); it&&UI.consumeModal(it,'discarded'); };
ACT.keepItem = el => { const it=S.inventory.items.find(i=>i.id===el.dataset.id); if(!it) return; SP.Inv.update(it.id,{reviewedAt:U.today()}); SP.Inv.log('kept',it,0,0); UI.toast('Kept. Check it again before eating'); SP.App.render(); };
ACT.removeSample = async () => { if(!(await UI.confirm('Remove sample items?','This removes every item marked “Sample” from your kitchen. Your own items stay.','Remove'))) return; S.inventory.items=S.inventory.items.filter(i=>!i.demo); S.history.entries=S.history.entries.filter(e=>!e.demo); SP.Store.save('inventory'); SP.Store.save('history'); SP.App.render(); UI.toast('Sample items removed'); };

/* ---------- photo scan ---------- */
ACT.scanPhoto = async () => {
  const lim=await SP.AI.limits();
  const m=UI.modal({title:'Photo scan', wide:true, body:`
    <p class="muted" style="margin-bottom:14px">Photograph your fridge, pantry shelves, a single ingredient or your grocery haul. AI suggests items and you confirm each one before anything is saved.</p>
    ${!lim?.images?`<div class="warnbox" style="margin-bottom:14px">Photo recognition isn't available right now. Check that you're signed in and the AI function is deployed.</div>`:''}
    <div class="formgrid"><label class="f">What's in the photo?<select class="in" id="pk"><option>fridge contents</option><option>pantry shelves</option><option>an individual ingredient</option><option>grocery purchases</option></select></label>
    <label class="f">Photos (up to ${lim?.images?.maxCount||4})<input class="in" id="pf" type="file" accept="${h((lim?.images?.mediaTypes||['image/jpeg','image/png','image/webp']).join(','))}" multiple capture="environment"></label></div>
    <div id="scanout" style="margin-top:16px"></div>`,
    foot:`<button class="btn" data-close>Cancel</button><button class="btn pri" id="pgo" ${lim?.images?'':'disabled'}>${I('spark')} Identify food</button>`});
  let ctl;
  m.$('#pgo').onclick=async()=>{
    const files=[...m.$('#pf').files].slice(0,lim?.images?.maxCount||4); if(!files.length){ UI.toast('Choose a photo first'); return; }
    const out=m.$('#scanout'); ctl=new AbortController(); out.innerHTML=UI.thinking('Looking at your photo…'); out.querySelector('[data-stop]').onclick=()=>ctl.abort();
    m.$('#pgo').disabled=true;
    try{ const items=await SP.AI.scanPhotos(files, m.$('#pk').value, ctl.signal); reviewDetections(m, items); }
    catch(e){ out.innerHTML=UI.err(e); m.$('#pgo').disabled=false; }
  };
};
function reviewDetections(m, items){
  const out=m.$('#scanout');
  if (!items.length){ out.innerHTML=`<div class="card flat"><p>No food was confidently recognised. Try a closer, brighter photo.</p></div>`; m.$('#pgo').disabled=false; return; }
  out.innerHTML=`<div class="row between" style="margin-bottom:8px"><h3 style="margin:0">Review ${items.length} detection${items.length==1?'':'s'}</h3><span class="small muted">Uncertain items start unticked</span></div>
  <div class="list">${items.map((d,ix)=>`<div class="item" data-d="${ix}" style="grid-template-columns:auto minmax(0,1fr) auto;align-items:start">
    <input type="checkbox" ${d.confidence>=.75?'checked':''} aria-label="Keep ${h(d.name)}" style="width:22px;height:22px;margin-top:12px;accent-color:var(--ink)">
    <div class="formgrid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr));gap:8px">
      <input class="in" data-f="name" value="${h(d.name)}" aria-label="Name" style="grid-column:span 2">
      <input class="in num" data-f="quantity" type="number" step="any" min="0" value="${d.quantity}" aria-label="Quantity">
      <select class="in" data-f="unit" aria-label="Unit">${SP.UNITS.map(u=>`<option ${u===d.unit?'selected':''}>${u}</option>`).join('')}</select>
      <select class="in" data-f="location" aria-label="Storage">${SP.LOCATIONS.map(l=>`<option value="${l.id}" ${l.id===d.location?'selected':''}>${l.name}</option>`).join('')}</select>
      <select class="in" data-f="category" aria-label="Category">${SP.CATEGORIES.map(c=>`<option ${c===d.category?'selected':''}>${c}</option>`).join('')}</select>
      <div class="full row" style="gap:6px">${d.confidence<.75?'<span class="badge warn">Uncertain, please check</span>':`<span class="badge">${Math.round(d.confidence*100)}% confident</span>`}${d.quantityEstimated?'<span class="badge">Quantity estimated</span>':''}${d.note?`<span class="small muted">${h(d.note)}</span>`:''}</div>
    </div>
    <button class="iconbtn" data-reject aria-label="Reject ${h(d.name)}">${I('x')}</button></div>`).join('')}</div>
  <p class="note" style="margin-top:10px">${I('info')} Expiry dates aren't guessed from photos. Add them from the packaging afterwards.</p>`;
  out.addEventListener('click',e=>{ const r=e.target.closest('[data-reject]'); if(r) r.closest('[data-d]').remove(); });
  m.setFoot(`<button class="btn" data-close>Cancel</button><button class="btn pri" id="psave">${I('check')} Add ticked items</button>`);
  m.$('#psave').onclick=()=>{
    let n=0;
    for (const row of m.$$('[data-d]')){
      if (!row.querySelector('input[type=checkbox]').checked) continue;
      const g=f=>row.querySelector(`[data-f=${f}]`).value; const d=items[+row.dataset.d];
      const name=g('name').trim(); if(!name) continue;
      const val=SP.Pricing.estimate(name,+g('quantity')||1,g('unit'),g('category'));
      SP.Inv.add({name,quantity:+g('quantity')||1,unit:g('unit'),location:g('location'),category:g('category'),value:val.aud,notes:d.quantityEstimated?'Quantity estimated from photo':'From photo scan'}); n++;
    }
    m.close(); UI.toast(n?`Added ${n} item${n==1?'':'s'} to your kitchen`:'Nothing added'); SP.App.render();
  };
}

/* ---------- barcode ---------- */
let zxingLoad=null;
async function decodeBarcode(file){
  if ('BarcodeDetector' in window){
    try{ const det=new window.BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']}); const bmp=await createImageBitmap(file); const r=await det.detect(bmp); if(r&&r[0]) return r[0].rawValue; }catch(e){}
  }
  zxingLoad ||= new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='vendor/zxing-library-0.21.3.min.js'; s.onload=res; s.onerror=rej; document.head.appendChild(s); });
  try{ await zxingLoad; const url=URL.createObjectURL(file); const reader=new window.ZXing.BrowserMultiFormatReader(); const r=await reader.decodeFromImageUrl(url); URL.revokeObjectURL(url); return r&&r.getText(); }catch(e){ return null; }
}
/* Open Food Facts lookup, straight from the browser so their per-user rate limits apply per person. */
async function lookupOFF(code){
  try{
    const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),8000);
    const r=await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_en,generic_name,brands,quantity,product_quantity,product_quantity_unit,categories_tags&app_name=SmartPantry&app_version=1.0`,{signal:ctl.signal});
    clearTimeout(t); if(!r.ok) return {found:false,error:r.status!==404};
    const j=await r.json(); const p=j&&j.product; if(!j || j.status!==1 || !p) return {found:false};
    const name=[String(p.brands||'').split(',')[0].trim(), p.product_name_en||p.product_name||p.generic_name||''].filter(Boolean).join(' ').trim();
    let quantity=+p.product_quantity||0, unit=String(p.product_quantity_unit||'').toLowerCase();
    if (!quantity){ const m=String(p.quantity||'').match(/([\d.,]+)\s*(kg|g|ml|cl|l)\b/i); if(m){ quantity=parseFloat(m[1].replace(',','.')); unit=m[2].toLowerCase(); } }
    if (unit==='cl'){ quantity*=10; unit='ml'; } if (unit==='l') unit='L';
    if (!['g','kg','ml','L'].includes(unit)){ unit='pcs'; quantity=1; }
    const tags=(p.categories_tags||[]).join(' ');
    const category = /frozen/.test(tags)?'Frozen' : /(meats|seafood|fishes|poultr)/.test(tags)?'Meat and seafood' : /(dairies|cheeses|yogurts|milks|eggs)/.test(tags)?'Dairy'
      : /(breads|bakery)/.test(tags)?'Bakery' : /(fresh-fruits|fresh-vegetables|fruits-based|vegetables-based)/.test(tags)?'Fruit and vegetables' : /beverages/.test(tags)?'Other' : name?SP.guessCategory(name):'';
    return name ? {found:true, name, quantity:quantity||1, unit, category: category==='Other'&&!/beverages/.test(tags)?'Pantry':category} : {found:false};
  }catch(e){ return {found:false,error:true}; }
}
ACT.scanBarcode = async () => {
  const lim=await SP.AI.limits();
  const m=UI.modal({title:'Scan a barcode', body:`
    <p class="muted" style="margin-bottom:14px">Take a photo of the barcode with the front label visible, or type the number. Products you've scanned before fill in instantly.</p>
    <div class="formgrid"><label class="f full">Barcode photo<input class="in" id="bf" type="file" accept="image/*" capture="environment"></label>
    <label class="f full">Or enter the barcode number<span class="row" style="flex-wrap:nowrap"><input class="in num" id="bc" inputmode="numeric" placeholder="e.g. 9300633123456"><button class="btn" id="blook">Look up</button></span></label></div>
    <div id="bout" style="margin-top:14px"></div>
    <p class="note" style="margin-top:14px">${I('info')} Barcodes are looked up in <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, a free community database. If a product isn't listed, AI reads the label in your photo instead. You confirm everything before it's saved.</p>`});
  const out=m.$('#bout');
  const prefillFor = (code, guess, note) => {
    m.close();
    const known=code && S.profile.products[code];
    const pre = known ? {...known} : guess || {};
    if (!pre.category && pre.name) pre.category=SP.guessCategory(pre.name);
    if (pre.category && !pre.location) pre.location=SP.defaultLocation(pre.category, pre.name);
    if (pre.name && !pre.value){ pre.value=SP.Pricing.estimate(pre.name,pre.quantity||1,pre.unit||'pcs',pre.category).aud.toFixed(2); }
    UI.itemForm(null,{title: known?'Known product':'Confirm product', prefill:Object.assign({notes:note||''},pre), onSave:(d)=>{ SP.Inv.add(d); if(code){ S.profile.products[code]={name:d.name,category:d.category,unit:d.unit,quantity:d.quantity,location:d.location}; SP.Store.save('profile'); } }});
  };
  m.$('#blook').onclick=async()=>{ const code=m.$('#bc').value.replace(/\D/g,''); if(!code){ UI.toast('Enter the digits under the barcode'); return; }
    if (S.profile.products[code]){ prefillFor(code,null,`Barcode ${code}`); return; }
    out.innerHTML=UI.thinking('Looking up the barcode…',false);
    const off=await lookupOFF(code);
    if (off && off.found){ prefillFor(code,off,`Barcode ${code}. Details from Open Food Facts`); return; }
    prefillFor(code,{}, `Barcode ${code}. ${off&&off.error?'Open Food Facts couldn\'t be reached':'Not in Open Food Facts'}, details entered by you`); };
  m.$('#bf').onchange=async()=>{
    const file=m.$('#bf').files[0]; if(!file) return;
    out.innerHTML=UI.thinking('Reading the barcode…',false);
    const code=await decodeBarcode(file);
    if (code && S.profile.products[code]){ prefillFor(code,null,`Barcode ${code}`); return; }
    if (code){ out.innerHTML=UI.thinking(`Barcode ${code} read. Looking it up…`,false); const off=await lookupOFF(code); if (off && off.found){ prefillFor(code,off,`Barcode ${code}. Details from Open Food Facts`); return; } }
    if (!lim?.images){ out.innerHTML=code?`<p>Barcode <b class="num">${h(code)}</b> read. It's new, so add the details.</p>`:`<div class="warnbox">Couldn't read a barcode in that photo. Type the number instead.</div>`; if(code){ m.$('#bc').value=code; } return; }
    out.innerHTML=UI.thinking(code?`Barcode ${code} read. Reading the label…`:'Reading the label…');
    const ctl=new AbortController(); out.querySelector('[data-stop]').onclick=()=>ctl.abort();
    try{
      const r=await SP.AI.identifyProduct(file, code, ctl.signal);
      const digits=code||String(r?.barcodeDigits||'').replace(/\D/g,'')||null;
      const name=[r?.brand,r?.name].filter(Boolean).join(' ').trim();
      prefillFor(digits,{name:name||'',quantity:+r?.quantity||1,unit:SP.UNITS.includes(r?.unit)?r.unit:'pcs',category:SP.CATEGORIES.includes(r?.category)?r.category:''}, `${digits?`Barcode ${digits}. `:''}Identified from photo by AI (${Math.round((+r?.confidence||0)*100)}% confident), not from a product database`);
    }catch(e){ out.innerHTML=UI.err(e); if(code) m.$('#bc').value=code; }
  };
};

/* ================= RECIPES ================= */
V.recipes = () => {
  const saved=S.recipes.filter(r=>r.saved), cooked=S.recipes.filter(r=>r.cookedCount).sort((a,b)=>(b.lastCooked||'')<(a.lastCooked||'')?-1:1);
  const ex=['have','only','plus3','plus5'];
  return `<div class="pagehead"><div><h1>Discover Recipes</h1><p>Recipes written around your kitchen, food that needs using first, within your diet and allergies.</p></div>
    <div class="seg"><button data-act="recTab" data-tab="gen" aria-pressed="${ui.recTab==='gen'}">Generate</button><button data-act="recTab" data-tab="saved" aria-pressed="${ui.recTab==='saved'}">Saved <span class="muted">${saved.length}</span></button><button data-act="recTab" data-tab="cooked" aria-pressed="${ui.recTab==='cooked'}">Cooked <span class="muted">${cooked.length}</span></button></div></div>
  ${ui.recTab==='gen'?`
  <section class="card" style="margin-bottom:22px">
    <h3>Ingredients</h3>
    <div class="chips" style="margin-bottom:16px">${SP.RECIPE_OPTIONS.filter(o=>ex.includes(o[0])).map(([id,n])=>`<button class="chip" data-act="recOpt" data-id="${id}" aria-pressed="${ui.recOpts.includes(id)}">${n}</button>`).join('')}</div>
    <h3>Style</h3>
    <div class="chips" style="margin-bottom:16px">${SP.RECIPE_OPTIONS.filter(o=>!ex.includes(o[0])).map(([id,n])=>`<button class="chip" data-act="recOpt" data-id="${id}" aria-pressed="${ui.recOpts.includes(id)}">${n}</button>`).join('')}</div>
    <div class="row between" style="align-items:end">
      <div class="stackv" style="gap:8px;flex:1 1 320px"><span class="small muted">Meal</span><div class="seg">${[['','Any'],['breakfast','Breakfast'],['lunch','Lunch'],['dinner','Dinner'],['snack','Snacks'],['dessert','Desserts']].map(([v,n])=>`<button data-act="recMeal" data-v="${v}" aria-pressed="${ui.recMeal===v}">${n}</button>`).join('')}</div></div>
      <label class="f" style="flex:1 1 260px">Anything specific? <input class="in" data-bind="recFocus" value="${h(ui.recFocus)}" placeholder="e.g. use up the broccoli, one-pan"></label>
      <button class="btn pri big" data-act="generate" ${ui.genBusy?'disabled':''}>${I('spark')} ${ui.generated.length?'Regenerate':'Generate recipes'}</button>
    </div>
  </section>
  <div id="genbox">${ui.genBusy?UI.thinking(ui.genMsg||'Writing recipes from your kitchen…'):ui.genErr?UI.err(ui.genErr):''}
    ${ui.removed.length?`<div class="warnbox" style="margin-bottom:14px">Removed for your allergies: ${h(ui.removed.join('; '))}</div>`:''}
    ${ui.generated.length&&!ui.genBusy?`<div class="grid g3">${ui.generated.map(UI.recipeCard).join('')}</div><p class="note" style="margin-top:14px">${I('info')} Costs and nutrition are AI estimates, not live prices or lab values. Allergens are checked twice, by the AI and by Smart Pantry, but always read labels.</p>`:''}
    ${!ui.generated.length&&!ui.genBusy&&!ui.genErr?`<div class="card flat empty"><h3>Pick your options, then generate</h3><p>${SP.Inv.live().length?`Smart Pantry will use your ${SP.Inv.live().length} kitchen items, starting with whatever expires first.`:'Your kitchen is empty, so recipes will need a shop. Add items for better matches.'}</p></div>`:''}
  </div>`
  : ui.recTab==='saved' ? (saved.length?`<div class="grid g3">${saved.map(UI.recipeCard).join('')}</div>`:`<div class="card flat empty"><h3>No saved recipes yet</h3><p>Tap Save on any recipe to keep it here.</p></div>`)
  : (cooked.length?`<div class="grid g3">${cooked.map(UI.recipeCard).join('')}</div>`:`<div class="card flat empty"><h3>Nothing cooked yet</h3><p>Recipes you mark as cooked appear here.</p></div>`)}`;
};
let genCtl=null;
ACT.recTab = el => { ui.recTab=el.dataset.tab; SP.App.render(); };
ACT.recMeal = el => { ui.recMeal=el.dataset.v; SP.App.render(); };
ACT.recOpt = el => {
  const id=el.dataset.id, ex=['have','only','plus3','plus5'];
  if (ui.recOpts.includes(id)) ui.recOpts=ui.recOpts.filter(x=>x!==id);
  else { if (ex.includes(id)) ui.recOpts=ui.recOpts.filter(x=>!ex.includes(x)); if (id==='vegan') ui.recOpts=ui.recOpts.filter(x=>x!=='vegetarian'); if (id==='vegetarian') ui.recOpts=ui.recOpts.filter(x=>x!=='vegan'); ui.recOpts.push(id); }
  SP.App.render();
};
ACT.generate = async () => {
  if (ui.genBusy) return;
  genCtl=new AbortController(); ui.genBusy=true; ui.genErr=null; ui.genMsg='Writing recipes from your kitchen…'; ui.removed=[]; SP.App.render();
  const avoid=[...ui.generated.map(r=>r.name)];
  try{
    const {recipes,removed}=await SP.AI.recipes({options:ui.recOpts, mealType:ui.recMeal, count:3, focus:ui.recFocus, avoid, signal:genCtl.signal,
      onProgress:({text})=>{ const n=(text.match(/"steps"/g)||[]).length; const msg=n?`Writing recipe ${Math.min(3,n+1)} of 3…`:'Writing recipes from your kitchen…'; if(msg!==ui.genMsg){ ui.genMsg=msg; const t=document.querySelector('#genbox .tt'); if(t) t.textContent=msg; } }});
    ui.generated=recipes; ui.removed=removed;
  }catch(e){ if(e.code!=='cancelled') ui.genErr=e; }
  ui.genBusy=false; SP.App.render();
};
SP.stopGen = () => genCtl&&genCtl.abort();
ACT.openRecipe = el => { const r=UI.findRecipe(el.dataset.id); r&&UI.recipeModal(r); };
ACT.toggleSave = el => { const r=UI.findRecipe(el.dataset.id); r&&UI.toggleSave(r); };
})();
