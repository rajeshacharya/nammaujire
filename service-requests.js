'use strict';
const endpoint = 'https://nammaujire-board.rajeshacharya65.workers.dev/service-requests';
const get = id => document.getElementById(id);
const trackingPath = '/services/track/';
const codePattern = /^[a-f0-9]{32}$/;
const format = new Intl.DateTimeFormat('en-IN', {
  dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Kolkata'
});

function trackingLink(code) {
  return trackingPath+'#track='+code;
}

function onCopy(button, message, getLink) {
  button.addEventListener('click',async ()=>{
    try {
      await navigator.clipboard.writeText(new URL(getLink(),location.origin).href);
      message.textContent='Tracking link copied.';
    } catch {
      message.textContent='Open the tracking link and copy it from your address bar.';
    }
  });
}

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

async function ready() {
  const response=await fetch(endpoint,{credentials:'omit',signal:AbortSignal.timeout(8000)});
  const data=await response.json();
  return response.ok && data.available && data.version===2 ? data : null;
}

async function booking(form) {
  const button=form.querySelector('button');
  const feedback=get('service-feedback');
  const serviceInput=get('requested-service');
  const selectedName=new URLSearchParams(location.search).get('service') ||
    (location.pathname.startsWith('/services/plumbing/')?'Plumber':'');
  const selected=selectedName==='Auto rickshaw'?'Auto Rickshaw':selectedName;
  if ([...serviceInput.options].some(option=>option.value===selected)) serviceInput.value=selected;
  const confirmation=get('booking-confirmation');
  const tracking=get('booking-track');
  onCopy(get('booking-copy'),get('booking-copy-feedback'),()=>tracking.href);
  let pending;
  let sending=false;
  const previousCatalog=['Plumber','Electrician','Auto Rickshaw','Barber'];
  const readiness=await ready().catch(()=>null);
  const legacyBackend=readiness && !Array.isArray(readiness.services);
  const availableServices=new Set(readiness?.services ?? (readiness?previousCatalog:[]));

  function updateAvailability() {
    const service=serviceInput.value;
    button.disabled=sending || !availableServices.has(service);
    if (!readiness) feedback.textContent='Online bookings are unavailable right now. Please try again later.';
    else if (service && !availableServices.has(service)) feedback.textContent='Booking for this service is not open yet.';
    else feedback.textContent='';
  }
  serviceInput.addEventListener('change',updateAvailability);
  updateAvailability();

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (button.disabled) return;
    const selectedService=serviceInput.value;
    const service=legacyBackend && selectedService==='Auto Rickshaw'?'Auto rickshaw':selectedService;
    const phone=get('service-phone').value.trim();
    const locality=get('service-locality').value.trim();
    if (!pending || pending.service!==service || pending.phone!==phone || pending.locality!==locality) {
      const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte=>byte.toString(16).padStart(2,'0')).join('');
      pending={action:'create',code,service,phone,locality};
    }
    sending=true;
    serviceInput.disabled=true;
    button.disabled=true;
    feedback.textContent='Sending your request…';
    try {
      const item=await call(pending);
      tracking.href=trackingLink(pending.code);
      get('booking-tracking-id').textContent=pending.code;
      get('booking-summary').textContent=selectedService+' · '+item.status;
      pending=null;
      form.reset();
      form.hidden=true;
      confirmation.hidden=false;
      get('booking-received').focus();
    } catch (error) {
      feedback.textContent=error instanceof TypeError || error.name==='TimeoutError'
        ? 'We could not confirm your request. Retry with the same details.' : error.message;
    } finally {
      sending=false;
      serviceInput.disabled=false;
      button.disabled=!availableServices.has(serviceInput.value);
    }
  });

}

async function tracking(form,savedCode) {
  const input=get('service-code');
  const button=form.querySelector('button[type="submit"]');
  const another=get('track-another');
  const feedback=get('tracking-feedback');
  const result=get('tracking-result');
  onCopy(get('copy-tracking'),feedback,()=>location.href);
  function lockCode(code) {
    input.value=code;
    input.readOnly=true;
    another.hidden=false;
  }
  if (savedCode) lockCode(savedCode);
  another.addEventListener('click',()=>{
    history.replaceState(history.state,'',trackingPath);
    input.readOnly=false;
    input.value='';
    result.hidden=true;
    another.hidden=true;
    if (!button.disabled) feedback.textContent='';
    input.focus();
  });

  async function check() {
    const code=input.value.trim().toLowerCase().replace(/[\s-]/g,'');
    result.hidden=true;
    if (!codePattern.test(code)) {
      feedback.textContent='Enter the tracking code from your booking.';
      return;
    }
    button.disabled=true;
    another.disabled=true;
    const wasLocked=input.readOnly;
    input.readOnly=true;
    feedback.textContent='Checking status…';
    try {
      const item=await call({action:'track',code});
      lockCode(code);
      history.replaceState(history.state,'',trackingLink(code));
      get('tracking-service').textContent=item.service;
      get('tracking-status').textContent=item.status;
      get('tracking-updated').textContent='Last updated '+format.format(item.updated)+' IST';
      result.hidden=false;
      feedback.textContent='';
    } catch (error) {
      input.readOnly=wasLocked;
      feedback.textContent=error instanceof TypeError || error.name==='TimeoutError'
        ? 'Could not check the status. Please try again.' : error.message;
    } finally {
      button.disabled=false;
      another.disabled=false;
    }
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (!button.disabled) check();
  });

  button.disabled=!await ready().catch(()=>false);
  if (button.disabled) feedback.textContent='Status lookup is temporarily unavailable.';
  else if (savedCode) await check();
}

const savedCode=location.hash.match(/^#track=([a-f0-9]{32})$/)?.[1];
const bookingForm=get('service-request');
if (bookingForm) {
  if (savedCode || location.hash==='#track') location.replace(savedCode?trackingLink(savedCode):trackingPath);
  else booking(bookingForm);
} else {
  tracking(get('service-track'),savedCode);
}
