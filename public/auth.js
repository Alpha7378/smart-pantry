/* Smart Pantry — sign in, sign up, magic link, password reset (Supabase Auth) */
(function(){
'use strict';
const SP=window.SP, S=SP.S, U=SP.U, h=U.esc, I=SP.icon;
const A = SP.Auth = {state:'loading', mode:'signin', msg:'', err:'', busy:false};

A.view = () => {
  const card = inner => `<div class="ob" style="max-width:460px;padding-top:8vh">
    <div class="brand" style="padding:0 0 22px;font-size:28px">${SP.logo}Smart Pantry</div>${inner}</div>`;
  if (A.state==='unconfigured') return card(`<h1>Almost there</h1><p class="lede">Smart Pantry isn't connected to Supabase yet. Open <b>config.js</b> and add your project URL and publishable key, then redeploy. The README walks through it.</p>`);
  if (A.state==='loading') return card(`<p class="muted">Opening your kitchen…</p><div class="spin" style="margin-top:16px"></div>`);
  if (A.state==='recovery') return card(`<h1>Choose a new password</h1><p class="lede">At least 8 characters.</p>
    <form id="authf" class="stackv" novalidate><label class="f">New password<input class="in" name="password" type="password" autocomplete="new-password" minlength="8" required></label>
    ${A.err?`<div class="err">${h(A.err)}</div>`:''}<button class="btn pri big" ${A.busy?'disabled':''}>Save password</button></form>`);
  const m=A.mode;
  const titles={signin:['Welcome back','Sign in to your kitchen.'], signup:['Create your account','Cook from what you have, waste less and stay on budget.'], magic:['Email me a link','We\'ll send a one-time sign-in link.'], reset:['Reset your password','We\'ll email you a link to choose a new one.']};
  if (m==='sent') return card(`<h1>Check your email</h1><p class="lede">${h(A.msg)}</p><button class="btn" data-auth="signin">Back to sign in</button>`);
  const [t,l]=titles[m];
  return card(`<h1>${t}</h1><p class="lede">${l}</p>
    <form id="authf" class="stackv" novalidate>
      <label class="f">Email<input class="in" name="email" type="email" autocomplete="email" required value="${h(A.email||'')}"></label>
      ${m==='signin'||m==='signup'?`<label class="f">Password<input class="in" name="password" type="password" autocomplete="${m==='signup'?'new-password':'current-password'}" minlength="8" required></label>`:''}
      ${A.err?`<div class="err" role="alert">${h(A.err)}</div>`:''}
      <button class="btn pri big" ${A.busy?'disabled':''}>${{signin:'Sign in',signup:'Create account',magic:'Send link',reset:'Send reset link'}[m]}</button>
    </form>
    <div class="row" style="margin-top:18px;gap:6px 14px;font-size:14.5px">
      ${m!=='signin'?'<button class="btn sm ghost" data-auth="signin">Sign in with password</button>':''}
      ${m!=='signup'?'<button class="btn sm ghost" data-auth="signup">Create an account</button>':''}
      ${m!=='magic'?'<button class="btn sm ghost" data-auth="magic">Email me a sign-in link</button>':''}
      ${m==='signin'?'<button class="btn sm ghost" data-auth="reset">Forgot password?</button>':''}
    </div>`);
};
const friendly = e => {
  const m=String(e&&e.message||e||'');
  if (/invalid login credentials/i.test(m)) return 'That email and password don\'t match.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first. Check your inbox for the link.';
  if (/already registered|already exists/i.test(m)) return 'There\'s already an account with that email. Sign in instead.';
  if (/password/i.test(m) && /(characters|short|weak)/i.test(m)) return 'Choose a longer password (at least 8 characters).';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Wait a minute and try again.';
  return m || 'Something went wrong. Try again.';
};
document.addEventListener('click',e=>{ const b=e.target.closest('[data-auth]'); if(!b) return; A.mode=b.dataset.auth; A.err=''; SP.App.render(); });
document.addEventListener('submit',async e=>{
  if (e.target.id!=='authf') return; e.preventDefault();
  const f=e.target, sb=SP.sb, redirect=location.origin+location.pathname;
  const email=f.email?f.email.value.trim():'', password=f.password?f.password.value:'';
  A.email=email; A.err='';
  if (f.email && !/^\S+@\S+\.\S+$/.test(email)){ A.err='Enter a valid email address.'; SP.App.render(); return; }
  if (f.password && password.length<8){ A.err='Passwords need at least 8 characters.'; SP.App.render(); return; }
  A.busy=true; SP.App.render();
  try{
    if (A.state==='recovery'){ const {error}=await sb.auth.updateUser({password}); if(error) throw error; A.state='signedIn'; A.busy=false; SP.UI.toast('Password updated'); await A.load(); return; }
    if (A.mode==='signin'){ const {error}=await sb.auth.signInWithPassword({email,password}); if(error) throw error; }
    if (A.mode==='signup'){ const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:redirect}}); if(error) throw error;
      if (!data.session){ A.mode='sent'; A.msg=`We sent a confirmation link to ${email}. Open it on this device to finish signing up.`; } }
    if (A.mode==='magic'){ const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:redirect}}); if(error) throw error; A.mode='sent'; A.msg=`We sent a sign-in link to ${email}.`; }
    if (A.mode==='reset'){ const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:redirect}); if(error) throw error; A.mode='sent'; A.msg=`If there's an account for ${email}, a reset link is on its way.`; }
  }catch(err){ A.err=friendly(err); }
  A.busy=false; SP.App.render();
});

let loadingFor=null;
A.load = async () => {
  const {data}=await SP.sb.auth.getSession(); const uid=data.session&&data.session.user.id;
  if (!uid){ A.state='signedOut'; SP.Store.reset(); SP.App.render(); return; }
  if (loadingFor===uid || (S.ready && S.uid===uid)) return;
  loadingFor=uid; A.state='loading'; SP.App.render();
  await SP.Store.init(); loadingFor=null;
  A.state='signedIn'; SP.App.render();
};
A.signOut = async () => { await SP.sb.auth.signOut(); SP.Store.reset(); Object.assign(SP.ui,{generated:[],suggest:null,chat:[]}); A.state='signedOut'; A.mode='signin'; SP.App.render(); };
A.init = () => {
  if (!SP.configured){ A.state='unconfigured'; SP.App.render(); return; }
  SP.sb.auth.onAuthStateChange((event)=>{
    // Supabase advises not awaiting other Supabase calls inside this callback.
    setTimeout(()=>{
      if (event==='PASSWORD_RECOVERY'){ A.state='recovery'; SP.App.render(); return; }
      if (event==='SIGNED_OUT'){ SP.Store.reset(); A.state='signedOut'; SP.App.render(); return; }
      if (A.state!=='recovery' && (event==='SIGNED_IN' || event==='INITIAL_SESSION')) A.load();
    },0);
  });
  A.load();
};
})();
