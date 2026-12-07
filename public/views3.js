/* Smart Pantry — views: settings, assistant, onboarding */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U, h=U.esc, I=SP.icon, UI=SP.UI, ui=SP.ui, V=SP.V, ACT=SP.ACT;

const chipSet = (name, all, chosen) => `<div class="chips">${all.map(x=>`<button type="button" class="chip" data-chip="${name}" data-v="${h(x)}" aria-pressed="${chosen.includes(x)}">${h(x)}</button>`).join('')}</div>`;
const readChips = (root,name) => [...root.querySelectorAll(`[data-chip="${name}"][aria-pressed=true]`)].map(b=>b.dataset.v);
document.addEventListener('click',e=>{ const c=e.target.closest('[data-chip]'); if(c && !c.closest('[data-single]')) c.setAttribute('aria-pressed', c.getAttribute('aria-pressed')!=='true'); });

/* ================= SETTINGS ================= */
V.preferences = () => {
  const p=S.profile, plan=SP.PLANS[p.plan]||SP.PLANS.free, u=p.usage;
  return `<div class="pagehead"><div><h1>Settings</h1><p>Your household, diet and allergies. Every recipe, plan and suggestion follows these.</p></div></div>
  <form id="setf" class="grid g2" style="align-items:start" novalidate>
    <section class="card stackv"><h3 style="margin:0">Household</h3>
      <label class="f">What should we call you?<input class="in" name="name" value="${h(p.name)}" placeholder="Optional"></label>
      <label class="f">People you usually cook for<input class="in" name="household" type="number" min="1" max="20" value="${p.household}"></label>
      <div><span class="small muted">Meals you plan each day</span><div style="margin-top:6px">${chipSet('meals',SP.MEALS.map(k=>SP.MEAL_NAMES[k]),p.meals.map(k=>SP.MEAL_NAMES[k]))}</div></div>
    </section>
    <section class="card stackv"><h3 style="margin:0">Diet</h3>
      ${chipSet('diets',SP.DIETS,p.diets)}
      <label class="f">Disliked ingredients<input class="in" name="dislikes" value="${h(p.dislikes)}" placeholder="e.g. coriander, olives"></label>
    </section>
    <section class="card stackv"><h3 style="margin:0">Allergies</h3>
      <p class="small muted">Treated as strict exclusions. AI is told to avoid them, and Smart Pantry checks every result again before showing it.</p>
      ${chipSet('allergies',SP.ALLERGIES,p.allergies)}
      <label class="f">Other allergies or intolerances<input class="in" name="allergyOther" value="${h(p.allergyOther)}" placeholder="e.g. kiwi fruit, mustard"></label>
      <p class="note">${I('info')} Automatic checks can't catch everything, such as hidden ingredients in packaged foods. Always read labels.</p>
    </section>
    <section class="card stackv"><h3 style="margin:0">Budget & nutrition</h3>
      <div class="formgrid"><label class="f">Weekly grocery budget (AUD)<input class="in" name="budget" type="number" min="10" step="5" value="${p.budget}"></label>
      <label class="f">Budget mode<select class="in" name="budgetMode">${SP.BUDGET_MODES.map(b=>`<option value="${b.id}" ${b.id===p.budgetMode?'selected':''}>${b.name}</option>`).join('')}</select></label></div>
      <p class="small muted">Nutrition targets live on the <a href="#nutrition">Nutrition</a> page.</p>
    </section>
  </form>
  <div class="row" style="margin:16px 0 28px"><button class="btn pri" data-act="saveSettings">Save settings</button></div>
  <div class="grid g2" style="align-items:start">
    <section class="card"><div class="cardhead"><h3>Plan</h3><span class="badge inv">${h(plan.name)}</span></div>
      <p class="small" style="margin-bottom:10px">This month: ${u.aiRecipes||0} recipe generations · ${u.aiPlans||0} meal plans · ${u.aiScans||0} scans · ${u.aiChats||0} assistant messages · ${SP.Inv.live().length} inventory items.</p>
      <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px">
        <div class="card flat" style="padding:14px"><b>Free</b><ul class="small" style="padding-left:18px;margin:8px 0 0"><li>Up to ${SP.PLANS.free.inventory} inventory items</li><li>${SP.PLANS.free.aiRecipes} AI recipe generations a month</li>${SP.PLANS.free.features.map(f=>`<li>${f}</li>`).join('')}</ul></div>
        <div class="card flat" style="padding:14px"><b>Premium</b><ul class="small" style="padding-left:18px;margin:8px 0 0">${SP.PLANS.premium.features.map(f=>`<li>${f}</li>`).join('')}</ul></div>
      </div>
      <p class="note" style="margin-top:10px">${I('info')} Subscriptions aren't switched on yet, so every feature is open and no limits apply.</p></section>
    <section class="card"><div class="cardhead"><h3>Your data</h3>${S.persistent?'<span class="badge ok">Saved privately</span>':'<span class="badge warn">Not saved</span>'}</div>
      <p class="small" style="margin-bottom:12px">${S.persistent?'Your kitchen, recipes, plans and logs are stored in your Smart Pantry account. Row-level security means only you can read or change them.':'Your data couldn\'t be loaded, so changes aren\'t being saved. Reload the page to try again.'}</p>
      <div class="row"><button class="btn sm" data-act="exportData">${I('copy')} Copy my data (JSON)</button><button class="btn sm" data-act="rerunOnboarding">Redo setup</button>${SP.Inv.live().some(i=>i.demo)?'<button class="btn sm" data-act="removeSample">Remove sample items</button>':''}<button class="btn sm danger" data-act="wipeData">${I('trash')} Delete all my data</button></div>
      <hr class="s"><div class="row between"><span class="small muted">Signed in as ${h(S.email||'')}</span><button class="btn sm" data-act="signOut">${I('logout')} Sign out</button></div></section>
  </div>`;
};
ACT.saveSettings = () => {
  const f=document.getElementById('setf'), p=S.profile;
  p.name=f.name.value.trim(); p.household=Math.max(1,Math.min(20,+f.household.value||1));
  p.meals=SP.MEALS.filter(k=>readChips(f,'meals').includes(SP.MEAL_NAMES[k])); if(!p.meals.length) p.meals=['dinner'];
  p.diets=readChips(f,'diets'); p.allergies=readChips(f,'allergies'); p.allergyOther=f.allergyOther.value.trim(); p.dislikes=f.dislikes.value.trim();
  p.budget=Math.max(10,Math.round(+f.budget.value||p.budget)); p.budgetMode=f.budgetMode.value;
  SP.Store.save('profile'); UI.toast('Settings saved'); SP.App.render();
};
ACT.exportData = async () => {
  const data={exported_at:U.now(), profile:S.profile, inventory:S.inventory.items, history:S.history.entries, recipes:S.recipes, meal_plans:S.plans, shopping_list:S.shopping.items, spending:S.spend.entries, nutrition_logs:S.nutrition.logs};
  try{ await navigator.clipboard.writeText(JSON.stringify(data,null,2)); UI.toast('Your data is on the clipboard'); }catch(e){ UI.toast('Copy was blocked by the browser'); }
};
ACT.signOut = () => SP.Auth.signOut();
ACT.rerunOnboarding = () => { S.profile.onboarded=false; SP.Store.save('profile'); ui.obStep=0; SP.App.render(); };
ACT.wipeData = async () => {
  if (!(await UI.confirm('Delete all your data?','This permanently deletes your kitchen, recipes, meal plans, shopping list, spending and nutrition logs. It can\'t be undone.','Delete everything',true))) return;
  await SP.Store.wipe(); ui.generated=[]; ui.suggest=null; ui.chat=[]; ui.obStep=0; UI.toast('All data deleted'); location.hash='#dashboard'; SP.App.render();
};

/* ================= ASSISTANT ================= */
const PROMPTS=['What can I cook with chicken and rice?','Give me five cheap dinners.','How can I use up my vegetables?','Give me a high-protein dinner.','What can I make in 15 minutes?','Replace Wednesday\'s dinner.','Make this meal plan cheaper.','Create a shopping list for four people.'];
V.assistant = () => `<div class="pagehead"><div><h1>Kitchen Assistant</h1><p>Ask anything about cooking with what you have. It knows your kitchen, plan, budget, recipes and targets, and can update your list and plan.</p></div>${ui.chat.length?'<button class="btn sm" data-act="clearChat">New chat</button>':''}</div>
  <div class="chat" id="chat" aria-live="polite">${ui.chat.length?ui.chat.map(m=>m.role==='user'?`<div class="msg u">${h(m.content)}</div>`:m.role==='tool'?`<div class="msg tool">${I('check','width=14 height=14 style="vertical-align:-2px"')} ${h(m.content)}</div>`:`<div class="msg a">${UI.md(m.content)}</div>`).join(''):`<div class="card flat" style="padding:22px"><h3 style="font-family:var(--serif);font-weight:500;font-size:22px">Try asking</h3><div class="chips" style="margin-top:10px">${PROMPTS.map(q=>`<button class="chip" data-act="askPreset" data-q="${h(q)}">${h(q)}</button>`).join('')}</div></div>`}
  ${ui.chatBusy?`<div class="msg a" id="live"><span class="muted">Thinking…</span></div>`:''}${ui.chatErr?UI.err(ui.chatErr):''}</div>
  <form class="composer" id="chatf"><label class="sr" for="cq">Message</label><input class="in" id="cq" placeholder="Ask about recipes, plans, budget…" autocomplete="off" ${ui.chatBusy?'disabled':''}>${ui.chatBusy?`<button class="btn" type="button" data-act="stopChat">Stop</button>`:`<button class="btn pri" type="submit" aria-label="Send">Send</button>`}</form>`;
let chatCtl=null;
async function ask(q){
  q=String(q||'').trim(); if(!q||ui.chatBusy) return;
  ui.chat.push({role:'user',content:q}); ui.chatBusy=true; ui.chatErr=null; SP.App.render(); scrollChat();
  chatCtl=new AbortController();
  const hooks={changed:(what)=>{ const msg={shopping:'Shopping list updated',plan:'Meal plan updated',recipes:'Recipe saved',budget:'Budget updated'}[what]||'Updated'; ui.chat.push({role:'tool',content:msg}); }};
  const turns=ui.chat.filter(m=>m.role!=='tool').map(m=>({role:m.role,content:m.content}));
  try{
    const {text}=await SP.AI.chat(turns,{signal:chatCtl.signal,hooks,onText:({text})=>{ const el=document.getElementById('live'); if(el){ el.innerHTML=UI.md(text); scrollChat(); } }});
    ui.chat.push({role:'assistant',content:text});
  }catch(e){ if(e.text) ui.chat.push({role:'assistant',content:e.text+(e.code==='cancelled'?'':' …')}); if(e.code!=='cancelled') ui.chatErr=e; else if(ui.chat[ui.chat.length-1].role==='user') ui.chat.pop(); }
  ui.chatBusy=false; SP.App.render(); scrollChat(); const i=document.getElementById('cq'); i&&i.focus();
}
function scrollChat(){ const c=document.getElementById('chat'); if(c) c.lastElementChild?.scrollIntoView({block:'end',behavior:'smooth'}); }
ACT.askPreset = el => ask(el.dataset.q);
ACT.stopChat = () => chatCtl&&chatCtl.abort();
ACT.clearChat = () => { ui.chat=[]; ui.chatErr=null; SP.App.render(); };
document.addEventListener('submit',e=>{ if(e.target.id==='chatf'){ e.preventDefault(); const i=document.getElementById('cq'); const q=i.value; i.value=''; ask(q); } });

/* ================= ONBOARDING ================= */
V.onboarding = () => {
  const p=S.profile, st=ui.obStep||0, N=5;
  const steps=`<div class="steps">${[...Array(N)].map((_,i)=>`<i class="${i<=st?'on':''}"></i>`).join('')}</div>`;
  const nav=(next='Continue')=>`<div class="row between" style="margin-top:28px">${st?'<button class="btn ghost" data-act="obBack">Back</button>':'<span></span>'}<button class="btn pri big" data-act="obNext">${next}</button></div>`;
  let body='';
  if (st===0) body=`<div style="width:120px;height:120px;border-radius:50%;overflow:hidden;position:relative;margin-bottom:24px">${SP.plateArt('Chicken broccoli rice bowl',['chicken','broccoli','rice','capsicum','berries'])}</div>
    <h1>Welcome to Smart Pantry</h1><p class="lede">Cook from what you have, waste less and stay on budget. A few questions first so every recipe and plan fits your household.</p>
    <div class="formgrid"><label class="f">Your name (optional)<input class="in" id="ob_name" value="${h(p.name)}"></label><label class="f">How many people do you cook for?<input class="in" id="ob_hh" type="number" min="1" max="20" value="${p.household}"></label></div>
    ${!S.persistent?`<div class="warnbox" style="margin-top:18px">Your data couldn't be loaded, so your answers won't be kept. Reload the page to try again.</div>`:''}`+nav('Get started');
  if (st===1) body=`<h1>Diet & allergies</h1><p class="lede">Allergies are strict. Smart Pantry never suggests a recipe containing them and checks every AI result itself.</p>
    <h3>Dietary preferences</h3>${chipSet('diets',SP.DIETS,p.diets)}
    <h3 style="margin-top:20px">Food allergies</h3>${chipSet('allergies',SP.ALLERGIES,p.allergies)}
    <div class="formgrid" style="margin-top:16px"><label class="f">Other allergies<input class="in" id="ob_ao" value="${h(p.allergyOther)}" placeholder="e.g. kiwi fruit"></label><label class="f">Ingredients you dislike<input class="in" id="ob_dl" value="${h(p.dislikes)}" placeholder="e.g. coriander"></label></div>`+nav();
  if (st===2) body=`<h1>Weekly grocery budget</h1><p class="lede">Meal plans aim to fit this. You can change it any time.</p>
    <div class="chips" data-single id="ob_bud">${[50,75,100,150,200].map(v=>`<button class="chip" data-chip="bud" data-v="${v}" aria-pressed="${p.budget===v}">$${v} / week</button>`).join('')}</div>
    <label class="f" style="margin-top:14px;max-width:240px">Or a custom amount (AUD)<input class="in" id="ob_bc" type="number" min="10" step="5" value="${[50,75,100,150,200].includes(p.budget)?'':p.budget}"></label>
    <h3 style="margin-top:22px">Budget mode</h3><div class="grid g4" style="gap:10px" data-single id="ob_mode">${SP.BUDGET_MODES.map(b=>`<button class="card${p.budgetMode===b.id?'':' flat'}" style="text-align:left;cursor:pointer;padding:12px;${p.budgetMode===b.id?'border:2px solid var(--ink)':''}" data-chip="mode" data-v="${b.id}" aria-pressed="${p.budgetMode===b.id}"><b>${b.name}</b><div class="small muted">${b.d}</div></button>`).join('')}</div>`+nav();
  if (st===3) body=`<h1>Meals & nutrition</h1><p class="lede">Choose which meals to plan. Nutrition targets are optional. Leave them unticked if you'd rather not count.</p>
    <h3>Meals per day</h3>${chipSet('meals',SP.MEALS.map(k=>SP.MEAL_NAMES[k]),p.meals.map(k=>SP.MEAL_NAMES[k]))}
    <h3 style="margin-top:20px">Daily goals (per person)</h3>
    <div class="list">${[['calories','Calories','kcal'],['protein','Protein','g'],['carbs','Carbohydrates','g'],['fat','Fat','g']].map(([k,n,u])=>`<div class="item" style="grid-template-columns:auto minmax(0,1fr) auto"><input type="checkbox" id="obt_${k}" ${p.targetsOn[k]?'checked':''} style="width:20px;height:20px;accent-color:var(--ink)" aria-label="Track ${n}"><label for="obt_${k}">${n}</label><span class="row" style="flex-wrap:nowrap;gap:6px"><input class="in num" id="obv_${k}" type="number" value="${p.targets[k]}" style="width:100px;min-height:38px" aria-label="${n} target"><span class="small muted">${u}</span></span></div>`).join('')}</div>`+nav();
  if (st===4) body=`<h1>Stock your kitchen</h1><p class="lede">Smart Pantry works best when it knows what you have. Start empty and add as you go, or explore with a sample kitchen. Sample items are clearly marked and easy to remove.</p>
    <div class="grid g2"><button class="card" style="text-align:left;cursor:pointer" data-act="obFinish" data-sample="0"><h3>${I('plus','width=20 height=20 style="vertical-align:-4px"')} Start with my own food</h3><p class="small muted">Add items by hand, photo or barcode.</p></button>
    <button class="card" style="text-align:left;cursor:pointer" data-act="obFinish" data-sample="1"><h3>${I('kitchen','width=20 height=20 style="vertical-align:-4px"')} Load a sample kitchen</h3><p class="small muted">20 typical items across fridge, freezer and pantry.</p></button></div>
    <div class="row" style="margin-top:28px"><button class="btn ghost" data-act="obBack">Back</button></div>`;
  return `<div class="ob">${steps}${body}</div>`;
};
document.addEventListener('click',e=>{ const c=e.target.closest('[data-single] [data-chip]'); if(!c) return; c.parentElement.querySelectorAll('[data-chip]').forEach(b=>{ b.setAttribute('aria-pressed',b===c); if(b.classList.contains('card')){ b.classList.toggle('flat',b!==c); b.style.border=b===c?'2px solid var(--ink)':''; } }); });
function obCollect(){
  const p=S.profile, st=ui.obStep||0, root=document.querySelector('.ob');
  if (st===0){ p.name=root.querySelector('#ob_name').value.trim(); p.household=Math.max(1,Math.min(20,+root.querySelector('#ob_hh').value||1)); }
  if (st===1){ p.diets=readChips(root,'diets'); p.allergies=readChips(root,'allergies'); p.allergyOther=root.querySelector('#ob_ao').value.trim(); p.dislikes=root.querySelector('#ob_dl').value.trim(); }
  if (st===2){ const c=+root.querySelector('#ob_bc').value; const b=root.querySelector('[data-chip=bud][aria-pressed=true]'); p.budget=c>=10?Math.round(c):b?+b.dataset.v:p.budget; const md=root.querySelector('[data-chip=mode][aria-pressed=true]'); if(md) p.budgetMode=md.dataset.v; }
  if (st===3){ p.meals=SP.MEALS.filter(k=>readChips(root,'meals').includes(SP.MEAL_NAMES[k])); if(!p.meals.length) p.meals=['dinner']; for (const k of ['calories','protein','carbs','fat']){ p.targetsOn[k]=root.querySelector('#obt_'+k).checked; p.targets[k]=Math.max(0,+root.querySelector('#obv_'+k).value||0); } }
  SP.Store.save('profile');
}
ACT.obNext = () => { obCollect(); ui.obStep=(ui.obStep||0)+1; SP.App.render(); window.scrollTo(0,0); };
ACT.obBack = () => { ui.obStep=Math.max(0,(ui.obStep||0)-1); SP.App.render(); };
ACT.obFinish = el => { S.profile.onboarded=true; SP.Store.save('profile'); if(el.dataset.sample==='1') ACT.loadSample(); location.hash='#dashboard'; SP.App.render(); UI.toast('You\'re all set'); };
})();
