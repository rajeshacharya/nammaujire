export const marketEndpoint='https://nammaujire-board.rajeshacharya65.workers.dev/marketplace';
const sessionStorageKey='ujire-market-email-session-v1';
let memoryAccount=null;

export function getMarketAccount() {
  try {
    const account=JSON.parse(localStorage.getItem(sessionStorageKey) || 'null');
    if (typeof account?.username==='string' && /^[a-f0-9]{64}$/.test(account?.token || '')) return account;
  } catch {}
  return memoryAccount;
}

export function setMarketAccount(account) {
  memoryAccount=account;
  try {
    if (account) localStorage.setItem(sessionStorageKey,JSON.stringify(account));
    else localStorage.removeItem(sessionStorageKey);
  } catch {}
  window.dispatchEvent(new Event('market-account-change'));
}

export async function marketAuth(action,fields={}) {
  const response=await fetch(marketEndpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000),
    body:JSON.stringify({action,...fields})
  });
  const result=await response.json().catch(()=>null);
  if (!response.ok || !result) {
    const error=Error(result?.error || 'Marketplace is temporarily unavailable.');
    error.status=response.status;
    throw error;
  }
  return result;
}

const header=document.querySelector('[data-market-account]');
const usernameLink=document.querySelector('[data-market-username]');
const logout=document.querySelector('[data-market-logout]');
const message=document.querySelector('[data-market-account-message]');
const username=document.createElement('span');
const profileIcon=document.createElement('span');
const menuUsername=document.createElement('strong');
const menuLogout=document.createElement('button');
const profileButton=document.createElement('button');
const accountLinks=document.createElement('div');
let verifiedToken;

function setAccountLinksOpen(open) {
  accountLinks.hidden=!open;
  profileButton.setAttribute('aria-expanded',String(open));
}

if (header && usernameLink) {
  profileButton.className='header-account-name';
  profileButton.type='button';
  profileButton.setAttribute('aria-controls','header-account-links');
  profileIcon.className='header-profile-icon';
  profileIcon.setAttribute('aria-hidden','true');
  username.className='header-account-label';
  profileButton.append(profileIcon,username);
  usernameLink.replaceWith(profileButton);

  accountLinks.id='header-account-links';
  accountLinks.className='header-account-links';
  menuUsername.className='header-menu-username';
  accountLinks.append(menuUsername);
  for (const [label,href] of [
    ['My service requests','/services/track/'],
    ['My Marketplace listings','/marketplace/#mine'],
  ]) {
    const link=document.createElement('a');
    link.href=href;
    link.textContent=label;
    accountLinks.append(link);
  }
  if (logout) {
    menuLogout.className='header-menu-logout';
    menuLogout.type='button';
    menuLogout.textContent=logout.textContent;
    menuLogout.addEventListener('click',()=>logout.click());
    accountLinks.append(menuLogout);
  }
  profileButton.after(accountLinks);
  setAccountLinksOpen(false);

  profileButton.addEventListener('click',()=>setAccountLinksOpen(accountLinks.hidden));
  accountLinks.addEventListener('click',event=>{
    if (event.target.closest('a')) setAccountLinksOpen(false);
  });
  document.addEventListener('click',event=>{
    if (!header.contains(event.target)) setAccountLinksOpen(false);
  });
  header.addEventListener('focusout',event=>{
    if (event.relatedTarget && !header.contains(event.relatedTarget)) setAccountLinksOpen(false);
  });
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || accountLinks.hidden) return;
    setAccountLinksOpen(false);
    profileButton.focus();
  });
}

function showHeader(account) {
  if (!header) return;
  header.hidden=!account;
  username.textContent=account?.username ?? '';
  menuUsername.textContent=username.textContent;
  profileButton.title=account?.username ?? '';
  if (!account) setAccountLinksOpen(false);
  document.documentElement.classList.toggle('market-signed-in',Boolean(account));
}

async function verifyHeader() {
  const account=getMarketAccount();
  showHeader(account);
  if (!account || verifiedToken===account.token) return;
  try {
    const profile=await marketAuth('auth-me',{session:account.token});
    if (getMarketAccount()?.token!==account.token) return;
    verifiedToken=account.token;
    if (profile.username!==account.username) setMarketAccount({...account,username:profile.username});
  } catch (error) {
    if (error.status===401 && getMarketAccount()?.token===account.token) setMarketAccount(null);
  }
}

if (logout) logout.addEventListener('click',async ()=>{
  const account=getMarketAccount();
  if (!account) return;
  setAccountLinksOpen(false);
  logout.disabled=true;
  menuLogout.disabled=true;
  message.textContent='';
  try {
    await marketAuth('auth-logout',{session:account.token});
    if (getMarketAccount()?.token===account.token) {
      setMarketAccount(null);
      if (location.pathname.startsWith('/marketplace/')) location.hash='#browse';
    }
  } catch {
    message.textContent='Could not log out. Please try again.';
  } finally {
    logout.disabled=false;
    menuLogout.disabled=false;
  }
});

window.addEventListener('storage',event=>{
  if (event.key===sessionStorageKey || event.key===null) {
    memoryAccount=null;
    window.dispatchEvent(new Event('market-account-change'));
  }
});
window.addEventListener('market-account-change',verifyHeader);
verifyHeader();
