/* =============== Configuration =============== */
/* Paste your actual values */
const SUPABASE_URL      = 'https://stfzatnkmzxeyerefcek.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN0ZnphdG5rbXp4ZXllcmVmY2VrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTY3MDUyODksImV4cCI6MjA3MjI4MTI4OX0.qUR8SuofFv3-vk9nz10_da3_2kQLpfq6jsS1b6P-_oc';
const SUPABASE_RPC_NAME = 'lookup_company';
const AGENT_ENDPOINT    = ''; // optional HTTP agent; leave empty for demo replies

/* =============== Helpers =============== */
function setCookie(name, value, days=30, path='/'){
  const exp = new Date(Date.now() + days*864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; Expires=${exp}; Path=${path}; SameSite=Lax`;
}
function getCookie(name){
  return document.cookie.split('; ').find(r=>r.startsWith(name+'='))?.split('=')[1] || null;
}
function delCookie(name, path='/'){
  document.cookie = `${name}=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=${path}; SameSite=Lax`;
}
function uid(){ return Math.random().toString(36).slice(2); }

/* =============== DOM =============== */
const landing        = document.getElementById('landing');
const modal          = document.getElementById('modal');
const companyIdInput = document.getElementById('companyId');
const errorBox       = document.getElementById('error');
const openBtn        = document.getElementById('openAgentBtn');
const cancelBtn      = document.getElementById('cancelBtn');
const continueBtn    = document.getElementById('continueBtn');

const chatWrap     = document.getElementById('chat');
const msgsEl       = document.getElementById('msgs');
const ta           = document.getElementById('ta');
const sendBtn      = document.getElementById('sendBtn');
const closeChatBtn = document.getElementById('closeChat');

/* =============== Modal control =============== */
function openModal(prefill=''){
  modal.style.display='flex';
  modal.setAttribute('aria-hidden','false');
  errorBox.textContent='';
  companyIdInput.value=prefill;
  setTimeout(()=>companyIdInput.focus(),0);
}
function closeModal(){
  modal.style.display='none';
  modal.setAttribute('aria-hidden','true');
}

/* =============== Validation (Supabase) =============== */
async function supabaseValidate(code){
  if(!SUPABASE_URL || !SUPABASE_ANON_KEY){
    // Demo mode: any non-empty string passes
    return { exists: !!code, isPremium: !!code };
  }
  const url = `${SUPABASE_URL}/rest/v1/rpc/${encodeURIComponent(SUPABASE_RPC_NAME)}`;
  const res = await fetch(url,{
    method:'POST',
    headers:{
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type':'application/json',
      Prefer:'return=representation'
    },
    body: JSON.stringify({ _code: code })
  });
  if(!res.ok) throw new Error('network');
  const rows = await res.json();
  const row = rows && rows[0];
  return { exists: !!row, isPremium: row ? !!row.is_premium : false };
}

/* =============== Chat helpers =============== */
let sessionId = uid();
let companyCode = null;
let sending = false;

function scrollToBottom(){ msgsEl.scrollTop = msgsEl.scrollHeight; }

function addMsg(role, text){
  const row = document.createElement('div');
  row.className = `row-msg ${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  row.appendChild(bubble);
  msgsEl.appendChild(row);
  scrollToBottom();
}

let typingRow = null;
function showTyping(){
  if(typingRow) return;
  typingRow = document.createElement('div');
  typingRow.className = 'row-msg agent';
  const b = document.createElement('div');
  b.className='bubble';
  b.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
  typingRow.appendChild(b);
  msgsEl.appendChild(typingRow);
  scrollToBottom();
}
function hideTyping(){
  if(typingRow){
    msgsEl.removeChild(typingRow);
    typingRow = null;
  }
}

/* Demo agent */
async function demoAgentReply(userText){
  showTyping();
  await new Promise(r=>setTimeout(r,700));
  const t = userText.toLowerCase();
  let reply = null;
  if(/password|reset/.test(t)){
    reply = "To reset your password:\n1) Go to the Microsoft 365 portal → Forgot password\n2) Verify your identity (MFA/SMS)\n3) Create a new strong password (12+ chars)\n\nIf you’re locked out, I can raise a ticket. Do you want me to create one?";
  } else if(/vpn|connect/.test(t)){
    reply = "VPN quick steps:\n• Open your VPN client → select 'Company-VPN'\n• Username: your email\n• MFA code required\nIf it fails with 'Authentication', check time sync and try again. Want me to check your account status?";
  } else if(/email|outlook/.test(t)){
    reply = "For Outlook issues:\n• Clear cached credentials\n• Add account via File → Add Account\n• If it keeps asking for a password, we may need to reset the token on the server side. Shall I raise a ticket?";
  } else if(/mfa|authenticator|2fa/.test(t)){
    reply = "MFA setup:\n1) Install Microsoft Authenticator\n2) Sign in with your work email\n3) Approve pairing\nIf you changed phones, we’ll need to reset your MFA. I can create a ticket if you confirm.";
  }
  hideTyping();
  addMsg('agent', reply || "Got it! (demo mode) Connect the MCP endpoint to get live actions like ticket creation and status checks.");
}

/* Agent endpoint (optional) */
async function callAgentEndpoint(userText){
  if(!AGENT_ENDPOINT) return demoAgentReply(userText);
  showTyping();
  try{
    const res = await fetch(AGENT_ENDPOINT,{
      method:'POST',
      headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ session_id: sessionId, company_code: companyCode, message: userText })
    });
    const data = await res.json();
    hideTyping();
    addMsg('agent', (data && data.reply) ? data.reply : "(no response)");
  }catch{
    hideTyping();
    addMsg('agent', "Hmm, I couldn’t reach the agent service. Please try again or contact support.");
  }
}

/* Send current message */
async function sendCurrent(){
  if(sending) return;
  const text = ta.value.trim();
  if(!text) return;
  sending = true;
  sendBtn.disabled = true;
  addMsg('user', text);
  ta.value = '';
  ta.style.height = '48px';
  await callAgentEndpoint(text);
  sending = false;
  sendBtn.disabled = false;
}

/* autoresize + keyboard */
ta.addEventListener('input', ()=>{
  ta.style.height = '48px';
  ta.style.height = Math.min(160, ta.scrollHeight) + 'px';
});
ta.addEventListener('keydown', (e)=>{
  if(e.key === 'Enter' && !e.shiftKey){
    e.preventDefault();
    sendCurrent();
  }
});
sendBtn.addEventListener('click', sendCurrent);

/* Open/Close chat & flow */
function openChat(_companyCode){
  companyCode = _companyCode;
  landing.style.display='none';
  chatWrap.style.display='block';
  msgsEl.innerHTML = '';
  addMsg('agent', `Hello! I'm your support assistant. Tell me what's happening (e.g., "reset my password", "VPN can't connect").`);
  ta.value = '';
  ta.focus();
}

function resetChat(e){
  if(e){ e.preventDefault(); e.stopPropagation(); }
  msgsEl.innerHTML = '';
  ta.value = '';
  // Don't delete the cookie anymore to remember the company code
  chatWrap.style.display = 'none';
  landing.style.display = 'block';
  window.scrollTo(0,0);
}

closeChatBtn.addEventListener('click', resetChat);

/* Modal actions */
let submitting=false;
async function handleSubmit(){
  if(submitting) return;
  const code = companyIdInput.value.trim();
  if(!code){ errorBox.textContent='please enter your company id'; return; }

  submitting = true;
  const old = continueBtn.textContent;
  continueBtn.innerHTML = '<span class="spinner"></span>checking…';
  errorBox.textContent='';

  try{
    const {exists,isPremium} = await supabaseValidate(code);
    if(!exists){ errorBox.textContent='Company ID not found. Please check and try again.'; return; }
    if(!isPremium){ errorBox.textContent='This feature is available for premium customers only.'; return; }
    setCookie('company_code', code, 30, '/');
    closeModal();
    openChat(code);
  }catch{
    errorBox.textContent='something went wrong. try again.';
  }finally{
    submitting=false;
    continueBtn.textContent = old;
  }
}

openBtn.addEventListener('click', ()=>{
  const saved = getCookie('company_code');
  if(saved) openChat(decodeURIComponent(saved));
  else openModal();
});
cancelBtn.addEventListener('click', closeModal);
continueBtn.addEventListener('click', handleSubmit);
companyIdInput.addEventListener('keydown', e=>{ if(e.key==='Enter') handleSubmit(); });
modal.addEventListener('click', e=>{ if(e.target===modal) closeModal(); });

/* Warm start if cookie still valid */
(async function warmStart(){
  const saved = getCookie('company_code');
  if(!saved) return;
  try{
    const code = decodeURIComponent(saved);
    const {exists,isPremium} = await supabaseValidate(code);
    if(exists && isPremium) openChat(code);
  }catch{/* ignore */}
})();
