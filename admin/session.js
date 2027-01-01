const endpoint='https://nammaujire-board.rajeshacharya65.workers.dev/';
const storageKey='ujire:admin-session-v1';
const validToken=token=>typeof token==='string' && /^[a-f0-9]{64}$/.test(token);
let session;
let legacyKey='';

try {
  const saved=localStorage.getItem(storageKey);
  if (validToken(saved)) session=saved;
} catch {}

export const hasAdminSession=()=>Boolean(session || legacyKey);

function notify(message='') {
  window.dispatchEvent(new CustomEvent('admin-session-change',{detail:message}));
}

function saveSession(token) {
  session=token;
  try {
    if (token) localStorage.setItem(storageKey,token);
    else localStorage.removeItem(storageKey);
  } catch {}
}

function api(route,payload) {
  return fetch(endpoint+route,{
    method:'POST',headers:{'Content-Type':'application/json'},
    redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)
  });
}

export async function startAdminSession(key) {
  const response=await api('admin-session',{action:'login',key});
  if (response.status===404) {
    // Older Workers can still authenticate this page without saving the key.
    legacyKey=key;
    return;
  }
  const data=await response.json().catch(()=>null);
  if (!response.ok || !validToken(data?.token)) throw Error(data?.error || 'Could not sign in.');
  saveSession(data.token);
  legacyKey='';
}

export async function endAdminSession() {
  const token=session;
  if (token) {
    const response=await api('admin-session',{action:'logout',session:token});
    if (!response.ok) throw Error('Could not sign out. Please try again.');
  }
  if (session===token) {
    legacyKey='';
    saveSession(undefined);
    notify();
  }
}

export async function adminRequest(route,action,fields={}) {
  const token=session;
  const key=legacyKey;
  const response=await api(route,{
    ...fields,action,...(token?{adminSession:token}:{adminKey:key})
  });
  if (response.ok && action==='admin-photo') return response.blob();
  const data=await response.json().catch(()=>null);
  if (response.status===(token?401:403) && token===session && key===legacyKey) {
    legacyKey='';
    saveSession(undefined);
    notify(data?.error || 'Sign in again.');
  }
  if (!response.ok || !data) throw Error(data?.error || 'Request failed. Please try again.');
  return data;
}

window.addEventListener('storage',event=>{
  if (event.key!==storageKey && event.key!==null) return;
  const token=validToken(event.newValue)?event.newValue:undefined;
  if (token===session && !legacyKey) return;
  session=token;
  legacyKey='';
  notify();
});
