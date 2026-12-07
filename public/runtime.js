/* Smart Pantry — runtime: Supabase client and the AI client.
   AI calls go to the `ai` Edge Function, which holds the Anthropic key and streams
   Claude's reply back. Page tools (shopping list, plan edits) run here in the browser. */
(function(){
'use strict';
const SP = window.SP = window.SP || {};
const cfg = window.SP_CONFIG || {};
SP.configured = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase && window.supabase.createClient);
if (SP.configured) SP.sb = window.supabase.createClient(cfg.supabaseUrl.replace(/\/$/,''), cfg.supabaseKey, {
  auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, flowType:'pkce'}
});

const LIMITS = {maxPromptBytes:262144, images:{maxCount:4, maxInputBytes:20*1024*1024, mediaTypes:['image/jpeg','image/png','image/webp']}, tools:{maxCount:12}, modelTiers:['quick','default','complex']};

async function accessToken(){
  const {data} = await SP.sb.auth.getSession();
  return data.session && data.session.access_token;
}

/* One request to the edge function; parses Claude's server-sent events. */
async function callOnce(body, signal, onDelta){
  const token = await accessToken(); if (!token) throw {code:'session_expired', message:'Sign in again.'};
  let res;
  try {
    res = await fetch(cfg.supabaseUrl.replace(/\/$/,'')+'/functions/v1/ai', {method:'POST', signal,
      headers:{'Authorization':'Bearer '+token, 'apikey':cfg.supabaseKey, 'Content-Type':'application/json'}, body:JSON.stringify(body)});
  } catch(e){ if (signal && signal.aborted) throw {code:'cancelled'}; throw {code:'upstream_error', message:'Could not reach the AI service.'}; }
  if (!res.ok){
    let j={}; try{ j=await res.json(); }catch(_){}
    const e=j.error||{};
    throw {code: e.code || (res.status===401?'session_expired':res.status===429?'rate_limited':res.status===404?'not_configured':'upstream_error'), message:e.message||res.statusText, reason:e.reason};
  }
  const reader=res.body.getReader(), dec=new TextDecoder(); let buf='', stop=null; const blocks=[];
  const handle = ev => {
    if (ev.type==='content_block_start'){ blocks[ev.index]=Object.assign({}, ev.content_block, {_json:''}); if (blocks[ev.index].type==='text') blocks[ev.index].text=''; }
    else if (ev.type==='content_block_delta'){ const b=blocks[ev.index]; if(!b) return;
      if (ev.delta.type==='text_delta'){ b.text+=ev.delta.text; onDelta(ev.delta.text); }
      else if (ev.delta.type==='input_json_delta'){ b._json+=ev.delta.partial_json; } }
    else if (ev.type==='content_block_stop'){ const b=blocks[ev.index]; if (b && b.type==='tool_use'){ try{ b.input=b._json?JSON.parse(b._json):{}; }catch(_){ b.input={}; } } }
    else if (ev.type==='message_delta'){ if (ev.delta && ev.delta.stop_reason) stop=ev.delta.stop_reason; }
    else if (ev.type==='error'){ throw {code: ev.error && ev.error.type==='rate_limit_error' ? 'rate_limited' : 'upstream_error', message: ev.error && ev.error.message}; }
  };
  try {
    for(;;){
      const {value,done}=await reader.read(); if (done) break;
      buf+=dec.decode(value,{stream:true}).replace(/\r\n/g,'\n');
      let i; while((i=buf.indexOf('\n\n'))>=0){
        const chunk=buf.slice(0,i); buf=buf.slice(i+2);
        const data=chunk.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim()).join('');
        if (!data) continue; let ev; try{ ev=JSON.parse(data); }catch(_){ continue; }
        handle(ev);
      }
    }
  } catch(e){ if (signal && signal.aborted) throw {code:'cancelled'}; throw e && e.code ? e : {code:'upstream_error', message:String(e)}; }
  const content=blocks.filter(Boolean).map(b=>{ const o=Object.assign({},b); delete o._json; return o; }).filter(b=>!(b.type==='text' && !b.text));
  return {content, stop};
}

/* Turn page images into base64 JPEG blocks, downscaled to keep requests small. */
async function imageBlock(file){
  if (!LIMITS.images.mediaTypes.includes(file.type) && !/^image\//.test(file.type)) throw {code:'image_rejected'};
  if (file.size>LIMITS.images.maxInputBytes) throw {code:'image_rejected'};
  let bmp; try{ bmp=await createImageBitmap(file); }catch(_){ throw {code:'image_rejected'}; }
  const max=1568, k=Math.min(1, max/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas'); c.width=Math.round(bmp.width*k); c.height=Math.round(bmp.height*k);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.85));
  const data=await new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(String(fr.result).split(',')[1]); fr.onerror=rej; fr.readAsDataURL(blob); });
  return {type:'image', source:{type:'base64', media_type:'image/jpeg', data}};
}
function toMessages(input){
  const turns = typeof input==='string' ? [{role:'user',content:input}] : input;
  const out=[];
  for (const t of turns){ const last=out[out.length-1]; if (last && last.role===t.role && typeof last.content==='string') last.content+='\n\n'+t.content; else out.push({role:t.role, content:t.content}); }
  if (!out.length || out[0].role!=='user' || out[out.length-1].role!=='user') throw {code:'invalid_request', message:'Turns must start and end with the user.'};
  return out;
}

/* Same shape as the page expects: sample(input, opts) -> {text, truncated}; sample.json(...) -> value */
async function sample(input, opts={}){
  const signal=opts.signal; if (signal && signal.aborted) throw {code:'cancelled'};
  let messages=toMessages(input);
  if (opts.images && [...opts.images].length){
    const imgs=[...opts.images].slice(0,LIMITS.images.maxCount);
    const blocks=await Promise.all(imgs.map(imageBlock));
    const last=messages[messages.length-1];
    last.content=[...blocks, {type:'text', text:String(last.content)}];
  }
  const tools=opts.tools||null;
  const toolDefs=tools ? tools.map(t=>({name:t.name, description:t.description, input_schema:t.inputSchema||{type:'object',properties:{}}})) : undefined;
  const kind = opts.kind || (opts.images ? 'scan' : tools ? 'chat' : 'general');
  let full='', truncated=false;
  for (let round=0; round<6; round++){
    const prefix = full ? full+'\n\n' : ''; let roundText='';
    const {content,stop}=await callOnce({messages, tools:toolDefs, tier:opts.modelTier||'default', system:opts.system||'', max_tokens:opts.maxTokens||8000, kind}, signal, d=>{
      roundText+=d; if (opts.onText) try{ opts.onText({text:prefix+roundText, delta:d}); }catch(e){ console.error(e); } });
    if (roundText) full=prefix+roundText;
    if (stop==='max_tokens') truncated=true;
    const uses=content.filter(b=>b.type==='tool_use');
    if (stop!=='tool_use' || !uses.length || !tools) break;
    const results=await Promise.all(uses.map(async u=>{
      const t=tools.find(x=>x.name===u.name);
      try { if(!t) throw new Error('Unknown tool'); const out=await t.execute(u.input||{}, {signal:signal||new AbortController().signal}); return {type:'tool_result', tool_use_id:u.id, content:typeof out==='string'?out:JSON.stringify(out==null?null:out)}; }
      catch(e){ return {type:'tool_result', tool_use_id:u.id, content:'Error: '+(e&&e.message||e), is_error:true}; }
    }));
    messages=[...messages, {role:'assistant', content}, {role:'user', content:results}];
  }
  if (!full.trim()) throw {code:'empty_completion'};
  return {text:full, truncated};
}
function parseJSON(text){
  const tryP=s=>{ try{ return {ok:true,v:JSON.parse(s)}; }catch(_){ return {ok:false}; } };
  let r=tryP(text.trim()); if (r.ok) return r;
  const fence=text.match(/```(?:json)?\s*([\s\S]*?)```/); if (fence){ r=tryP(fence[1].trim()); if (r.ok) return r; }
  const a=text.search(/[\[{]/), b=Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (a>=0 && b>a) return tryP(text.slice(a,b+1));
  return {ok:false};
}
sample.json = async (input, opts={}) => {
  const res=await sample(input, Object.assign({maxTokens:16000}, opts, {system:'Reply with only one valid JSON value: no prose, no Markdown fences. Your reply is parsed by a program.'}));
  const p=parseJSON(res.text);
  if (!p.ok || res.truncated) throw {code:'invalid_json', text:res.text, message: res.truncated?'The reply was cut short.':'The reply was not valid JSON.'};
  return p.v;
};
sample.limits = async () => LIMITS;
sample.splitPlans = true; // edge functions have a time limit, so week plans are generated in two halves

SP.runtime = {sample: SP.configured ? sample : null};
})();
