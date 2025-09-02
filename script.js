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

/* Response Helpers */
function formatError(error) {
  if (error.message) return `Error: ${error.message}`;
  return "An unexpected error occurred. Please try again.";
}

/* AI Agent endpoint */
async function callAgentEndpoint(userText){
  showTyping();
  try {
    const res = await fetch('https://n8n.digiquarter.com/webhook/623e98fa-1f18-448a-99f3-c73e545ce6b6', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Accept': 'text/plain'
      },
      body: JSON.stringify({ 
        message: userText,
        session_id: sessionId, 
        company_code: companyCode, 
        timestamp: new Date().toISOString()
      })
    });

    if (!res.ok) throw new Error('Failed to reach the agent');
    
    const responseText = await res.text();
    hideTyping();
    
    if (responseText) {
      try {
        // Try to parse as JSON first
        const data = JSON.parse(responseText);
        addMsg('agent', data.output || data.message || data.response || JSON.stringify(data));
      } catch (e) {
        // If not JSON, use the text directly
        addMsg('agent', responseText);
      }
    } else {
      addMsg('agent', "I couldn't process your request. Please try again.");
    }
  } catch (error) {
    console.error('AI Agent error:', error);
    hideTyping();
    addMsg('agent', "I'm having trouble connecting to the AI service. Please try again in a moment.");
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
