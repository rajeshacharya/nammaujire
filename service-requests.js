'use strict';
const endpoint = 'https://nammaujire-board.rajeshacharya65.workers.dev/service-requests';
const get = id => document.getElementById(id);
const requestForm = get('service-request');
const trackForm = get('service-track');
const sendButton = requestForm.querySelector('button');
const checkButton = trackForm.querySelector('button');
const requestMessage = get('service-feedback');
const trackMessage = get('tracking-feedback');
const codeInput = get('service-code');
const serviceInput = get('requested-service');
const selectedService = new URLSearchParams(location.search).get('service') ||
  (location.pathname.startsWith('/services/plumbing/')?'Plumber':'');
if ([...serviceInput.options].some(option=>option.value===selectedService)) serviceInput.value=selectedService;
const result = get('tracking-result');
const format = new Intl.DateTimeFormat('en-IN', {
  dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Kolkata'
});
let pending;

async function call(payload) {
  const response = await fetch(endpoint, {
    method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit',
    redirect:'error', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(12000),
    body:JSON.stringify(payload)
  });
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data?.item) throw Error(data?.error || 'The request service is unavailable.');
  return data.item;
}

function show(item, code) {
  codeInput.value = code;
  history.replaceState(history.state,'','#track='+code);
  get('tracking-service').textContent = item.service;
  get('tracking-status').textContent = item.status;
  get('tracking-updated').textContent = 'Last updated '+format.format(item.updated)+' IST';
  result.hidden = false;
}

requestForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (sendButton.disabled || checkButton.disabled) return;
  const phone = get('service-phone').value.trim();
  const locality = get('service-locality').value.trim();
  const service=serviceInput.value;
  if (!pending || pending.service!==service || pending.phone!==phone || pending.locality!==locality) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte=>byte.toString(16).padStart(2,'0')).join('');
    pending = {action:'create',code,service,phone,locality};
  }
  sendButton.disabled = true;
  requestMessage.textContent = 'Sending your request…';
  try {
    show(await call(pending),pending.code);
    pending = null;
    requestForm.reset();
    serviceInput.value=service;
    requestMessage.textContent = 'Request received. Save your tracking link.';
    trackMessage.textContent = '';
    get('track').scrollIntoView({block:'nearest'});
  } catch (error) {
    requestMessage.textContent = error instanceof TypeError || error.name==='TimeoutError'
      ? 'We could not confirm your request. Retry with the same details.' : error.message;
  } finally {
    sendButton.disabled = false;
  }
});

async function track() {
  const code = codeInput.value.trim().toLowerCase().replace(/[\s-]/g,'');
  result.hidden = true;
  if (!/^[a-f0-9]{32}$/.test(code)) {
    trackMessage.textContent = 'Enter the tracking code from your request.';
    return;
  }
  checkButton.disabled = true;
  trackMessage.textContent = 'Checking status…';
  try {
    show(await call({action:'track',code}),code);
    trackMessage.textContent = '';
  } catch (error) {
    trackMessage.textContent = error instanceof TypeError || error.name==='TimeoutError'
      ? 'Could not check the status. Please try again.' : error.message;
  } finally {
    checkButton.disabled = false;
  }
}

trackForm.addEventListener('submit',event=>{
  event.preventDefault();
  if (!checkButton.disabled && !sendButton.disabled) track();
});

get('copy-tracking').addEventListener('click',async ()=>{
  try {
    await navigator.clipboard.writeText(location.href);
    trackMessage.textContent = 'Tracking link copied.';
  } catch {
    trackMessage.textContent = 'Copy the tracking link from your browser’s address bar.';
  }
});

async function initialize() {
  try {
    const response = await fetch(endpoint,{credentials:'omit',signal:AbortSignal.timeout(8000)});
    const data = await response.json();
    if (!response.ok || !data.available || data.version!==2) throw Error();
    sendButton.disabled = false;
    checkButton.disabled = false;
    const savedCode = location.hash.match(/^#track=([a-f0-9]{32})$/)?.[1];
    if (savedCode) {
      codeInput.value = savedCode;
      get('track').scrollIntoView({block:'start'});
      await track();
    }
  } catch {
    requestMessage.textContent = 'Online requests are unavailable right now. Please try again later.';
    trackMessage.textContent = 'Status lookup is temporarily unavailable.';
  }
}
initialize();
