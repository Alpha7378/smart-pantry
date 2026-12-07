/* Smart Pantry — constants, reference data, icons and plate illustrations */
(function(){
'use strict';
const SP = window.SP = window.SP || {};

SP.LOCATIONS = [
  {id:'fridge', name:'Fridge'},
  {id:'freezer', name:'Freezer'},
  {id:'pantry', name:'Pantry'}
];
SP.CATEGORIES = ['Fruit and vegetables','Meat and seafood','Dairy','Bakery','Pantry','Frozen','Household','Other'];
SP.UNITS = ['g','kg','ml','L','pcs','pack','can','bunch','tbsp','tsp','cup'];
SP.MEALS = ['breakfast','lunch','dinner','snack'];
SP.MEAL_NAMES = {breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner',snack:'Snack',dessert:'Dessert'};
SP.DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
SP.DIETS = ['Vegetarian','Vegan','Gluten-free','Dairy-free','Pescatarian','Halal','Low-carb','High-protein'];
SP.ALLERGIES = ['Peanuts','Tree nuts','Dairy','Eggs','Gluten','Soy','Fish','Shellfish','Sesame'];
SP.BUDGET_MODES = [
  {id:'extreme', name:'Extreme Budget', d:'Cheapest staples, maximum reuse, few extras.'},
  {id:'budget', name:'Budget Friendly', d:'Low-cost meals with some variety.'},
  {id:'balanced', name:'Balanced', d:'Good value, nutrition and variety.'},
  {id:'flexible', name:'Flexible', d:'Variety first; spend where it counts.'},
  {id:'premium', name:'Premium', d:'Quality cuts and produce, budget as a guide.'}
];
SP.RECIPE_OPTIONS = [
  ['have','Use ingredients I already have'],['only','Use only existing ingredients'],
  ['plus3','Allow up to 3 additional ingredients'],['plus5','Allow up to 5 additional ingredients'],
  ['cheap','Cheapest possible'],['protein','High-protein'],['lowcal','Low-calorie'],
  ['family','Family-friendly'],['quick','Quick meals'],['vegetarian','Vegetarian'],['vegan','Vegan'],
  ['gf','Gluten-free'],['df','Dairy-free']
];

/* Free / Premium plan definitions — ready for Stripe; limits are NOT enforced yet. */
SP.PLANS = {
  free:{name:'Free', inventory:60, aiRecipes:20, features:['Basic shopping lists','Basic meal planning']},
  premium:{name:'Premium', inventory:Infinity, aiRecipes:300, features:['Unlimited inventory','Advanced weekly meal planning','Budget optimisation','Advanced nutrition tracking','AI kitchen assistant','Photo ingredient recognition','Advanced shopping management']}
};

/* Allergen → ingredient keywords. Used as a hard filter on every AI result. */
SP.ALLERGEN_WORDS = {
  'Peanuts':['peanut','satay'],
  'Tree nuts':['almond','cashew','walnut','pecan','hazelnut','pistachio','macadamia','brazil nut','pine nut','praline','marzipan','nutella'],
  'Dairy':['milk','cheese','butter','yoghurt','yogurt','cream','ghee','parmesan','mozzarella','feta','ricotta','haloumi','halloumi','whey','custard','ice cream','cheddar','bocconcini','mascarpone'],
  'Eggs':['egg','mayonnaise','mayo','aioli','meringue'],
  'Gluten':['wheat','flour','bread','pasta','spaghetti','penne','fusilli','noodle','couscous','barley','rye','semolina','breadcrumb','panko','tortilla','wrap','pita','soy sauce','biscuit','cracker','lasagne','gnocchi','udon'],
  'Soy':['soy','tofu','edamame','tempeh','miso','tamari'],
  'Fish':['fish','salmon','tuna','barramundi','cod','snapper','anchov','sardine','basa','hoki','fish sauce','trout','mackerel'],
  'Shellfish':['prawn','shrimp','crab','lobster','mussel','oyster','scallop','calamari','squid','clam','bug'],
  'Sesame':['sesame','tahini','hummus','hommus']
};
SP.DIET_BLOCK = {
  'Vegetarian':['chicken','beef','pork','lamb','mince','bacon','ham','fish','salmon','tuna','prawn','sausage','turkey','chorizo','salami','anchov','gelatine'],
  'Vegan':['chicken','beef','pork','lamb','mince','bacon','ham','fish','salmon','tuna','prawn','sausage','turkey','chorizo','salami','anchov','gelatine','milk','cheese','butter','yoghurt','yogurt','cream','egg','honey','ghee','mayonnaise','feta','parmesan'],
  'Pescatarian':['chicken','beef','pork','lamb','mince','bacon','ham','sausage','turkey','chorizo','salami']
};

/* Category guesses from names */
const CAT_WORDS = [
  ['Other',['juice','soft drink','cordial','sparkling water','kombucha','soda']],
  ['Meat and seafood',['chicken','beef','mince','pork','lamb','steak','sausage','bacon','ham','turkey','fish','salmon','tuna','prawn','barramundi','chorizo','salami','snapper','basa']],
  ['Dairy',['milk','yoghurt','yogurt','cheese','butter','cream','egg','feta','parmesan','mozzarella','haloumi','ricotta','custard']],
  ['Bakery',['bread','roll','wrap','tortilla','bagel','croissant','muffin','pita','sourdough','bun','crumpet']],
  ['Frozen',['frozen','ice cream','peas','fries','chips']],
  ['Household',['paper towel','foil','cling','detergent','dishwash','soap','toilet','bin bag','sponge']],
  ['Fruit and vegetables',['apple','banana','berry','berries','orange','lemon','lime','tomato','capsicum','broccoli','carrot','onion','garlic','potato','spinach','lettuce','cucumber','zucchini','pumpkin','avocado','mushroom','kale','cauliflower','celery','corn','ginger','herb','coriander','parsley','basil','mint','grape','mango','pear','kiwi','sweet potato','chilli','spring onion','cabbage','bean sprout','beetroot','eggplant','rocket','asparagus','leek','peach','pineapple','watermelon','strawberr','blueberr']],
  ['Pantry',['rice','pasta','oat','flour','sugar','oil','vinegar','sauce','stock','can','tin','beans','lentil','chickpea','spice','salt','pepper','cumin','paprika','curry','noodle','honey','jam','peanut butter','cereal','quinoa','couscous','tomatoes','coconut milk','cocoa','baking','yeast','nut','seed','tea','coffee','spaghetti','penne']]
];
SP.guessCategory = function(name){
  const n = String(name||'').toLowerCase();
  if (/^frozen\b/.test(n)) return 'Frozen';
  for (const [cat,words] of CAT_WORDS) if (words.some(w=>n.includes(w))) return cat;
  return 'Other';
};
SP.defaultLocation = function(cat, name){
  const n = String(name||'').toLowerCase();
  if (cat==='Frozen' || /frozen/.test(n)) return 'freezer';
  if (cat==='Meat and seafood' || cat==='Dairy') return 'fridge';
  if (cat==='Fruit and vegetables') return /(potato|onion|garlic|pumpkin|banana|sweet potato)/.test(n) ? 'pantry' : 'fridge';
  return 'pantry';
};
/* Rough shelf life (days) for a suggested expiry — always editable, never a safety claim */
SP.suggestShelfDays = function(cat, loc){
  if (loc==='freezer') return 90;
  if (cat==='Meat and seafood') return 3;
  if (cat==='Dairy') return 10;
  if (cat==='Bakery') return 5;
  if (cat==='Fruit and vegetables') return 7;
  if (cat==='Pantry') return 365;
  return 30;
};

/* ---------- Built-in price estimates (AUD, typical Australian supermarket shelf prices; NOT live) ----------
   [keyword, price, basis]   basis: 'kg' | 'L' | 'pcs' | 'pack' | 'can' | 'bunch' | 'dozen' */
SP.PRICE_TABLE = [
  ['chicken breast',13,'kg'],['chicken thigh',12,'kg'],['whole chicken',7,'kg'],['chicken',12,'kg'],
  ['beef mince',13,'kg'],['mince',12,'kg'],['steak',28,'kg'],['beef',20,'kg'],['lamb',22,'kg'],['pork',14,'kg'],
  ['sausage',11,'kg'],['bacon',20,'kg'],['ham',18,'kg'],['salmon',35,'kg'],['barramundi',30,'kg'],['fish',22,'kg'],
  ['prawn',30,'kg'],['tuna',2,'can'],
  ['milk',1.6,'L'],['greek yoghurt',7,'kg'],['yoghurt',6,'kg'],['butter',16,'kg'],['cheese',13,'kg'],['feta',20,'kg'],
  ['parmesan',35,'kg'],['mozzarella',15,'kg'],['cream',7,'L'],['egg',0.55,'pcs'],
  ['bread',3.5,'pack'],['wrap',4,'pack'],['tortilla',4,'pack'],
  ['rice',3,'kg'],['pasta',2.5,'kg'],['spaghetti',2.5,'kg'],['noodle',5,'kg'],['oat',3,'kg'],['flour',1.6,'kg'],['sugar',2,'kg'],
  ['quinoa',12,'kg'],['couscous',6,'kg'],['lentil',5,'kg'],['canned tomato',1.1,'can'],['tomato paste',1.5,'can'],['chickpea',1.2,'can'],
  ['beans',1.2,'can'],['coconut milk',2,'can'],['stock',3,'L'],['olive oil',14,'L'],['oil',6,'L'],['soy sauce',8,'L'],
  ['peanut butter',8,'kg'],['honey',14,'kg'],
  ['broccoli',6,'kg'],['capsicum',1.5,'pcs'],['carrot',2.2,'kg'],['onion',3,'kg'],['garlic',1,'pcs'],['potato',3.5,'kg'],
  ['sweet potato',5,'kg'],['tomato',6,'kg'],['spinach',3,'pack'],['lettuce',3,'pcs'],['cucumber',1.5,'pcs'],['zucchini',6,'kg'],
  ['pumpkin',3.5,'kg'],['mushroom',13,'kg'],['avocado',2,'pcs'],['corn',1,'pcs'],['cauliflower',5,'pcs'],['cabbage',4,'pcs'],
  ['kale',3.5,'bunch'],['coriander',3,'bunch'],['parsley',3,'bunch'],['basil',3,'bunch'],['spring onion',2.5,'bunch'],
  ['ginger',25,'kg'],['chilli',1,'pcs'],['lemon',1,'pcs'],['lime',0.8,'pcs'],['banana',3.5,'kg'],['apple',5,'kg'],
  ['orange',4.5,'kg'],['berries',5,'pack'],['blueberr',5,'pack'],['strawberr',5,'pack'],
  ['frozen vegetables',3.5,'kg'],['frozen peas',3,'kg'],['frozen berries',12,'kg'],['tofu',4,'pack'],
  ['paper towel',5,'pack'],['dishwashing',4,'pack']
];
SP.CATEGORY_FALLBACK_PRICE = {'Fruit and vegetables':2.5,'Meat and seafood':8,'Dairy':4,'Bakery':4,'Pantry':3,'Frozen':5,'Household':5,'Other':3};

/* Australian Dietary Guidelines-style default targets — all optional */
SP.DEFAULT_TARGETS = {calories:2000, protein:100, carbs:230, fat:70, fibre:30};

/* Sample kitchen (clearly marked demo) — offsets in days from today */
SP.SAMPLE_KITCHEN = [
  ['Milk','Dairy',2,'L','fridge',6,'use-by',3.2],
  ['Greek yoghurt','Dairy',1,'kg','fridge',9,'use-by',7],
  ['Chicken breast','Meat and seafood',600,'g','fridge',1,'use-by',7.8],
  ['Butter','Dairy',250,'g','fridge',40,'best-before',4],
  ['Capsicum','Fruit and vegetables',2,'pcs','fridge',4,'best-before',3],
  ['Broccoli','Fruit and vegetables',1,'pcs','fridge',2,'best-before',2.5],
  ['Cheddar cheese','Dairy',300,'g','fridge',20,'best-before',4.5],
  ['Frozen vegetables','Frozen',1,'kg','freezer',120,'best-before',3.5],
  ['Beef mince','Meat and seafood',500,'g','freezer',60,'use-by',6.5],
  ['Chicken thighs','Meat and seafood',800,'g','freezer',75,'use-by',9],
  ['Barramundi fillets','Meat and seafood',400,'g','freezer',50,'use-by',12],
  ['Frozen berries','Frozen',500,'g','freezer',150,'best-before',6],
  ['Basmati rice','Pantry',2,'kg','pantry',300,'best-before',6],
  ['Penne pasta','Pantry',500,'g','pantry',240,'best-before',1.5],
  ['Rolled oats','Pantry',1,'kg','pantry',200,'best-before',3],
  ['Plain flour','Pantry',1,'kg','pantry',180,'best-before',1.6],
  ['Canned tomatoes','Pantry',3,'can','pantry',400,'best-before',3.3],
  ['Kidney beans','Pantry',2,'can','pantry',380,'best-before',2.4],
  ['Ground cumin','Pantry',40,'g','pantry',500,'best-before',3],
  ['Smoked paprika','Pantry',40,'g','pantry',500,'best-before',3]
];

/* ---------- Icons (stroke, 24 grid) ---------- */
const P = {
  home:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  kitchen:'<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M5 10h14M8.5 5.5v2M8.5 13v3"/>',
  book:'<path d="M4 4.5A1.5 1.5 0 015.5 3H20v15H5.5A1.5 1.5 0 004 19.5z"/><path d="M4 19.5A1.5 1.5 0 005.5 21H20v-3"/><path d="M9 7h7"/>',
  cal:'<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2"/>',
  cart:'<path d="M3 4h2.5l2.2 11h10.6L20.5 8H6.6"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  wallet:'<rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M3 10h18"/><path d="M6 6l9.5-3 1.5 3"/><circle cx="16.5" cy="15" r="1.2"/>',
  pulse:'<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-2.7 1.1V21a2 2 0 01-4 0v-.1a1.6 1.6 0 00-2.7-1.1l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.6 1.6 0 003 15.4H3a2 2 0 010-4h.1a1.6 1.6 0 001.1-2.7l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 014 0v.1a1.6 1.6 0 002.7 1.1l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 010 4h-.1a1.6 1.6 0 00-1.5 1z"/>',
  spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  camera:'<path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13.5" r="3.6"/>',
  barcode:'<path d="M4 5v14M7 5v14M10 5v14M14 5v14M16.5 5v14M20 5v14"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  move:'<path d="M5 9l-3 3 3 3M19 9l3 3-3 3M2 12h20"/>',
  check:'<path d="M4.5 12.5l5 5L20 7"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  heart:'<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.3 4.3 4.3 0 0119.5 10c0 5.4-7.5 10-7.5 10z"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  flame:'<path d="M12 21c3.9 0 6.5-2.6 6.5-6.3 0-3.8-3.2-5.7-4.2-9.7-2.3 1.6-3 3.9-3 5.6-1.2-.8-1.8-2.1-1.9-3.2C7 9 5.5 11.4 5.5 14.7 5.5 18.4 8.1 21 12 21z"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  chat:'<path d="M4 5h16v11H9l-5 4z"/>',
  refresh:'<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
  leaf:'<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19l7-7"/>',
  swap:'<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.6c2 .7 3.2 2.5 3.5 5.4"/>',
  dup:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 011-1h11"/>',
  logout:'<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>'
};
SP.icon = (n, extra='') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[n]||''}</svg>`;

/* ---------- Plate illustrations ---------- */
const FOOD_COL = [
  ['tomato','#d2452f'],['broccoli','#4f8a3c'],['capsicum','#e0582c'],['red capsicum','#d23a24'],['chicken','#e7c08e'],
  ['beef','#7a3b2a'],['mince','#80402c'],['lamb','#8d4a37'],['pork','#d9a07e'],['bacon','#b8574a'],['sausage','#9b4a36'],
  ['rice','#f2ede1'],['pasta','#ebc86e'],['penne','#ebc86e'],['spaghetti','#ecca72'],['noodle','#e8cf8f'],['oat','#dcc59d'],
  ['berr','#6b2d5c'],['blueberr','#3c3f7a'],['strawberr','#d8333e'],['yoghurt','#f6f3ec'],['yogurt','#f6f3ec'],['salmon','#f08a5d'],
  ['barramundi','#efe3cf'],['fish','#ede0c9'],['prawn','#f19b7a'],['egg','#f6c945'],['avocado','#8bb04a'],['spinach','#3f6d2f'],
  ['carrot','#ec8a2e'],['potato','#d8b26e'],['sweet potato','#d9733a'],['bean','#8a4a3a'],['lemon','#f2d35b'],['lime','#8fc24a'],
  ['coriander','#5b8f3a'],['parsley','#4d8a34'],['basil','#3f7d32'],['herb','#5b8f3a'],['cheese','#f0c75e'],['feta','#f5f1e6'],
  ['mushroom','#a58b6f'],['chilli','#c62d1f'],['banana','#f3d76a'],['tofu','#efe6cf'],['corn','#f2c641'],['pea','#7cae4a'],
  ['lentil','#b5743a'],['chickpea','#d6b178'],['bread','#c98d4f'],['toast','#c98d4f'],['wrap','#e3c48e'],['onion','#d9b6c9'],
  ['garlic','#eee6d4'],['ginger','#d9b46a'],['pumpkin','#e48a2e'],['zucchini','#6f9a45'],['cucumber','#8bbf6a'],['lettuce','#9cc66a'],
  ['salad','#8dbb5d'],['apple','#c7372f'],['orange','#ee8a2b'],['kale','#355e2b'],['cauliflower','#ede6d3'],['chocolate','#4a2c1f'],
  ['honey','#d9a13a'],['peanut','#c58d4e'],['coconut','#f3eee2'],['curry','#d59a2b'],['frozen vegetables','#86a84f'],['vegetable','#7fa34b'],
  ['quinoa','#e2d3b0'],['couscous','#e6d29d'],['milk','#f7f5ef'],['cream','#f7f2e4'],['butter','#f4dc8a'],['paprika','#b8401f'],['cumin','#a86f2c']
];
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let a=seed;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
SP.foodColours = function(names){
  const out=[];
  for (const raw of names){
    const n=String(raw||'').toLowerCase(); let best=null,len=0;
    for (const [k,c] of FOOD_COL) if (n.includes(k) && k.length>len){best=c;len=k.length}
    if (best && !out.includes(best)) out.push(best);
  }
  return out;
};
const BOWL = /(soup|curry|bowl|stew|oats|porridge|smoothie|stir|laksa|ramen|chilli|dahl|dal|congee|salad|risotto|poke|yoghurt|parfait|noodle)/i;
SP.plateArt = function(title, ingredients){
  const t=String(title||'Dish'); const r=rng(hash(t));
  const names=[t,...(ingredients||[]).map(i=>typeof i==='string'?i:i&&i.name)];
  let cols=SP.foodColours(names); if(!cols.length) cols=['#d9b57e','#7fa34b','#c9643c'];
  const bowl=BOWL.test(t);
  const W=800,H=500,cx=400+(r()*40-20),cy=250,R=bowl?175:195;
  let s=`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
  s+=`<rect width="${W}" height="${H}" style="fill:var(--paper)"/>`;
  // linen stripes
  for(let i=0;i<6;i++) s+=`<rect x="0" y="${40+i*14}" width="${W}" height="3" style="fill:var(--line)" opacity=".6"/>`;
  // cutlery
  s+=`<g style="fill:var(--line2)"><rect x="${cx+R+48}" y="${cy-150}" width="10" height="300" rx="5"/><rect x="${cx-R-62}" y="${cy-150}" width="10" height="200" rx="5"/>`;
  for(let i=0;i<4;i++) s+=`<rect x="${cx-R-74+i*9}" y="${cy-150}" width="4" height="70" rx="2"/>`;
  s+=`</g>`;
  // plate shadow + plate
  s+=`<ellipse cx="${cx+8}" cy="${cy+14}" rx="${R+28}" ry="${R+24}" fill="#000" opacity=".08"/>`;
  s+=`<circle cx="${cx}" cy="${cy}" r="${R+26}" fill="#fbfbf9"/><circle cx="${cx}" cy="${cy}" r="${R+26}" fill="none" stroke="#e3e3de" stroke-width="2"/>`;
  s+=`<circle cx="${cx}" cy="${cy}" r="${R}" fill="${bowl?'#efefea':'#fbfbf9'}" stroke="#ececE6" stroke-width="${bowl?10:3}"/>`;
  // base layer
  const base=cols[cols.length>2?2:0];
  const GR=[['curry','#d59a2b'],['laksa','#e3a046'],['soup','#d9a05a'],['smoothie','#b04a6a'],['porridge','#dcc59d'],['oat','#dcc59d'],['yoghurt','#f6f3ec'],['yogurt','#f6f3ec'],['noodle','#e8cf8f'],['ramen','#e8cf8f'],['risotto','#efe2c4'],['congee','#f2ede1'],['quinoa','#e2d3b0'],['couscous','#e6d29d'],['pasta','#ebc86e'],['rice','#f2ede1'],['salad','#9cc66a']];
  const low=names.map(n=>String(n||'').toLowerCase()).join(' | ');
  const grain=(GR.find(([k])=>low.includes(k))||[])[1];
  if(bowl){ s+=`<circle cx="${cx}" cy="${cy}" r="${R-16}" fill="${grain||cols[0]}" opacity=".92"/>`; }
  else { s+=`<path d="${blob(cx-20,cy+10,R*.62,r)}" fill="${base}" opacity=".9"/>`; }
  // pieces
  const n=18+Math.floor(r()*10);
  for(let i=0;i<n;i++){
    const a=r()*Math.PI*2, d=Math.sqrt(r())*(R-(bowl?40:46)), x=cx+Math.cos(a)*d, y=cy+Math.sin(a)*d;
    const c=cols[(i%cols.length)], k=r(), sz=10+r()*22, rot=Math.floor(r()*180);
    if(k<.34) s+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(sz/2).toFixed(1)}" fill="${c}"/>`;
    else if(k<.68) s+=`<rect x="${(x-sz/2).toFixed(1)}" y="${(y-sz/3).toFixed(1)}" width="${sz.toFixed(1)}" height="${(sz/1.5).toFixed(1)}" rx="5" fill="${c}" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    else s+=`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(sz*.75).toFixed(1)}" ry="${(sz*.32).toFixed(1)}" fill="${c}" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  }
  // garnish + highlight
  for(let i=0;i<14;i++){const a=r()*Math.PI*2,d=r()*(R-50);s+=`<circle cx="${(cx+Math.cos(a)*d).toFixed(1)}" cy="${(cy+Math.sin(a)*d).toFixed(1)}" r="${(1.5+r()*2.5).toFixed(1)}" fill="#3f6b2c" opacity=".85"/>`}
  s+=`<path d="M${cx-R*.7} ${cy-R*.55} A ${R} ${R} 0 0 1 ${cx+R*.2} ${cy-R-10}" stroke="#fff" stroke-width="6" fill="none" opacity=".55" stroke-linecap="round"/>`;
  return s+'</svg>';
};
function blob(cx,cy,R,r){
  const pts=[];const n=9;
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2;const rr=R*(.78+r()*.3);pts.push([cx+Math.cos(a)*rr,cy+Math.sin(a)*rr])}
  let d=`M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for(let i=0;i<n;i++){const p=pts[(i+1)%n],q=pts[(i+2)%n];const mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2;d+=` Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`}
  return d+'Z';
}
SP.logo = `<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="var(--ink)"/><circle cx="16" cy="16" r="9.5" fill="none" stroke="var(--bg)" stroke-width="1.6"/><path d="M12 14.5c1.5-3 6.5-3 8 0M13.5 19h5" stroke="var(--bg)" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>`;
})();
