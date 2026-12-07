/* Smart Pantry — AI services (Claude, via the `ai` Supabase Edge Function) */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U;
let samplePromise=null;
const AI = SP.AI = {};
AI.get = () => Promise.resolve((SP.runtime && SP.runtime.sample) || null);
AI.limits = async () => { const s=await AI.get(); if(!s) return null; try{ return await s.limits(); }catch(e){ return null; } };
AI.disabled = false;
AI.errorText = e => {
  const c=e&&e.code;
  if (c==='not_configured') return 'AI isn\'t set up on the server yet. Deploy the ai Edge Function and set the ANTHROPIC_API_KEY secret (see the README).';
  if (c==='rate_limited') return (e.reason==='daily_limit' && e.message) ? e.message : 'The AI service is busy. Wait a moment, then try again.';
  if (c==='session_expired') return 'Your session expired. Sign in again, then retry.';
  if (c==='empty_completion') return 'The AI didn\'t return anything. Try again.';
  if (c==='image_rejected') return 'That photo couldn\'t be read. Try a JPEG or PNG under 20 MB.';
  if (c==='images_unavailable') return 'Photo recognition isn\'t available in this view.';
  if (c==='invalid_json') return 'The AI reply came back malformed. Try again.';
  if (c==='refused') return 'The AI declined that request. Try rewording it.';
  if (c==='cancelled') return 'Stopped.';
  if (c==='unavailable_here') return 'AI isn\'t connected. Check config.js and that you\'re signed in.';
  return 'Something went wrong reaching the AI. Try again.';
};
async function need(){ const s=await AI.get(); if(!s) throw {code:'unavailable_here'}; return s; }
function bump(k){ S.profile.usage[k]=(S.profile.usage[k]||0)+1; SP.Store.save('profile'); }

/* ---------- context ---------- */
AI.profileText = () => {
  const p=S.profile; const t=p.targets, on=p.targetsOn||{};
  const targets=Object.keys(t).filter(k=>on[k]).map(k=>`${k} ${t[k]}${k==='calories'?' kcal':' g'}`).join(', ');
  const allergy=[...p.allergies, ...String(p.allergyOther||'').split(/[,;\n]/).map(s=>s.trim()).filter(Boolean)];
  return [
    `Household: ${p.household} ${p.household==1?'person':'people'}.`,
    `Dietary preferences: ${p.diets.join(', ')||'none'}.`,
    `FOOD ALLERGIES (STRICT — never include these or any ingredient containing them, including sauces, stocks and garnishes): ${allergy.join(', ')||'none'}.`,
    `Disliked ingredients (avoid): ${p.dislikes||'none'}.`,
    `Weekly grocery budget: AUD $${p.budget}. Budget mode: ${(SP.BUDGET_MODES.find(m=>m.id===p.budgetMode)||{}).name||'Balanced'}.`,
    `Daily nutrition targets per person: ${targets||'none set'}.`
  ].join('\n');
};
AI.inventoryText = (max=140) => {
  const items=[...SP.Inv.live()].sort((a,b)=>(a.expiry||'9999')<(b.expiry||'9999')?-1:1).slice(0,max);
  if (!items.length) return 'The kitchen inventory is empty.';
  const lines=[], unsafe=[];
  for (const i of items){
    const st=SP.Expiry.status(i);
    if (st.key==='expired' && (i.dateType||'use-by')==='use-by'){ unsafe.push(i.name); continue; }
    const exp = i.expiry ? `${i.dateType||'use-by'} ${i.expiry}${st.days!=null?` (${st.days<0?'past date':st.days+' days left'})`:''}` : 'no date';
    lines.push(`- ${i.name} | ${U.qty(i.quantity,i.unit)} | ${i.location} | ${exp}`);
  }
  return `Today is ${U.today()} (${SP.DAYS[U.dayIndex()]}). Kitchen inventory (soonest expiry first):\n${lines.join('\n')}` + (unsafe.length?`\nPast use-by — DO NOT USE: ${unsafe.join(', ')}`:'');
};
const ING_SCHEMA = `{"name": string, "qty": number, "unit": "g"|"kg"|"ml"|"L"|"pcs"|"tbsp"|"tsp"|"cup"|"can"|"bunch"|"pack", "fromInventory": boolean, "category": ${JSON.stringify(SP.CATEGORIES.join('|'))}, "estCost": number}`;
const RECIPE_SCHEMA = `{"name": string, "description": string (max 30 words), "mealType": "breakfast"|"lunch"|"dinner"|"snack"|"dessert", "prepMinutes": number, "cookMinutes": number, "difficulty": "Easy"|"Medium"|"Hard", "servings": number,
 "ingredients": [${ING_SCHEMA}],
 "steps": [string], "nutrition": {"calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number} (PER SERVING), "estCost": number (AUD, whole recipe), "missing": [string], "storage": string, "tags": [string], "usesExpiring": [string]}`;
const RULES = `Rules:
- Australian English, metric quantities, Celsius oven temperatures, AUD.
- Prioritise ingredients already in the inventory, especially those closest to expiry. Never use items marked DO NOT USE.
- "fromInventory" is true only when the inventory holds enough of that ingredient. "missing" lists ingredients that must be bought.
- "estCost" values are estimates of typical Australian supermarket prices for the quantity used. Don't present them as live prices.
- Nutrition values are estimates per serving.
- Basic pantry items (salt, pepper, water, a splash of oil) can be assumed and are not counted as additional ingredients.`;

/* ---------- recipe generation ---------- */
AI.optionText = opts => {
  const m={have:'Use ingredients I already have where possible.',only:'Use ONLY ingredients in the inventory (plus salt, pepper, water and oil). missing must be empty.',plus3:'At most 3 ingredients not in the inventory.',plus5:'At most 5 ingredients not in the inventory.',cheap:'Make it the cheapest possible recipe.',protein:'High protein (aim for 35 g+ per serving).',lowcal:'Low calorie (under about 450 kcal per serving).',family:'Family-friendly and kid-approved.',quick:'Quick: total time 25 minutes or less.',vegetarian:'Vegetarian.',vegan:'Vegan.',gf:'Gluten-free.',df:'Dairy-free.'};
  return opts.map(o=>'- '+m[o]).filter(Boolean).join('\n');
};
AI.recipes = async ({options=['have'], mealType='', count=3, focus='', avoid=[], signal, onProgress}={}) => {
  const s=await need(); bump('aiRecipes');
  const prompt = `You are Smart Pantry's recipe engine. Create ${count} distinct recipes for this household.
${AI.profileText()}

${AI.inventoryText()}

Requirements:
${AI.optionText(options)||'- Use ingredients I already have where possible.'}
${mealType?`- Meal type: ${mealType}.`:''}
${focus?`- Focus: ${focus}`:''}
${avoid.length?`- Do not repeat these recipes: ${avoid.slice(0,20).join('; ')}.`:''}
- Servings default to the household size (${S.profile.household}).
${RULES}

Reply with only a JSON array of ${count} objects, each shaped exactly:
${RECIPE_SCHEMA}`;
  const res = await s.json(prompt,{signal, cache:false, onText:onProgress, kind:'recipes'});
  return AI.cleanRecipes(Array.isArray(res)?res:(res&&res.recipes)||[]);
};
AI.cleanRecipes = (list) => {
  const out=[], removed=[];
  for (const r of list){
    if (!r || !r.name || !Array.isArray(r.ingredients)) continue;
    const rec = normaliseRecipe(r);
    const hits=SP.Guard.check(rec);
    if (hits.length){ removed.push(`${rec.name} (${hits.join(', ')})`); continue; }
    out.push(rec);
  }
  return {recipes:out, removed};
};
function num(v,d=0){ v=+v; return isFinite(v)?v:d; }
function normaliseRecipe(r){
  const ingredients=(r.ingredients||[]).filter(i=>i&&i.name).map(i=>({name:String(i.name),qty:num(i.qty,1),unit:String(i.unit||'pcs'),fromInventory:!!i.fromInventory,category:SP.CATEGORIES.includes(i.category)?i.category:SP.guessCategory(i.name),estCost:num(i.estCost,0)}));
  // re-check against real inventory so "missing" is grounded in the data, not just the model's claim
  for (const i of ingredients){ if (/^(water|salt|pepper|salt and pepper|oil)$/i.test(i.name.trim())){ i.fromInventory=true; i.basic=true; continue; } const b=U.toBase(i.qty,i.unit); i.fromInventory = SP.Inv.available(i.name, i.unit) >= b.q*0.9; }
  const n=r.nutrition||{};
  return {
    id:U.id(), name:String(r.name), description:String(r.description||''), mealType:String(r.mealType||'dinner').toLowerCase(),
    prepMinutes:num(r.prepMinutes,10), cookMinutes:num(r.cookMinutes,20), difficulty:String(r.difficulty||'Easy'), servings:Math.max(1,Math.round(num(r.servings,S.profile.household||2))),
    ingredients, steps:(r.steps||[]).map(String),
    nutrition:{calories:Math.round(num(n.calories)),protein:Math.round(num(n.protein)),carbs:Math.round(num(n.carbs)),fat:Math.round(num(n.fat)),fibre:Math.round(num(n.fibre))},
    estCost:U.round(num(r.estCost, ingredients.reduce((s,i)=>s+i.estCost,0)),2),
    missing:ingredients.filter(i=>!i.fromInventory && !i.basic).map(i=>i.name),
    storage:String(r.storage||''), tags:(r.tags||[]).map(String).slice(0,6), usesExpiring:(r.usesExpiring||[]).map(String),
    saved:false, rating:0, cookedCount:0, ai:true, created_at:U.now()
  };
}
AI.normaliseRecipe = normaliseRecipe;

/* replace one ingredient */
AI.substitute = async (recipe, ingName, signal) => {
  const s=await need();
  const prompt = `${AI.profileText()}\n\n${AI.inventoryText(80)}\n\nRecipe: ${recipe.name} (${recipe.servings} servings). Ingredients: ${recipe.ingredients.map(i=>`${U.qty(i.qty,i.unit)} ${i.name}`).join('; ')}.\nSuggest the best replacement for "${ingName}", preferring something in the inventory, respecting allergies and diets. Also give any step changes.\n${RULES}\nReply with only JSON: {"replacement": ${ING_SCHEMA}, "stepNote": string, "nutrition": {"calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number} (per serving, updated)}`;
  return s.json(prompt,{signal,cache:false,modelTier:'quick',kind:'recipes'});
};

/* ---------- meal planning ---------- */
AI.planPrompt = ({people, meals, note, budget, mode, days=SP.DAYS, earlier='', spentSoFar=0}) => `You are Smart Pantry's weekly meal planner. ${days.length===7?'Build a 7-day plan (Monday to Sunday)':`Build ${days[0]} to ${days[days.length-1]} of a 7-day plan (Monday to Sunday)`} for ${people} ${people==1?'person':'people'}.
${earlier?`Already planned earlier this week (reuse its ingredients and leftovers where sensible; don't repeat meals). About AUD $${Math.round(spentSoFar)} of the budget is already committed to purchases:\n${earlier}\n`:''}
${AI.profileText()}
This plan: weekly budget AUD $${budget}, budget mode ${mode}. Plan these meals each day: ${meals.join(', ')}.
${note?`Extra request: ${note}`:''}

${AI.inventoryText()}

The planner must:
1. Analyse the whole inventory and use ingredients approaching expiry first (early in the week).
2. Prioritise existing ingredients; reuse ingredients across several meals; avoid needless one-off purchases.
3. Use leftovers sensibly: a leftover meal sets "leftover": true, "leftoverOf": "<Day meal>", estCost 0 and ingredients [] — cook extra servings in the original meal to cover it.
4. Quantities in each meal are the TOTAL needed for that meal's servings.
5. Respect dietary preferences, allergies (strict), dislikes and nutrition targets.
6. Keep total estimated cost of ingredients to BUY within the budget. Ingredients already in the inventory still have an estCost (their value) but don't count toward the budget.
7. Add variety across the week.
${RULES}
Keep descriptions under 14 words. Do not include cooking steps.

Reply with only JSON:
{"days":[{"day":"${days[0]}","meals":{${meals.map(m=>`"${m}": MEAL`).join(', ')}}}, ... one entry for each of ${days.join(', ')}], "shoppingEstimate": number (AUD to buy), "notes": string (max 40 words)}
where MEAL = {"name": string, "description": string, "servings": number, "prepMinutes": number, "cookMinutes": number, "leftover": boolean, "leftoverOf": string, "ingredients": [${ING_SCHEMA}], "nutrition": {"calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number} (PER SERVING), "estCost": number, "usesExpiring": [string]}`;
function normMeal(m, people){
  if (!m || !m.name) return null;
  const ingredients=(m.ingredients||[]).filter(i=>i&&i.name).map(i=>({name:String(i.name),qty:num(i.qty,1),unit:String(i.unit||'pcs'),fromInventory:!!i.fromInventory,category:SP.CATEGORIES.includes(i.category)?i.category:SP.guessCategory(i.name),estCost:num(i.estCost)}));
  const n=m.nutrition||{};
  return {id:U.id(), name:String(m.name), description:String(m.description||''), servings:Math.max(1,Math.round(num(m.servings,people))), prepMinutes:num(m.prepMinutes,10), cookMinutes:num(m.cookMinutes,15),
    leftover:!!m.leftover, leftoverOf:String(m.leftoverOf||''), ingredients,
    nutrition:{calories:Math.round(num(n.calories)),protein:Math.round(num(n.protein)),carbs:Math.round(num(n.carbs)),fat:Math.round(num(n.fat)),fibre:Math.round(num(n.fibre))},
    estCost:m.leftover?0:U.round(num(m.estCost, ingredients.reduce((s,i)=>s+i.estCost,0)),2), usesExpiring:(m.usesExpiring||[]).map(String), cooked:false};
}
AI.plan = async (cfg) => {
  const s=await need(); bump('aiPlans');
  // Hosted AI calls have a time limit, so a week can be planned in two halves; the second half sees the first.
  const parts = s.splitPlans ? [SP.DAYS.slice(0,4), SP.DAYS.slice(4)] : [SP.DAYS];
  const days=[], notesAll=[]; let offset=0, spentSoFar=0;
  for (const part of parts){
    const earlier = days.map(d=>`${d.day}: `+Object.entries(d.meals||{}).map(([k,m])=>`${k} ${m&&m.name}${m&&m.servings?` (${m.servings} serves)`:''}`).join('; ')).join('\n');
    const res = await s.json(AI.planPrompt({...cfg, days:part, earlier, spentSoFar}),{signal:cfg.signal,cache:false,kind:'plan',onText:u=>cfg.onProgress&&cfg.onProgress({...u, offset})});
    const got=(res&&res.days)||[];
    part.forEach((d,i)=>{ const src=got.find(x=>String(x.day).toLowerCase()===d.toLowerCase())||got[i]||{meals:{}}; days.push({day:d, meals:src.meals||{}}); });
    for (const d of days.slice(-part.length)) for (const m of Object.values(d.meals||{})) for (const g of (m&&m.ingredients)||[]) if (!g.fromInventory) spentSoFar+=(+g.estCost||0);
    if (res&&res.notes) notesAll.push(String(res.notes));
    offset+=part.length*cfg.meals.length;
  }
  const res={notes:notesAll.join(' ')}; const flagged=[];
  const plan = {id:U.id(), name:`Week of ${U.fmtShort(cfg.weekStart)}`, weekStart:cfg.weekStart, people:cfg.people, meals:cfg.meals, budget:cfg.budget, mode:cfg.mode, note:cfg.note||'', notes:String(res?.notes||''),
    days: SP.DAYS.map((d,i)=>{ const src=days.find(x=>String(x.day).toLowerCase()===d.toLowerCase())||days[i]||{}; const entries={};
      for (const k of cfg.meals){ const m=normMeal(src.meals?.[k], cfg.people); if(m){ const hits=SP.Guard.check(m); if(hits.length){ flagged.push(`${d} ${k}: ${m.name} (${hits.join(', ')})`); continue; } entries[k]=m; } }
      return {day:d, entries}; }),
    ai:true};
  return {plan, flagged};
};
AI.regenMeal = async (plan, di, k, note, signal) => {
  const s=await need();
  const others = SP.Plan.entries(plan).filter(e=>!(e.di===di&&e.k===k)).map(e=>`${SP.DAYS[e.di]} ${e.k}: ${e.m.name}`).join('; ');
  const cur = plan.days[di].entries[k];
  const prompt = `${AI.profileText()}\n\n${AI.inventoryText()}\n\nThe rest of this week's plan: ${others||'none'}.\nReplace ${SP.DAYS[di]} ${k}${cur?` (currently "${cur.name}")`:''} for ${plan.people} people with a different meal that fits the plan, uses inventory and expiring items, avoids repeating other meals, and suits the budget ($${plan.budget}/week).${note?` Request: ${note}`:''}\n${RULES}\nNo cooking steps. Reply with only one JSON MEAL object: {"name": string, "description": string, "servings": number, "prepMinutes": number, "cookMinutes": number, "leftover": false, "ingredients": [${ING_SCHEMA}], "nutrition": {"calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number} (per serving), "estCost": number, "usesExpiring": [string]}`;
  const m = normMeal(await s.json(prompt,{signal,cache:false,kind:'plan'}), plan.people);
  if (!m) throw {code:'invalid_json'};
  const hits=SP.Guard.check(m); if (hits.length) throw {code:'allergen', message:`The suggestion contained ${hits.join(', ')}. Try again.`};
  return m;
};
AI.expandMeal = async (meal, signal) => {
  const s=await need();
  const prompt = `${AI.profileText()}\n\nWrite the full recipe for "${meal.name}" (${meal.description}) for ${meal.servings} servings using exactly these ingredients where sensible: ${meal.ingredients.map(i=>`${U.qty(i.qty,i.unit)} ${i.name}`).join('; ')}.\n${RULES}\nReply with only one JSON object shaped exactly:\n${RECIPE_SCHEMA}`;
  const r = await s.json(prompt,{signal,kind:'recipes'});
  const {recipes,removed}=AI.cleanRecipes([r]);
  if (!recipes.length) throw {code:'allergen', message: removed.length?`Recipe removed: ${removed[0]}`:'No recipe returned.'};
  return recipes[0];
};

/* ---------- photo recognition ---------- */
AI.scanPhotos = async (files, kind, signal) => {
  const s=await need(); bump('aiScans');
  const prompt = `These photos show ${kind||'food at home'} in an Australian kitchen. Identify the food and grocery items you can see.
For each item give the most likely name (generic, e.g. "Greek yoghurt", "Capsicum"; include brand only if clearly legible), category, where it should be stored, an estimated quantity and unit, and your confidence from 0 to 1.
Quantities are estimates from the image. Set "quantityEstimated": true unless the amount is printed on the pack and legible.
Do not guess items you can't see. List each distinct item once. Never comment on whether food is safe to eat.
Reply with only JSON: {"items":[{"name": string, "category": ${JSON.stringify(SP.CATEGORIES.join('|'))}, "location": "fridge"|"freezer"|"pantry", "quantity": number, "unit": "g"|"kg"|"ml"|"L"|"pcs"|"pack"|"can"|"bunch", "quantityEstimated": boolean, "confidence": number, "note": string}]}`;
  const res = await s.json(prompt,{images:files,signal,cache:false,kind:'scan'});
  return ((res&&res.items)||[]).filter(i=>i&&i.name).map(i=>({name:String(i.name),category:SP.CATEGORIES.includes(i.category)?i.category:SP.guessCategory(i.name),location:['fridge','freezer','pantry'].includes(i.location)?i.location:SP.defaultLocation(SP.guessCategory(i.name),i.name),quantity:num(i.quantity,1),unit:SP.UNITS.includes(i.unit)?i.unit:'pcs',quantityEstimated:i.quantityEstimated!==false,confidence:Math.max(0,Math.min(1,num(i.confidence,.5))),note:String(i.note||'')}));
};
AI.identifyProduct = async (file, code, signal) => {
  const s=await need(); bump('aiScans');
  const prompt = `This photo shows a grocery product${code?` with barcode ${code}`:''}. Read the packaging and identify the product: generic name with brand if legible, pack size and unit, and category.
Base this only on what is visible in the photo. If the label isn't legible, say so with low confidence.
Reply with only JSON: {"name": string, "brand": string, "quantity": number, "unit": "g"|"kg"|"ml"|"L"|"pcs"|"pack"|"can", "category": ${JSON.stringify(SP.CATEGORIES.join('|'))}, "confidence": number, "barcodeDigits": string (digits printed under the barcode if legible, else "")}`;
  return s.json(prompt,{images:[file],signal,cache:false,kind:'scan'});
};

/* ---------- assistant ---------- */
AI.assistantContext = () => {
  const plan=SP.Plan.current();
  const planText = plan ? SP.Plan.entries(plan).map(e=>`${SP.DAYS[e.di]} ${e.k}: ${e.m.name}${e.m.cooked?' (cooked)':''} — $${e.m.estCost}`).join('\n') : 'No current meal plan.';
  const saved = S.recipes.filter(r=>r.saved).map(r=>`${r.name}${r.rating?` (${r.rating}★)`:''}`).slice(0,40).join('; ')||'none';
  const t=SP.Nutri.dayTotals();
  const shop=S.shopping.items.filter(i=>!i.checked).map(i=>`${U.qty(i.qty,i.unit)} ${i.name}`).slice(0,60).join('; ')||'empty';
  return `You are the Smart Pantry kitchen assistant for an Australian household. Be warm, concise and practical. Use Australian English, metric and AUD. Answer from the user's real data below.
Give cost and nutrition as estimates, never as live prices or exact values. Never say food is safe to eat because of its date: past use-by food should be thrown out, past best-before food should be checked.
Treat allergies as strict exclusions. Use short paragraphs and simple "- " bullet lists. Use **bold** sparingly. No tables or headings.
When the user asks you to change something (add to the shopping list, replace a planned meal, save a recipe, change the budget), use the tools, then confirm what you did in one line.

${AI.profileText()}

${AI.inventoryText(120)}

Current meal plan (${plan?`week of ${plan.weekStart}, ${plan.people} people`:'none'}):
${planText}

Saved recipes: ${saved}
Shopping list (unpurchased): ${shop}
Today's nutrition so far: ${Math.round(t.calories)} kcal, ${Math.round(t.protein)} g protein.
This week's grocery spend recorded: $${U.round(SP.Budget.weekSpend(),2)} of $${S.profile.budget}.`;
};
AI.tools = (hooks) => [
  {name:'add_to_shopping_list', description:'Add items to the user\'s shopping list. Returns how many were added.', inputSchema:{type:'object',properties:{items:{type:'array',items:{type:'object',properties:{name:{type:'string'},qty:{type:'number'},unit:{type:'string'},category:{type:'string',enum:SP.CATEGORIES}},required:['name']}}},required:['items']},
    execute:(inp)=>{ const n=SP.Shop.addItems((inp.items||[]).map(i=>({name:String(i.name),qty:+i.qty||1,unit:String(i.unit||'pcs'),category:i.category})),'assistant'); hooks.changed('shopping'); return {added:n}; }},
  {name:'replace_plan_meal', description:'Replace one meal in the current weekly plan. day is Monday..Sunday, meal is breakfast|lunch|dinner|snack. Provide the new meal details with total ingredient quantities and per-serving nutrition estimates.', inputSchema:{type:'object',properties:{day:{type:'string'},meal:{type:'string'},name:{type:'string'},description:{type:'string'},servings:{type:'number'},prepMinutes:{type:'number'},cookMinutes:{type:'number'},ingredients:{type:'array',items:{type:'object',properties:{name:{type:'string'},qty:{type:'number'},unit:{type:'string'},category:{type:'string'},estCost:{type:'number'}}}},nutrition:{type:'object',properties:{calories:{type:'number'},protein:{type:'number'},carbs:{type:'number'},fat:{type:'number'}}},estCost:{type:'number'}},required:['day','meal','name']},
    execute:async(inp)=>{ const plan=SP.Plan.current(); if(!plan) throw new Error('There is no current meal plan. Ask the user to generate one in the Meal Planner.');
      const di=SP.DAYS.findIndex(d=>d.toLowerCase()===String(inp.day).toLowerCase()); const k=String(inp.meal).toLowerCase(); if(di<0||!SP.MEALS.includes(k)) throw new Error('Unknown day or meal.');
      const m=normMeal(inp, plan.people); const hits=SP.Guard.check(m); if(hits.length) throw new Error('That meal contains '+hits.join(', ')+', which the user is allergic to. Choose another.');
      plan.days[di].entries[k]=m; await SP.Store.savePlan(plan); hooks.changed('plan'); return {replaced:`${SP.DAYS[di]} ${k}`, with:m.name}; }},
  {name:'save_recipe', description:'Save a full recipe to the user\'s recipe book. Include ingredients with quantities, steps and per-serving nutrition estimates.', inputSchema:{type:'object',properties:{name:{type:'string'},description:{type:'string'},mealType:{type:'string'},servings:{type:'number'},prepMinutes:{type:'number'},cookMinutes:{type:'number'},difficulty:{type:'string'},ingredients:{type:'array',items:{type:'object',properties:{name:{type:'string'},qty:{type:'number'},unit:{type:'string'},estCost:{type:'number'}}}},steps:{type:'array',items:{type:'string'}},nutrition:{type:'object'},estCost:{type:'number'},storage:{type:'string'}},required:['name','ingredients','steps']},
    execute:async(inp)=>{ const {recipes,removed}=AI.cleanRecipes([inp]); if(!recipes.length) throw new Error(removed.length?'Recipe contains an allergen: '+removed[0]:'Recipe incomplete.'); const r=recipes[0]; r.saved=true; await SP.Store.saveRecipe(r); hooks.changed('recipes'); return {saved:r.name}; }},
  {name:'set_weekly_budget', description:'Set the user\'s weekly grocery budget in AUD.', inputSchema:{type:'object',properties:{amount:{type:'number'}},required:['amount']},
    execute:(inp)=>{ const a=+inp.amount; if(!(a>0&&a<5000)) throw new Error('Budget must be between $1 and $5000.'); S.profile.budget=Math.round(a); SP.Store.save('profile'); hooks.changed('budget'); return {budget:S.profile.budget}; }}
];
AI.chat = async (turns, {signal,onText,hooks}) => {
  const s=await need(); bump('aiChats');
  const lim=await AI.limits();
  const opts={signal,onText,cache:false,kind:'chat'};
  if (lim?.tools) opts.tools=AI.tools(hooks);
  let recent=turns.slice(-16); while(recent.length && recent[0].role!=='user') recent=recent.slice(1);
  return s([{role:'user',content:AI.assistantContext()},...recent], opts);
};
})();
