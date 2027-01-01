import {getMarketAccount,setMarketAccount} from '/market-account.js?v=1';
const endpoint = 'https://nammaujire-board.rajeshacharya65.workers.dev/service-requests';
const get = id => document.getElementById(id);
// The v2 booking API stores a single private 120-character location line.
const noteMarker=' | Help: ';
const examples={
  'Plumber':'The kitchen tap is leaking.',
  'Electrician':'The lights in one room have stopped working.',
  'Auto Rickshaw':'Pickup at Ujire bus stand at 9 am for SDM College.',
  'Barber':'I need a haircut and beard trim.',
  'Aluminium Cupboards & Fabrication':'I need an aluminium cupboard for the kitchen.',
  'Plywood Cupboards & Carpentry':'A wardrobe door needs new hinges.',
  'Inverter and Battery Service':'My inverter battery drains quickly.',
  'AC Service':'My AC is running but is not cooling.',
  'Appliance Repair':'My washing machine is not draining.'
};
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
  if (!response.ok || !data) {
    if (response.status===401 && payload.session && getMarketAccount()?.token===payload.session) {
      setMarketAccount(null);
    }
    throw Error(data?.error || 'The request service is unavailable.');
  }
  return data;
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
  const areaInput=get('service-locality');
  const help=get('service-help');
  const clean=input=>input.value.trim().replace(/\s+/g,' ');
  function updateHelp(){
    const area=clean(areaInput);
    const available=Math.max(0,120-noteMarker.length-Math.max(2,area.length));
    const remaining=available-clean(help).length;
    help.placeholder=examples[serviceInput.value] || 'Briefly describe what you need';
    areaInput.setCustomValidity(area.length<2?'Enter a locality or landmark.':
      area.includes(noteMarker)?'Put the help details in the optional field below.':'');
    help.setCustomValidity(remaining<0?'Shorten the note or locality to continue.':'');
    get('help-limit').textContent=remaining<0?'Shorten the note or locality by '+(-remaining)+' characters.':
      remaining+' characters left for your note. Leave out passwords and payment details.';
  }
  form.addEventListener('input',updateHelp);
  serviceInput.addEventListener('change',updateHelp);
  form.addEventListener('reset',()=>queueMicrotask(updateHelp));
  updateHelp();
  const confirmation=get('booking-confirmation');
  const signIn=get('service-sign-in');
  const login=get('service-login-link');
  login.href='/marketplace/?'+new URLSearchParams({next:'booking',service:selected})+'#sign-in';
  let session=getMarketAccount()?.token;
  let pending;
  let sending=false;
  const readiness=await ready().catch(()=>null);
  const availableServices=new Set(readiness?.services ?? []);

  function updateAvailability() {
    const service=serviceInput.value;
    signIn.hidden=Boolean(session);
    form.hidden=!session || !confirmation.hidden;
    button.disabled=!session || sending || !readiness?.accountBookings || !availableServices.has(service);
    if (!readiness?.accountBookings) feedback.textContent='Online bookings are unavailable right now. Please try again later.';
    else if (service && !availableServices.has(service)) feedback.textContent='Booking for this service is not open yet.';
    else feedback.textContent='';
  }
  function syncAccount() {
    const next=getMarketAccount()?.token;
    if (next!==session) {
      if (session) form.reset();
      pending=null;
      confirmation.hidden=true;
      session=next;
    }
    updateAvailability();
  }
  window.addEventListener('market-account-change',syncAccount);
  serviceInput.addEventListener('change',updateAvailability);
  syncAccount();

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (button.disabled) return;
    const service=serviceInput.value;
    const bookingSession=session;
    const phone=get('service-phone').value.trim();
    updateHelp();
    if(!form.reportValidity()) return;
    const note=clean(help);
    const locality=clean(areaInput)+(note?noteMarker+note:'');
    if (!pending || pending.service!==service || pending.phone!==phone || pending.locality!==locality) {
      const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte=>byte.toString(16).padStart(2,'0')).join('');
      pending={action:'create',code,service,phone,locality,session:bookingSession};
    }
    sending=true;
    serviceInput.disabled=true;
    button.disabled=true;
    feedback.textContent='Sending your request…';
    try {
      const request=pending;
      const {item}=await call(request);
      if (session!==bookingSession) return;
      get('booking-tracking-id').textContent=request.code;
      get('booking-summary').textContent=item.service+' · '+item.status;
      pending=null;
      form.reset();
      form.hidden=true;
      confirmation.hidden=false;
      get('booking-received').focus();
    } catch (error) {
      if (session===bookingSession) feedback.textContent=error instanceof TypeError || error.name==='TimeoutError'
        ? 'We could not confirm your request. Retry with the same details.' : error.message;
    } finally {
      sending=false;
      serviceInput.disabled=false;
      button.disabled=!session || !readiness?.accountBookings || !availableServices.has(serviceInput.value);
    }
  });

}

async function tracking(form,savedCode) {
  const input=get('service-code');
  const claim=get('claim-request');
  const requestAccount=await ready().catch(()=>null);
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
  if (savedCode) {
    get('earlier-request').open=true;
    lockCode(savedCode);
  }
  window.addEventListener('market-account-change',()=>{
    result.hidden=true;
    feedback.textContent='';
  });
  claim.addEventListener('click',async ()=>{
    const session=getMarketAccount()?.token;
    if (!session || !codePattern.test(input.value)) return;
    claim.disabled=true;
    try {
      await call({action:'claim',code:input.value,session});
      if (session!==getMarketAccount()?.token) return;
      await accountHistory.reload();
      if (session===getMarketAccount()?.token) {
        claim.hidden=true;
        feedback.textContent='Booking added to your requests.';
      }
    } catch (error) {
      if (session===getMarketAccount()?.token) feedback.textContent=error.message;
    } finally {
      claim.disabled=false;
    }
  });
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
    const session=getMarketAccount()?.token;
    try {
      const {item}=await call({action:'track',code,session});
      if (session!==getMarketAccount()?.token) return;
      claim.hidden=!session || !requestAccount?.accountBookings;
      lockCode(code);
      history.replaceState(history.state,'',trackingLink(code));
      get('tracking-service').textContent=item.service;
      get('tracking-status').textContent=item.status;
      get('tracking-updated').textContent='Last updated '+format.format(item.updated)+' IST';
      result.hidden=false;
      feedback.textContent='';
    } catch (error) {
      input.readOnly=wasLocked;
      if (session!==getMarketAccount()?.token) return;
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

  button.disabled=!requestAccount;
  if (button.disabled) feedback.textContent='Status lookup is temporarily unavailable.';
  else if (savedCode) await check();
}

function requestHistory() {
  const panel=get('request-account');
  const feedback=get('request-account-feedback');
  const list=get('request-account-list');
  const login=get('tracking-login');
  const more=get('request-more');
  let generation=0;
  let before=0;
  let available;

  function row(item) {
    const card=document.createElement('article');
    card.className='panel service-confirmation';
    const title=document.createElement('h3');
    title.textContent=item.service;
    const status=document.createElement('strong');
    status.className='service-status';
    status.textContent=item.status;
    const details=document.createElement('p');
    const [area,...parts]=item.locality.split(noteMarker);
    details.textContent=area+' · Updated '+format.format(item.updated)+' IST';
    const tracking=document.createElement('code');
    tracking.textContent=item.trackingId?'Tracking ID '+item.trackingId:'';
    card.append(title,status,details);
    if(parts.length){
      const note=document.createElement('p');
      note.textContent='Help needed: '+parts.join(noteMarker);
      card.append(note);
    }
    if(item.visit){
      const {name,time,charge}=item.visit;
      const visit=document.createElement('section');
      visit.className='panel tint';
      visit.style.overflowWrap='anywhere';
      const heading=document.createElement('h3');
      heading.textContent='Confirmed visit';
      visit.append(heading);
      const when=format.format(new Date(time+'+05:30'))+' IST';
      const fee=charge===0?'₹0 (no visit charge)':'₹'+charge.toLocaleString('en-IN');
      for(const [key,value] of [['Service provider',name],['Expected visit',when],['Visit charge',fee]]){
        const line=document.createElement('p');
        const label=document.createElement('strong');
        label.textContent=key+' · ';
        line.append(label,value);
        visit.append(line);
      }
      card.append(visit);
    }
    card.append(tracking);
    return card;
  }

  async function load() {
    const marker=++generation;
    const session=getMarketAccount()?.token;
    login.hidden=Boolean(session);
    more.hidden=true;
    feedback.textContent='';
    if (!session) return;
    if (!available) {
      feedback.textContent='Account tracking is temporarily unavailable.';
      return;
    }
    feedback.textContent='Loading your requests…';
    try {
      const {items,next}=await call({action:'mine',before,session});
      if (marker!==generation || session!==getMarketAccount()?.token) return;
      list.append(...items.map(row));
      feedback.textContent=list.childElementCount?'':'You haven’t booked a service yet.';
      before=next;
      more.textContent='Load older requests';
      more.hidden=next===null;
    } catch (error) {
      if (marker!==generation || session!==getMarketAccount()?.token) return;
      feedback.textContent=error instanceof TypeError || error.name==='TimeoutError'
        ? 'Could not load your requests.' : error.message;
      more.textContent='Try again';
      more.hidden=false;
    }
  }

  async function reload() {
    list.replaceChildren();
    before=0;
    await load();
  }
  more.addEventListener('click',load);
  window.addEventListener('market-account-change',reload);
  ready().then(value=>{available=value?.accountBookings;}).catch(()=>{}).finally(()=>{
    panel.hidden=false;
    reload();
  });
  return {reload};
}

const savedCode=location.hash.match(/^#track=([a-f0-9]{32})$/)?.[1];
const bookingForm=get('service-request');
const accountHistory=bookingForm?null:requestHistory();
if (bookingForm) {
  if (savedCode || location.hash==='#track') location.replace(savedCode?trackingLink(savedCode):trackingPath);
  else booking(bookingForm);
} else {
  tracking(get('service-track'),savedCode);
}
