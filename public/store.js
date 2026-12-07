/* Smart Pantry — state, persistence (Supabase, row-level security) and domain services */
(function(){
'use strict';
const SP = window.SP;

/* ---------- utilities ---------- */
const U = SP.U = {};
U.id = () => { if (crypto.randomUUID) return crypto.randomUUID(); const b=crypto.getRandomValues(new Uint8Array(16)); b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128; const x=[...b].map(v=>v.toString(16).padStart(2,'0')).join(''); return `${x.slice(0,8)}-${x.slice(8,12)}-${x.slice(12,16)}-${x.slice(16,20)}-${x.slice(20)}`; };
U.now = () => new Date().toISOString();
U.pad = n => String(n).padStart(2,'0');
U.ymd = (d=new Date()) => `${d.getFullYear()}-${U.pad(d.getMonth()+1)}-${U.pad(d.getDate())}`;
U.parse = s => { if(!s) return null; const [y,m,d]=String(s).slice(0,10).split('-').map(Number); return (y&&m&&d) ? new Date(y,m-1,d) : null; };
U.addDays = (s,n) => { const d=U.parse(s)||new Date(); d.setDate(d.getDate()+n); return U.ymd(d); };
U.diffDays = (a,b) => Math.round((U.parse(a)-U.parse(b))/86400000);
U.today = () => U.ymd();
U.weekStart = (s=U.today()) => { const d=U.parse(s); const wd=(d.getDay()+6)%7; d.setDate(d.getDate()-wd); return U.ymd(d); };
U.dayIndex = (s=U.today()) => (U.parse(s).getDay()+6)%7;
U.fmtDate = s => { const d=U.parse(s); return d ? d.toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'}) : '—'; };
U.fmtShort = s => { const d=U.parse(s); return d ? d.toLocaleDateString('en-AU',{day:'numeric',month:'short'}) : '—'; };
U.money = (n,dp=2) => (n==null||isNaN(n)) ? '—' : (n<0?'−':'')+'$'+Math.abs(n).toFixed(dp);
U.round = (n,dp=1) => { const f=10**dp; return Math.round((+n||0)*f)/f; };
U.esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
U.qty = (q,u) => { q=+q||0; const s = q>=100||Number.isInteger(q) ? String(Math.round(q*10)/10) : String(U.round(q,2)); return u ? `${s} ${u}`.replace(/ (g|ml|kg|L)$/,'$1') : s; };
U.clone = o => JSON.parse(JSON.stringify(o));
const STOP = new Set(['fresh','chopped','diced','large','small','medium','of','and','to','taste','sliced','minced','grated','finely','roughly','cooked','raw','boneless','skinless','dried','ground','whole','optional','for','serving','extra','virgin','lean','plain','free','range','can','cans','tin','pack','packet','handful','pinch','a','the','or','with','cup','cups','tbsp','tsp']);
U.tokens = s => String(s||'').toLowerCase().replace(/[^a-z\s]/g,' ').split(/\s+/).filter(w=>w.length>2&&!STOP.has(w)).map(w=>w.replace(/(ies)$/,'y').replace(/(oes)$/,'o').replace(/([^s])s$/,'$1'));
U.normName = s => U.tokens(s).join(' ');

/* ---------- units ---------- */
const TO_BASE = {g:['g',1],kg:['g',1000],ml:['ml',1],l:['ml',1000],L:['ml',1000],cup:['ml',250],tbsp:['ml',20],tsp:['ml',5]};
U.toBase = (q,u) => { const k=TO_BASE[u]||TO_BASE[String(u||'').toLowerCase()]; return k ? {q:(+q||0)*k[1],u:k[0]} : {q:+q||0,u:String(u||'pcs').toLowerCase().replace(/s$/,'')||'pcs'}; };
U.fromBase = (q,baseU,targetU) => { const k=TO_BASE[targetU]||TO_BASE[String(targetU||'').toLowerCase()]; return (k && k[0]===baseU) ? q/k[1] : q; };
U.sameDim = (a,b) => U.toBase(1,a).u === U.toBase(1,b).u;
U.niceBase = (q,u) => { if(u==='g'&&q>=1000) return [U.round(q/1000,2),'kg']; if(u==='ml'&&q>=1000) return [U.round(q/1000,2),'L']; return [U.round(q,0),u==='pc'?'pcs':u]; };

/* ---------- state ---------- */
const S = SP.S = {
  ready:false, persistent:false, uid:null,
  profile:null, inventory:{items:[]}, history:{entries:[]}, shopping:{items:[],planId:null},
  spend:{entries:[]}, nutrition:{logs:[]}, recipes:[], plans:[]
};
SP.defaultProfile = () => ({
  name:'', household:2, diets:[], allergies:[], allergyOther:'', dislikes:'', budget:100, budgetMode:'balanced',
  targets:{...SP.DEFAULT_TARGETS}, targetsOn:{calories:true,protein:true,carbs:false,fat:false,fibre:false},
  meals:['breakfast','lunch','dinner'], onboarded:false, plan:'free', usage:{month:U.today().slice(0,7),aiRecipes:0,aiPlans:0,aiScans:0,aiChats:0},
  products:{}, currentPlanId:null, created_at:U.now(), updated_at:U.now()
});

/* ---------- persistence: Supabase Postgres tables, protected by row-level security ----------
   In memory the app keeps simple objects; each area is mirrored to its own table(s).
   Saves are coalesced, run one at a time per area, and only send rows that changed. */
const AREAS = ['profile','inventory','history','shopping','spend','nutrition'];
const queue = {}, synced = {}, planChains = {}, pending = new Set();
const sb = () => SP.sb;
const nz = v => (v===''||v==null) ? null : v;
const num = v => (v==null||v==='') ? 0 : Number(v);
const okCat = c => SP.CATEGORIES.includes(c) ? c : 'Other';
const okSource = s => ['plan','manual','recipe','assistant'].includes(s) ? s : 'manual';
const int = v => Math.max(0, Math.round(num(v)));

const MAP = {
  inventory_items: {
    to: it => ({id:it.id, user_id:S.uid, name:String(it.name).slice(0,200)||'Item', category:okCat(it.category), quantity:num(it.quantity), unit:it.unit||'pcs', location:it.location||'pantry',
      purchase_date:nz(it.purchased), expiry_date:nz(it.expiry), date_type:it.dateType==='best-before'?'best-before':'use-by', estimated_value:Math.max(0,num(it.value)), notes:it.notes||'', is_demo:!!it.demo, reviewed_on:nz(it.reviewedAt), created_at:it.created_at||U.now()}),
    from: r => ({id:r.id, name:r.name, category:r.category, quantity:num(r.quantity), unit:r.unit, location:r.location, purchased:r.purchase_date||'', expiry:r.expiry_date||'', dateType:r.date_type, value:num(r.estimated_value), notes:r.notes||'', demo:!!r.is_demo, reviewedAt:r.reviewed_on||null, created_at:r.created_at, updated_at:r.updated_at})
  },
  inventory_history: {
    to: e => ({id:e.id, user_id:S.uid, item_name:e.itemName||'Item', category:e.category||null, action:e.action, quantity:num(e.qty), unit:e.unit||null, value_aud:num(e.value), before_expiry:e.beforeExpiry!==false, is_demo:!!e.demo, details:e.to?{to:e.to}:{}, occurred_on:e.date||U.today(), created_at:e.at||U.now()}),
    from: r => ({id:r.id, action:r.action, itemName:r.item_name, category:r.category, qty:num(r.quantity), unit:r.unit, value:num(r.value_aud), at:r.created_at, date:r.occurred_on, beforeExpiry:r.before_expiry, demo:r.is_demo, ...(r.details&&r.details.to?{to:r.details.to}:{})})
  },
  shopping_list_items: {
    to: i => ({id:i.id, list_id:S.shopping.id, user_id:S.uid, name:String(i.name).slice(0,200), quantity:num(i.qty), unit:i.unit||'pcs', category:okCat(i.category), est_cost_aud:Math.max(0,num(i.est)), price_source:i.priceSource||'builtin', checked:!!i.checked, checked_at:nz(i.checkedAt), source:okSource(i.source), have_quantity:num(i.have), added_to_kitchen:!!i.addedToKitchen, spend_recorded:!!i.spendRecorded, created_at:i.created_at||U.now()}),
    from: r => ({id:r.id, name:r.name, qty:num(r.quantity), unit:r.unit, category:r.category, est:num(r.est_cost_aud), priceSource:r.price_source, checked:r.checked, checkedAt:r.checked_at, source:r.source, have:num(r.have_quantity), addedToKitchen:r.added_to_kitchen, spendRecorded:r.spend_recorded, created_at:r.created_at})
  },
  grocery_spend: {
    to: e => ({id:e.id, user_id:S.uid, spent_on:e.date||U.today(), amount_aud:Math.max(0,num(e.amount)), store:e.store||'', estimate_aud:e.estimate==null?null:num(e.estimate), created_at:e.created_at||U.now()}),
    from: r => ({id:r.id, date:r.spent_on, amount:num(r.amount_aud), store:r.store, estimate:r.estimate_aud==null?null:num(r.estimate_aud), created_at:r.created_at})
  },
  nutrition_logs: {
    to: l => ({id:l.id, user_id:S.uid, logged_on:l.date||U.today(), name:String(l.name).slice(0,200), servings:num(l.servings)||1, calories:U.round(num(l.calories),1), protein:U.round(num(l.protein),1), carbs:U.round(num(l.carbs),1), fat:U.round(num(l.fat),1), fibre:U.round(num(l.fibre),1), source:l.source||'manual', created_at:l.at||U.now()}),
    from: r => ({id:r.id, date:r.logged_on, name:r.name, servings:num(r.servings), calories:num(r.calories), protein:num(r.protein), carbs:num(r.carbs), fat:num(r.fat), fibre:num(r.fibre), source:r.source, at:r.created_at})
  }
};
const AREA_TABLE = {inventory:['inventory_items',()=>S.inventory.items], history:['inventory_history',()=>S.history.entries], spend:['grocery_spend',()=>S.spend.entries], nutrition:['nutrition_logs',()=>S.nutrition.logs]};

const prefsRow = p => ({user_id:S.uid, household_size:Math.max(1,Math.min(20,int(p.household)||1)), diets:p.diets||[], allergies:p.allergies||[], allergy_other:p.allergyOther||'', dislikes:p.dislikes||'',
  weekly_budget:Math.max(0,num(p.budget)), budget_mode:p.budgetMode||'balanced', targets:p.targets, targets_enabled:p.targetsOn, meals_per_day:p.meals, onboarded:!!p.onboarded,
  current_plan_id:(p.currentPlanId && S.plans.some(x=>x.id===p.currentPlanId)) ? p.currentPlanId : null, known_products:p.products||{}});
const recipeRow = r => ({id:r.id, user_id:S.uid, name:String(r.name).slice(0,200), description:r.description||'', meal_type:r.mealType||'dinner', prep_minutes:int(r.prepMinutes), cook_minutes:int(r.cookMinutes), difficulty:r.difficulty||'Easy',
  servings:Math.max(1,Math.min(50,int(r.servings)||1)), steps:r.steps||[], nutrition:r.nutrition||{}, est_cost_aud:Math.max(0,num(r.estCost)), missing:r.missing||[], storage_notes:r.storage||'', tags:r.tags||[], uses_expiring:r.usesExpiring||[],
  ai_generated:r.ai!==false, cooked_count:int(r.cookedCount), last_cooked:nz(r.lastCooked), in_plan:!!r.inPlan, created_at:r.created_at||U.now()});
const planRow = p => ({id:p.id, user_id:S.uid, name:String(p.name||'Meal plan').slice(0,200), week_start:p.weekStart, people:Math.max(1,Math.min(20,int(p.people)||1)), meals:p.meals||[], budget_aud:Math.max(0,num(p.budget)), budget_mode:p.mode||'balanced',
  request_note:p.note||'', planner_notes:p.notes||'', flagged:p.flagged||[], ai_generated:!!p.ai, created_at:p.created_at||U.now()});

async function fetchAll(table, build){
  const out=[]; const size=1000;
  for (let from=0;;from+=size){
    let q=sb().from(table).select('*'); if(build) q=build(q);
    const {data,error}=await q.range(from,from+size-1);
    if (error) throw error;
    out.push(...data); if (data.length<size) break;
  }
  return out;
}
function must({error}){ if(error) throw error; }
async function syncRows(table, rows){
  const prev=synced[table]||new Map(), next=new Map(), changed=[];
  for (const r of rows){ const j=JSON.stringify(r); next.set(r.id,j); if(prev.get(r.id)!==j) changed.push(r); }
  const removed=[...prev.keys()].filter(id=>!next.has(id));
  for (let i=0;i<changed.length;i+=500) must(await sb().from(table).upsert(changed.slice(i,i+500)));
  for (let i=0;i<removed.length;i+=200) must(await sb().from(table).delete().in('id',removed.slice(i,i+200)));
  synced[table]=next;
}
function track(p){ pending.add(p); p.finally(()=>pending.delete(p)); return p; }
async function writeArea(name){
  await Promise.allSettled([...pending]); // plans and recipes first, so references resolve
  if (name==='profile'){
    must(await sb().from('user_preferences').upsert(prefsRow(S.profile)));
    if ((S.profile.name||'')!==S._savedName){ must(await sb().from('users').update({display_name:S.profile.name||''}).eq('id',S.uid)); S._savedName=S.profile.name||''; }
    return;
  }
  if (name==='shopping'){
    S.shopping.id ||= U.id();
    const planId = S.shopping.planId && S.plans.some(p=>p.id===S.shopping.planId) ? S.shopping.planId : null;
    must(await sb().from('shopping_lists').upsert({id:S.shopping.id, user_id:S.uid, plan_id:planId, saved_value:Math.max(0,num(S.shopping.savedValue)), generated_at:nz(S.shopping.generatedAt), is_active:true}));
    await syncRows('shopping_list_items', S.shopping.items.map(MAP.shopping_list_items.to));
    return;
  }
  const [table,get]=AREA_TABLE[name];
  await syncRows(table, get().map(MAP[table].to));
}
async function flush(name){
  const q=queue[name];
  if (q.busy){ q.again=true; return; }
  q.busy=true;
  try { await writeArea(name); SP.onSaveError && SP.onSaveError(null); }
  catch(e){ console.warn('save failed',name,e); SP.onSaveError && SP.onSaveError(e); }
  q.busy=false;
  if (q.again){ q.again=false; flush(name); }
}
async function safe(fn){ try{ await fn(); }catch(e){ console.warn(e); SP.onSaveError && SP.onSaveError(e); } }
function chain(key, fn){ const p=(planChains[key]||Promise.resolve()).then(fn,fn); planChains[key]=p.catch(()=>{}); return track(p); }

SP.Store = {
  reset(){
    for (const k in synced) delete synced[k];
    Object.assign(S,{ready:false,persistent:false,uid:null,loadError:null,profile:null,inventory:{items:[]},history:{entries:[]},shopping:{items:[],planId:null},spend:{entries:[]},nutrition:{logs:[]},recipes:[],plans:[]});
  },
  async init(){
    SP.Store.reset();
    const {data} = await sb().auth.getSession(); const user=data.session&&data.session.user;
    if (!user) return;
    S.uid=user.id; S.email=user.email;
    try {
      const month=U.today().slice(0,7)+'-01';
      const [prefs, users, inv, hist, recipes, ings, saved, plans, entries, lists, items, spend, logs, prices, usage] = await Promise.all([
        fetchAll('user_preferences'), fetchAll('users'), fetchAll('inventory_items'), fetchAll('inventory_history', q=>q.order('created_at',{ascending:false})),
        fetchAll('recipes'), fetchAll('recipe_ingredients', q=>q.order('position',{ascending:true})), fetchAll('saved_recipes'), fetchAll('meal_plans'), fetchAll('meal_plan_entries'),
        fetchAll('shopping_lists', q=>q.eq('is_active',true)), fetchAll('shopping_list_items'), fetchAll('grocery_spend', q=>q.order('spent_on',{ascending:false})),
        fetchAll('nutrition_logs', q=>q.order('created_at',{ascending:false})), fetchAll('grocery_prices', q=>q.eq('provider','builtin')), fetchAll('ai_usage', q=>q.gte('usage_date',month))
      ]);
      const pr=prefs[0];
      const p=SP.defaultProfile();
      if (pr) Object.assign(p,{household:pr.household_size, diets:pr.diets||[], allergies:pr.allergies||[], allergyOther:pr.allergy_other||'', dislikes:pr.dislikes||'', budget:num(pr.weekly_budget), budgetMode:pr.budget_mode,
        targets:Object.assign({...SP.DEFAULT_TARGETS},pr.targets||{}), targetsOn:Object.assign({},p.targetsOn,pr.targets_enabled||{}), meals:pr.meals_per_day||p.meals, onboarded:!!pr.onboarded, currentPlanId:pr.current_plan_id, products:pr.known_products||{}});
      p.name=(users[0]&&users[0].display_name)||''; S._savedName=p.name;
      const sum=k=>usage.filter(u=>u.kind===k).reduce((s,u)=>s+u.calls,0);
      p.usage={month:U.today().slice(0,7), aiRecipes:sum('recipes'), aiPlans:sum('plan'), aiScans:sum('scan'), aiChats:sum('chat')};
      S.profile=p;
      S.inventory={items:inv.map(MAP.inventory_items.from).sort((a,b)=>(b.created_at||'')<(a.created_at||'')?-1:1)};
      S.history={entries:hist.map(MAP.inventory_history.from)};
      S.spend={entries:spend.map(MAP.grocery_spend.from)};
      S.nutrition={logs:logs.map(MAP.nutrition_logs.from)};
      const list=lists[0];
      S.shopping={id:list?list.id:null, planId:list?list.plan_id:null, savedValue:list?num(list.saved_value):0, generatedAt:list?list.generated_at:null,
        items:list?items.filter(i=>i.list_id===list.id).sort((a,b)=>(a.created_at||'')<(b.created_at||'')?-1:1).map(MAP.shopping_list_items.from):[]};
      const savedBy=new Map(saved.map(s=>[s.recipe_id,s]));
      S.recipes=recipes.map(r=>({id:r.id, name:r.name, description:r.description, mealType:r.meal_type, prepMinutes:r.prep_minutes, cookMinutes:r.cook_minutes, difficulty:r.difficulty, servings:r.servings,
        ingredients:ings.filter(i=>i.recipe_id===r.id).map(i=>({name:i.name, qty:num(i.quantity), unit:i.unit, category:i.category, fromInventory:i.from_inventory, estCost:num(i.est_cost_aud), ...(i.is_basic?{basic:true}:{})})),
        steps:r.steps||[], nutrition:r.nutrition||{}, estCost:num(r.est_cost_aud), missing:r.missing||[], storage:r.storage_notes||'', tags:r.tags||[], usesExpiring:r.uses_expiring||[],
        saved:!!(savedBy.get(r.id)&&savedBy.get(r.id).is_favourite), rating:(savedBy.get(r.id)||{}).rating||0, cookedCount:r.cooked_count, lastCooked:r.last_cooked, inPlan:r.in_plan, ai:r.ai_generated, created_at:r.created_at, updated_at:r.updated_at}))
        .sort((a,b)=>(b.created_at||'')<(a.created_at||'')?-1:1);
      S.plans=plans.map(pl=>{ const days=SP.DAYS.map(d=>({day:d,entries:{}}));
        for (const e of entries.filter(e=>e.plan_id===pl.id)) days[e.day_index].entries[e.meal_type]={id:e.id, name:e.name, description:e.description, servings:e.servings, prepMinutes:e.prep_minutes, cookMinutes:e.cook_minutes,
          leftover:e.is_leftover, leftoverOf:e.leftover_of, ingredients:e.ingredients||[], nutrition:Object.assign({calories:0,protein:0,carbs:0,fat:0,fibre:0},e.nutrition||{}), estCost:num(e.est_cost_aud), usesExpiring:e.uses_expiring||[],
          ...(e.recipe_id?{recipeId:e.recipe_id}:{}), ...(e.is_manual?{manual:true}:{}), cooked:e.cooked, cookedAt:e.cooked_at};
        return {id:pl.id, name:pl.name, weekStart:pl.week_start, people:pl.people, meals:pl.meals, budget:num(pl.budget_aud), mode:pl.budget_mode, note:pl.request_note, notes:pl.planner_notes, flagged:pl.flagged||[], ai:pl.ai_generated, days, created_at:pl.created_at, updated_at:pl.updated_at}; })
        .sort((a,b)=>(b.created_at||'')<(a.created_at||'')?-1:1);
      if (prices.length) SP.PRICE_TABLE = prices.map(r=>[r.keyword, num(r.price_aud), r.basis]);
      // remember what the server holds, so later saves send only changes
      for (const [table,get] of Object.values(AREA_TABLE)) synced[table]=new Map(get().map(MAP[table].to).map(r=>[r.id,JSON.stringify(r)]));
      synced.shopping_list_items=new Map(S.shopping.items.map(MAP.shopping_list_items.to).map(r=>[r.id,JSON.stringify(r)]));
      S.persistent=true;
    } catch(e){
      console.error('load failed', e);
      S.loadError = (e && (e.message||e.code)) || 'unknown error';
      S.profile = SP.defaultProfile(); S.profile.onboarded = true; // don't push a fresh setup over real data
    }
    S.ready=true;
  },
  /* Coalesced, one-write-at-a-time save per area. Nothing is written if loading failed. */
  save(name){
    if (name==='profile' && S.profile) S.profile.updated_at=U.now();
    if (!S.persistent) return;
    const q=queue[name] ||= {timer:null,busy:false,again:false};
    clearTimeout(q.timer); q.timer=setTimeout(()=>flush(name), 350);
  },
  saveRecipe(r){
    r.updated_at=U.now(); r.created_at ||= r.updated_at;
    const i=S.recipes.findIndex(x=>x.id===r.id); if(i<0) S.recipes.unshift(r); else S.recipes[i]=r;
    if (!S.persistent) return Promise.resolve();
    const snap=U.clone(r);
    return chain('r:'+r.id, ()=>safe(async()=>{
      must(await sb().from('recipes').upsert(recipeRow(snap)));
      must(await sb().from('recipe_ingredients').delete().eq('recipe_id',snap.id));
      const rows=(snap.ingredients||[]).map((g,ix)=>({id:U.id(), recipe_id:snap.id, user_id:S.uid, position:ix, name:String(g.name).slice(0,200), quantity:num(g.qty), unit:g.unit||'pcs', category:g.category||'Other', from_inventory:!!g.fromInventory, is_basic:!!g.basic, est_cost_aud:Math.max(0,num(g.estCost))}));
      if (rows.length) must(await sb().from('recipe_ingredients').insert(rows));
      if (snap.saved || snap.rating) must(await sb().from('saved_recipes').upsert({user_id:S.uid, recipe_id:snap.id, is_favourite:!!snap.saved, rating:Math.max(0,Math.min(5,int(snap.rating)))}));
      else must(await sb().from('saved_recipes').delete().eq('recipe_id',snap.id));
    }));
  },
  deleteRecipe(id){
    S.recipes=S.recipes.filter(r=>r.id!==id);
    if (!S.persistent) return Promise.resolve();
    return chain('r:'+id, ()=>safe(async()=>must(await sb().from('recipes').delete().eq('id',id))));
  },
  savePlan(p){
    p.updated_at=U.now(); p.created_at ||= p.updated_at;
    const i=S.plans.findIndex(x=>x.id===p.id); if(i<0) S.plans.unshift(p); else S.plans[i]=p;
    if (!S.persistent) return Promise.resolve();
    const snap=U.clone(p);
    return chain('p:'+p.id, ()=>safe(async()=>{
      must(await sb().from('meal_plans').upsert(planRow(snap)));
      must(await sb().from('meal_plan_entries').delete().eq('plan_id',snap.id));
      const rows=[];
      snap.days.forEach((d,di)=>{ for (const k of SP.MEALS){ const m=d.entries&&d.entries[k]; if(!m) continue;
        rows.push({id:m.id||U.id(), plan_id:snap.id, user_id:S.uid, day_index:di, meal_type:k, name:String(m.name).slice(0,200), description:m.description||'', servings:Math.max(1,int(m.servings)||1), prep_minutes:int(m.prepMinutes), cook_minutes:int(m.cookMinutes),
          is_leftover:!!m.leftover, leftover_of:m.leftoverOf||'', ingredients:m.ingredients||[], nutrition:m.nutrition||{}, est_cost_aud:Math.max(0,num(m.estCost)), uses_expiring:m.usesExpiring||[],
          recipe_id:(m.recipeId && S.recipes.some(r=>r.id===m.recipeId)) ? m.recipeId : null, is_manual:!!m.manual, cooked:!!m.cooked, cooked_at:nz(m.cookedAt)}); } });
      if (rows.length) must(await sb().from('meal_plan_entries').insert(rows));
    }));
  },
  deletePlan(id){
    S.plans=S.plans.filter(p=>p.id!==id);
    if (!S.persistent) return Promise.resolve();
    return chain('p:'+id, ()=>safe(async()=>{
      if (S.profile.currentPlanId===id){ S.profile.currentPlanId=null; must(await sb().from('user_preferences').update({current_plan_id:null}).eq('user_id',S.uid)); }
      must(await sb().from('meal_plans').delete().eq('id',id));
    }));
  },
  async wipe(){
    if (S.persistent){
      await Promise.allSettled([...pending]);
      must(await sb().from('user_preferences').update({current_plan_id:null}).eq('user_id',S.uid));
      for (const t of ['inventory_items','inventory_history','saved_recipes','shopping_lists','grocery_spend','nutrition_logs','meal_plans','recipes'])
        must(await sb().from(t).delete().eq('user_id',S.uid));
      for (const k in synced) synced[k]=new Map();
    }
    S.recipes=[]; S.plans=[]; S.inventory={items:[]}; S.history={entries:[]}; S.shopping={items:[],planId:null}; S.spend={entries:[]}; S.nutrition={logs:[]};
    S.profile=SP.defaultProfile();
    if (S.persistent){ must(await sb().from('user_preferences').upsert(prefsRow(S.profile))); }
  }
};

/* ---------- expiry ---------- */
SP.Expiry = {
  status(item){
    if (!item.expiry) return {key:'none',label:'No date',cls:'',days:null};
    const days = U.diffDays(item.expiry, U.today());
    const ub = (item.dateType||'use-by')==='use-by';
    if (days<0) return {key:'expired',days,cls:'bad',label: ub ? 'Past use-by' : 'Past best-before'};
    if (days===0) return {key:'soon',days,cls:'warn',label: ub ? 'Use by today' : 'Best before today'};
    if (days<=3) return {key:'soon',days,cls:'warn',label:`${ub?'Use by':'Best before'} ${days===1?'tomorrow':'in '+days+' days'}`};
    return {key:'fresh',days,cls:'ok',label:`Fresh · ${days} days`};
  },
  advice(item){
    const st=this.status(item); const ub=(item.dateType||'use-by')==='use-by';
    if (st.key!=='expired') return '';
    return ub ? 'Past its use-by date. Australian food law says food past its use-by date shouldn\'t be eaten. Discarding is the safe choice.'
              : 'Past its best-before date. It may still be safe but quality can drop. Check smell, look and packaging before using. When unsure, throw it out.';
  },
  buckets(){
    const live=S.inventory.items.filter(i=>i.expiry && (+i.quantity||0)>0);
    const b={expired:[],d1:[],d3:[],d7:[]};
    for (const i of live){
      const d=U.diffDays(i.expiry,U.today());
      if (d<0) b.expired.push(i); else if (d<=1) b.d1.push(i); else if (d<=3) b.d3.push(i); else if (d<=7) b.d7.push(i);
    }
    for (const k in b) b[k].sort((a,c)=>a.expiry<c.expiry?-1:1);
    return b;
  }
};

/* ---------- inventory service ---------- */
SP.Inv = {
  live(){ return S.inventory.items.filter(i=>(+i.quantity||0)>0); },
  add(data){
    const t=U.now();
    const it = Object.assign({id:U.id(), name:'', category:'Other', quantity:1, unit:'pcs', location:'pantry', purchased:U.today(), expiry:'', dateType:'use-by', value:0, notes:'', demo:false, created_at:t, updated_at:t}, data);
    it.quantity=+it.quantity||0; it.value=+it.value||0;
    S.inventory.items.unshift(it);
    SP.Inv.log('added', it, it.quantity, it.value);
    SP.Store.save('inventory'); return it;
  },
  update(id, patch){
    const it=S.inventory.items.find(i=>i.id===id); if(!it) return;
    Object.assign(it, patch, {updated_at:U.now()}); it.quantity=+it.quantity||0; it.value=+it.value||0;
    SP.Store.save('inventory'); return it;
  },
  remove(id){ const i=S.inventory.items.findIndex(x=>x.id===id); if(i<0) return null; const [it]=S.inventory.items.splice(i,1); SP.Store.save('inventory'); return {it,i}; },
  restore(rec){ S.inventory.items.splice(rec.i,0,rec.it); SP.Store.save('inventory'); },
  move(id, loc){ const it=SP.Inv.update(id,{location:loc}); if(it) SP.Inv.log('moved',it,0,0,{to:loc}); },
  /* consume qty (in the item's unit or a convertible one); action: used | discarded | cooked */
  consume(id, qty, unit, action='used'){
    const it=S.inventory.items.find(i=>i.id===id); if(!it) return 0;
    let q=+qty||0;
    if (unit && unit!==it.unit && U.sameDim(unit,it.unit)) q = U.fromBase(U.toBase(q,unit).q, U.toBase(1,it.unit).u, it.unit);
    q=Math.min(q, it.quantity);
    const per = it.quantity>0 ? (it.value||0)/it.quantity : 0;
    const val=U.round(per*q,2);
    it.value=U.round((it.value||0)-val,2); it.quantity=U.round(it.quantity-q,3); it.updated_at=U.now();
    if (it.quantity<=0.0001){ it.quantity=0; S.inventory.items=S.inventory.items.filter(x=>x.id!==id); }
    SP.Inv.log(action, it, q, val);
    SP.Store.save('inventory'); return val;
  },
  log(action, it, q, value, extra={}){
    const before = it.expiry ? U.diffDays(it.expiry,U.today())>=0 : true;
    S.history.entries.unshift(Object.assign({id:U.id(), action, itemName:it.name, category:it.category, qty:U.round(q,3), unit:it.unit, value:U.round(value,2), at:U.now(), date:U.today(), beforeExpiry:before, demo:!!it.demo}, extra));
    if (S.history.entries.length>800) S.history.entries.length=800;
    SP.Store.save('history');
  },
  /* best inventory matches for an ingredient name */
  match(name){
    const tk=U.tokens(name); if(!tk.length) return [];
    const out=[];
    for (const it of SP.Inv.live()){
      const itk=U.tokens(it.name); const hit=tk.filter(t=>itk.includes(t)).length;
      if (!hit) continue;
      const score = hit/Math.max(tk.length,itk.length) + (itk.length && tk.includes(itk[itk.length-1]) ? .5 : 0);
      out.push({it,score});
    }
    out.sort((a,b)=>b.score-a.score || (a.it.expiry||'9')<(b.it.expiry||'9')?-1:1);
    return out.filter(o=>o.score>=.34).map(o=>o.it);
  },
  /* total available of an ingredient, in base units of `unit` */
  available(name, unit){
    const base=U.toBase(1,unit).u; let total=0;
    for (const it of SP.Inv.match(name)){
      if (SP.Expiry.status(it).key==='expired') continue;
      const b=U.toBase(it.quantity,it.unit); if (b.u===base) total+=b.q;
    }
    return total;
  },
  totalValue(){ return SP.Inv.live().reduce((s,i)=>s+(+i.value||0),0); }
};

/* ---------- pricing service (modular providers) ---------- */
const BuiltIn = {
  id:'builtin', name:'Smart Pantry estimates', live:false, connected:true,
  desc:'Typical Australian supermarket shelf prices, kept in the app. Approximate, not live.',
  quote(name, qty, unit){
    const n=String(name||'').toLowerCase(); let best=null;
    for (const row of SP.PRICE_TABLE) if (n.includes(row[0]) && (!best || row[0].length>best[0].length)) best=row;
    if (!best) return null;
    const [,price,basis]=best; const b=U.toBase(qty,unit);
    if (basis==='kg' && b.u==='g') return price*b.q/1000;
    if (basis==='L' && b.u==='ml') return price*b.q/1000;
    if (['pcs','pack','can','bunch'].includes(basis) && ['pc','pack','can','bunch','pcs'].includes(b.u)) return price*b.q;
    if (basis==='pcs' && b.u==='g') return price*Math.max(1,Math.ceil(b.q/180));
    if (basis==='kg' && b.u==='pc') return price*0.2*b.q;
    if (['pack','can','bunch'].includes(basis)) return price*Math.max(1,Math.ceil(b.u==='g'||b.u==='ml' ? b.q/400 : b.q));
    return null;
  }
};
const notConnected = (id,name) => ({id,name,live:true,connected:false,desc:'Needs a permitted retailer data integration. Not connected, so no prices come from here.',quote:()=>null});
SP.Pricing = {
  providers:[BuiltIn, notConnected('coles','Coles'), notConnected('woolworths','Woolworths'), notConnected('aldi','ALDI')],
  /* returns {aud, source} — source is always labelled; nothing here is a live price */
  estimate(name, qty, unit, category, aiEst){
    for (const p of this.providers){ if(!p.connected) continue; const v=p.quote(name,qty,unit); if(v!=null && isFinite(v)) return {aud:U.round(v,2),source:p.id}; }
    if (aiEst!=null && isFinite(+aiEst) && +aiEst>0) return {aud:U.round(+aiEst,2),source:'ai'};
    return {aud:SP.CATEGORY_FALLBACK_PRICE[category]||3, source:'category'};
  }
};

/* ---------- allergy & diet guard ---------- */
SP.Guard = {
  words(){
    const p=S.profile; const w=[];
    for (const a of p.allergies) (SP.ALLERGEN_WORDS[a]||[a.toLowerCase()]).forEach(x=>w.push([x,a]));
    String(p.allergyOther||'').split(/[,;\n]/).map(s=>s.trim().toLowerCase()).filter(Boolean).forEach(x=>w.push([x.replace(/s$/,''),x]));
    return w;
  },
  /* returns list of allergens found in a recipe/meal (name, ingredients) — strict, substring based */
  check(rec){
    const words=this.words(); if(!words.length) return [];
    const text=[rec.name, ...(rec.ingredients||[]).map(i=>i.name||i)].join(' | ').toLowerCase();
    const hits=new Set();
    for (const [w,a] of words){
      if (!w) continue;
      let t=text;
      if (a==='Dairy') t=t.replace(/(coconut|almond|oat|soy|rice|cashew|plant[- ]based|vegan)[- ](milk|yoghurt|yogurt|cream|cheese|butter)|(peanut|nut|almond|cocoa|apple|cashew) butter|dairy[- ]free [a-z]+|cream of tartar/g,' ');
      if (a==='Eggs') t=t.replace(/eggplant|egg[- ]free [a-z]+|vegan mayo[a-z]*/g,' ');
      if (a==='Gluten') t=t.replace(/gluten[- ]free [a-z]+( [a-z]+)?|buckwheat|rice (noodle|paper|flour)s?|corn (tortilla|flour)s?|tamari/g,' ');
      if (a==='Soy') t=t.replace(/soy[- ]free [a-z]+/g,' ');
      if (t.includes(w)) hits.add(a);
    }
    return [...hits];
  },
  dietClash(rec){
    const text=[rec.name, ...(rec.ingredients||[]).map(i=>i.name||i)].join(' ').toLowerCase(); const out=[];
    for (const d of S.profile.diets){ const bl=SP.DIET_BLOCK[d]; if(bl && bl.some(w=>text.includes(w) && !text.includes('plant-based '+w) && !text.includes('vegan '+w) && !text.includes('vegetarian '+w))) out.push(d); }
    return out;
  }
};

/* ---------- nutrition ---------- */
SP.Nutri = {
  dayTotals(date=U.today()){
    const t={calories:0,protein:0,carbs:0,fat:0,fibre:0,count:0};
    for (const l of S.nutrition.logs) if (l.date===date){ for (const k of ['calories','protein','carbs','fat','fibre']) t[k]+=(+l[k]||0); t.count++; }
    return t;
  },
  log(entry){
    S.nutrition.logs.unshift(Object.assign({id:U.id(),date:U.today(),at:U.now()},entry));
    if (S.nutrition.logs.length>2000) S.nutrition.logs.length=2000;
    SP.Store.save('nutrition');
  },
  planDay(plan, di){
    const t={calories:0,protein:0,carbs:0,fat:0,fibre:0};
    const day=plan?.days?.[di]; if(!day) return t;
    for (const m of Object.values(day.entries||{})) if (m){ for (const k in t) t[k]+=(+m.nutrition?.[k]||0); }
    return t;
  }
};

/* ---------- plan helpers ---------- */
SP.Plan = {
  current(){ return S.plans.find(p=>p.id===S.profile.currentPlanId) || null; },
  entries(plan){ const out=[]; (plan?.days||[]).forEach((d,di)=>{ for (const k of SP.MEALS) if (d.entries?.[k]) out.push({di,k,m:d.entries[k]}); }); return out; },
  cost(plan){ return SP.Plan.entries(plan).reduce((s,e)=>s+(+e.m.estCost||0),0); },
  progress(plan){ const e=SP.Plan.entries(plan); return {done:e.filter(x=>x.m.cooked).length,total:e.length}; }
};

/* ---------- shopping list generation ---------- */
SP.Shop = {
  fromPlan(plan){
    const agg=new Map();
    for (const {m} of SP.Plan.entries(plan)){
      if (m.leftover) continue;
      for (const ing of (m.ingredients||[])){
        if (!ing || !ing.name) continue;
        const b=U.toBase(ing.qty||1, ing.unit||'pcs');
        const key=U.normName(ing.name)+'|'+b.u; if(!U.normName(ing.name)) continue;
        const cur=agg.get(key)||{name:ing.name, q:0, u:b.u, category:SP.CATEGORIES.includes(ing.category)?ing.category:SP.guessCategory(ing.name), aiCost:0};
        cur.q+=b.q; cur.aiCost+=(+ing.estCost||0); agg.set(key,cur);
      }
    }
    const out=[]; let savedValue=0;
    for (const a of agg.values()){
      if (/^(water|salt|pepper|salt and pepper)$/i.test(a.name.trim())) continue;
      const unitGuess = a.u==='g'?'g':a.u==='ml'?'ml':a.u==='pc'?'pcs':a.u;
      const have=SP.Inv.available(a.name, unitGuess);
      let need=a.q-have;
      const covered = Math.min(a.q, have);
      if (covered>0){ const p=SP.Pricing.estimate(a.name, ...U.niceBase(covered,a.u), a.category, a.aiCost*(covered/a.q)); savedValue+=p.aud; }
      if (need<=a.q*0.05) continue;
      if (a.u==='g') need=Math.ceil(need/50)*50; else if (a.u==='ml') need=Math.ceil(need/100)*100; else need=Math.ceil(need);
      const [q,u]=U.niceBase(need,a.u);
      const price=SP.Pricing.estimate(a.name,q,u,a.category, a.aiCost*(need/a.q));
      out.push({id:U.id(), name:a.name, qty:q, unit:u, category:a.category, est:price.aud, priceSource:price.source, checked:false, source:'plan', have:U.round(have,0), created_at:U.now()});
    }
    out.sort((a,b)=>SP.CATEGORIES.indexOf(a.category)-SP.CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name));
    return {items:out, savedValue:U.round(savedValue,2)};
  },
  /* add items, combining duplicates with matching units */
  addItems(items, source='manual'){
    let added=0;
    for (const raw of items){
      const name=String(raw.name||'').trim(); if(!name) continue;
      const unit=raw.unit||'pcs', qty=+raw.qty||1, category=SP.CATEGORIES.includes(raw.category)?raw.category:SP.guessCategory(name);
      const ex=S.shopping.items.find(i=>!i.checked && U.normName(i.name)===U.normName(name) && U.sameDim(i.unit,unit));
      if (ex){ const b=U.toBase(ex.qty,ex.unit).q+U.toBase(qty,unit).q; const [q,u]=U.niceBase(b,U.toBase(1,unit).u); ex.qty=q; ex.unit=u; ex.est=SP.Pricing.estimate(name,q,u,category,(ex.est||0)+(+raw.est||0)).aud; }
      else { const p=SP.Pricing.estimate(name,qty,unit,category,raw.est); S.shopping.items.push({id:U.id(),name,qty,unit,category,est:p.aud,priceSource:p.source,checked:false,source,created_at:U.now()}); }
      added++;
    }
    SP.Store.save('shopping'); return added;
  },
  total(onlyOpen=false){ return S.shopping.items.filter(i=>!onlyOpen||!i.checked).reduce((s,i)=>s+(+i.est||0),0); }
};

/* ---------- budget ---------- */
SP.Budget = {
  weekSpend(ws=U.weekStart()){ const we=U.addDays(ws,6); return S.spend.entries.filter(e=>e.date>=ws&&e.date<=we).reduce((s,e)=>s+(+e.amount||0),0); },
  weeks(n=6){ const out=[]; let ws=U.weekStart(); for(let i=0;i<n;i++){ out.unshift(ws); ws=U.addDays(ws,-7);} return out; },
  wasteStats(days=28){
    const since=U.addDays(U.today(),-days); let used=0,usedVal=0,disc=0,discVal=0;
    for (const e of S.history.entries){ if(e.date<since) continue; if(e.action==='used'||e.action==='cooked'){used++;usedVal+=e.value||0;} if(e.action==='discarded'){disc++;discVal+=e.value||0;} }
    return {used,usedVal:U.round(usedVal,2),disc,discVal:U.round(discVal,2),rate: used+disc ? Math.round(used/(used+disc)*100) : null};
  }
};
})();
