import {encodePhoto} from './market-photos.js?v=1';
import {marketEndpoint as endpoint,getMarketAccount,setMarketAccount,marketAuth} from '/market-account.js?v=1';
const categories=['Furniture','Electronics','Appliances','Vehicles & parts','Tools & garden','Clothing','Books & study','Sports & hobbies','Other'];
const conditions=['New','Like new','Good','Fair','Needs repair'];
const statuses={pending:'Awaiting review',available:'Available',reserved:'Reserved',sold:'Sold'};
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
const stamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const content=document.querySelector('#market-content');
const feedback=document.querySelector('#market-feedback');
const legacyStorage='ujire-market-key-v1';
let returnTo='#mine';
const signInParams=new URLSearchParams(location.search);
const serviceReturn={
  booking:'/services/request/',
  requests:'/services/track/'
}[signInParams.get('next')];

function finishSignInNavigation() {
  if (typeof serviceReturn==='string') {
    const url=new URL(serviceReturn,location.origin);
    const service=signInParams.get('service');
    if (serviceReturn==='/services/request/' && service) url.searchParams.set('service',service);
    location.replace(url.href);
    return;
  }
  location.hash=returnTo==='#sign-in'?'#mine':returnTo;
}
const savedStorage='ujire-market-saved-v1';
let renderVersion=0;
let enabled=null;
let emailReady=false;
let instantPublish=false;
let filters={q:'',category:'',sort:'newest',sold:false,offset:0};
let unreadSupported=false;
let unreadVersion=0;
let lastUnreadCheck=0;
let unreadState=null;
let noticeTimer;
let pendingRead;
let readsInFlight=0;
const unreadBadge=document.querySelector('#market-unread');
const inboxLink=document.querySelector('#market-inbox-link');
const notice=document.querySelector('#market-notice');
const noticeText=document.querySelector('#market-notice-text');

function element(tag,attrs={},...children) {
  const node=document.createElement(tag);
  for (const [name,value] of Object.entries(attrs)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2),value);
    else if (value!==false && value!==null && value!==undefined) node.setAttribute(name,value===true?'':value);
  }
  node.append(...children);
  return node;
}
function button(label,fn,style='market-secondary') {
  return element('button',{type:'button',class:style,onclick:fn},label);
}
function link(label,href,style='') {
  return element('a',{href,class:style},label);
}
function select(name,options,value,firstText) {
  const choices=options.map(option=>Array.isArray(option)?option:[option,option]);
  if (firstText) choices.unshift(['',firstText]);
  const control=element('select',{name,required:!firstText},...choices.map(([key,label])=>new Option(label,key,false,key===value)));
  return control;
}
function field(label,control) {
  if (control.tagName==='SELECT') control.setAttribute('aria-label',label);
  return element('label',{},label,control);
}
function empty(title,description,...actions) {
  return element('div',{class:'market-empty panel'},element('h2',{},title),element('p',{},description),...actions);
}
function say(message='') {
  feedback.textContent=message;
}
function savedIdentity() {
  return getMarketAccount()?.token;
}
async function api(action,data={},privateAction=false) {
  const body={action,...data};
  if (privateAction) {
    body.session=savedIdentity();
    if (!body.session) throw Error('Sign in with your email to continue.');
  }
  const response=await fetch(endpoint,{
    method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const result=await response.json().catch(()=>null);
  if (response.status===401 && body.session && body.session===savedIdentity()) {
    setMarketAccount(null);
    signIn();
  }
  if (!response.ok || !result) throw Error(result?.error || 'Marketplace is temporarily unavailable.');
  return result;
}
function unreadLabel(count) {
  return count===1?'1 unread message':count+' unread messages';
}
function hideNotice() {
  clearTimeout(noticeTimer);
  notice.hidden=true;
  noticeText.textContent='';
}
function updateUnread(state,notify=false) {
  if (!Number.isSafeInteger(state?.count) || state.count<0) return;
  const previous=unreadState;
  unreadState=state;
  unreadBadge.hidden=state.count===0;
  unreadBadge.textContent=state.count>99?'99+':String(state.count);
  inboxLink.setAttribute('aria-label',state.count?'Messages, '+unreadLabel(state.count):'Messages');
  if (!state.count) hideNotice();
  else if (notify && state.latest>(previous?.latest ?? 0)) {
    hideNotice();
    notice.hidden=false;
    noticeText.textContent='You have '+unreadLabel(state.count)+'.';
    noticeTimer=setTimeout(hideNotice,10000);
  }
  if (location.hash==='#messages' && previous && previous.count!==state.count &&
      !content.contains(document.activeElement)) render();
}
async function refreshUnread() {
  if (!enabled || !unreadSupported || document.hidden || readsInFlight || Date.now()-lastUnreadCheck<1500) return;
  const key=savedIdentity();
  if (!key) return;
  lastUnreadCheck=Date.now();
  const version=++unreadVersion;
  try {
    const state=await api('unread',{session:key});
    if (version===unreadVersion && key===savedIdentity() && !document.hidden) updateUnread(state,true);
  } catch {}
}
async function markVisibleConversationRead() {
  if (document.hidden || !pendingRead || pendingRead.view!==renderVersion) return;
  const read=pendingRead;
  pendingRead=null;
  const version=++unreadVersion;
  readsInFlight++;
  try {
    const state=await api('read',{thread:read.thread,through:read.through,session:read.key});
    if (version===unreadVersion && read.key===savedIdentity()) updateUnread(state,true);
  } catch {}
  finally {
    readsInFlight--;
    if (version!==unreadVersion && !readsInFlight) refreshUnread();
  }
}
function resetUnread() {
  ++unreadVersion;
  lastUnreadCheck=0;
  pendingRead=null;
  updateUnread({count:0,latest:0});
  unreadState=null;
}
function savedIds() {
  try {
    const values=JSON.parse(localStorage.getItem(savedStorage) || '[]');
    return Array.isArray(values)?values.filter(value=>typeof value==='string').slice(0,40):[];
  } catch {
    return [];
  }
}
function saveButton(id) {
  const control=button('',()=>{
    const ids=savedIds();
    try {
      localStorage.setItem(savedStorage,JSON.stringify(ids.includes(id)?ids.filter(item=>item!==id):[id,...ids].slice(0,40)));
      sync();
    } catch {say('This browser could not save the listing.');}
  });
  function sync() {
    const saved=savedIds().includes(id);
    control.textContent=saved?'Saved':'Save';
    control.setAttribute('aria-pressed',String(saved));
  }
  sync();
  return control;
}
function photoUrl(item,position) {
  return endpoint+'/photo/'+item.id+'/'+position+'?v='+item.updated;
}
function photo(item,position=0,lazy=true) {
  return element('img',{
    src:photoUrl(item,position),alt:item.title,loading:lazy?'lazy':'eager',
    decoding:'async',referrerpolicy:'no-referrer'
  });
}
function card(item) {
  const url='#item/'+item.id;
  const visual=link('',url,'market-photo');
  visual.setAttribute('aria-label','View '+item.title);
  visual.append(item.photoCount?photo(item):element('span',{class:'market-no-photo'},item.category));
  const article=element('article',{class:'market-card'},visual,
    element('div',{class:'market-card-info'},
      element('div',{class:'market-price-line'},element('strong',{},item.price===0?'Free':currency.format(item.price)),saveButton(item.id)),
      element('h2',{},link(item.title,url)),
      element('p',{},[item.locality,item.condition].filter(Boolean).join(' · '))));
  if (item.status!=='available') article.querySelector('.market-card-info').append(element('small',{class:'market-badge'},statuses[item.status]));
  return article;
}
function results(items) {
  return element('div',{class:'market-grid'},...items.map(card));
}
async function browse(current) {
  const search=element('input',{type:'search',name:'q',placeholder:'Try bicycle, sofa or phone',maxlength:80});
  search.value=filters.q;
  const category=select('category',categories,filters.category,'All categories');
  const sort=select('sort',[['newest','Newest first'],['low','Lowest price'],['high','Highest price']],filters.sort);
  const sold=element('input',{type:'checkbox',name:'sold'});
  sold.checked=filters.sold;
  const form=element('form',{class:'market-filters'},
    field('Search listings',search),field('Category',category),field('Sort by',sort),
    element('button',{type:'submit'},'Search'),element('label',{class:'market-checkbox'},sold,' Show sold items'));
  const listings=element('div',{class:'market-results'});
  content.replaceChildren(form,listings);
  let queryVersion=0;
  async function load(offset=0) {
    const requestVersion=++queryVersion;
    filters={q:search.value,category:category.value,sort:sort.value,sold:sold.checked,offset};
    say('Loading listings…');
    try {
      const {items,next}=await api('browse',filters);
      if (current!==renderVersion || requestVersion!==queryVersion) return;
      say('');
      if (!items.length) {
        listings.replaceChildren(empty('No listings found',filters.q || filters.category
          ? 'Try a different search or category.' : 'Have something to sell in Ujire?',link('Sell an item','#sell','button')));
        return;
      }
      const pagination=element('div',{class:'market-actions'});
      if (offset) pagination.append(button('Previous page',()=>load(offset-24)));
      if (next!==null) pagination.append(button('Next page',()=>load(next)));
      listings.replaceChildren(results(items),pagination);
    } catch(error) {
      if (current===renderVersion && requestVersion===queryVersion) say(error.message);
    }
  }
  form.addEventListener('submit',event=>{event.preventDefault();load();});
  category.addEventListener('change',()=>load());
  sort.addEventListener('change',()=>load());
  sold.addEventListener('change',()=>load());
  await load(filters.offset);
}

async function saved(current) {
  const ids=savedIds();
  const {items}=ids.length?await api('saved',{ids}):{items:[]};
  if (current!==renderVersion) return;
  content.replaceChildren(items.length?results(items)
    :empty('No saved items','Save a listing while browsing to find it here later.',link('Browse listings','#browse','button')));
}

function submit(form,action,report=say) {
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const submitButton=form.querySelector('button[type="submit"]');
    if (submitButton.matches(':disabled')) return;
    const current=renderVersion;
    submitButton.disabled=true;
    try {
      report('');
      await action();
    } catch(error) {
      if (current===renderVersion) report(error.message);
    } finally {
      submitButton.disabled=false;
    }
  });
}

async function itemView(id,current) {
  const {item}=await api('detail',{id});
  if (current!==renderVersion) return;
  const gallery=element('div',{class:'market-gallery'});
  if (item.photoCount) {
    const main=photo(item,0,false);
    gallery.append(main);
    if (item.photoCount>1) {
      const thumbnails=element('div',{class:'market-thumbnails'});
      for (let index=0;index<item.photoCount;index++) {
        const thumb=button('',()=>{main.src=photoUrl(item,index);});
        thumb.setAttribute('aria-label','Show photo '+(index+1));
        thumb.append(photo(item,index));
        thumbnails.append(thumb);
      }
      gallery.append(thumbnails);
    }
  } else gallery.append(element('div',{class:'market-no-photo'},'No photo'));
  const detail=element('div',{class:'panel market-detail'},
    element('h2',{},item.title),element('p',{class:'market-item-price'},item.price===0?'Free':currency.format(item.price)),
    element('p',{},[item.locality,item.category,item.condition].join(' · ')),
    element('p',{class:'market-description'},item.description),element('p',{},'Seller: '+item.seller),
    element('div',{class:'market-actions'},element('span',{class:'market-badge'},statuses[item.status]),saveButton(id)));
  if ((item.status==='available' || item.status==='reserved') && getMarketAccount()) {
    const name=element('input',{name:'name',required:true,minlength:2,maxlength:40,autocomplete:'nickname'});
    name.value=getMarketAccount().username;
    const body=element('textarea',{name:'message',required:true,maxlength:700,rows:3,placeholder:'Hi, is this still available?'});
    const contact=element('form',{class:'market-contact'},element('h3',{},'Message seller'),
      field('Your display name',name),field('Private message',body),element('button',{type:'submit'},'Send message'));
    submit(contact,async()=>{
      const {thread}=await api('contact',{listing:id,name:name.value,body:body.value},true);
      if (renderVersion===current) location.hash='#message/'+thread;
    });
    detail.append(contact);
  }
  if ((item.status==='available' || item.status==='reserved') && !getMarketAccount()) {
    detail.append(button('Sign in to message the seller',signIn,'button'));
  }
  if (!getMarketAccount()) {
    content.replaceChildren(link('← Back to listings','#browse'),element('div',{class:'market-item'},gallery,detail));
    return;
  }
  const reasons=['Misleading listing','Prohibited item','Spam','Other concern'];
  const reason=select('reason',reasons,'','Choose a reason');
  const report=element('form',{},field('Reason',reason),element('button',{type:'submit',class:'market-secondary'},'Send report'));
  submit(report,async()=>{
    await api('report',{id,reason:reason.value},true);
    if (current===renderVersion) say('Report sent for review.');
  });
  detail.append(element('details',{class:'market-report'},element('summary',{},'Report this listing'),report));
  content.replaceChildren(link('← Back to listings','#browse'),element('div',{class:'market-item'},gallery,detail));
}

function listingForm(current,item) {
  const title=element('input',{name:'title',required:true,minlength:4,maxlength:85});
  const seller=element('input',{name:'seller',required:true,minlength:2,maxlength:40});
  const locality=element('input',{name:'locality',required:true,minlength:2,maxlength:65,placeholder:'Example: near Ujire bus stand'});
  const price=element('input',{type:'number',name:'price',min:0,max:100000000,step:1,required:true});
  const category=select('category',categories,item?.category,'Choose a category');
  category.required=true;
  const condition=select('condition',conditions,item?.condition,'Choose a condition');
  condition.required=true;
  const description=element('textarea',{name:'description',required:true,minlength:10,maxlength:1200,rows:5});
  for (const input of [title,seller,locality,price,description]) input.value=item?.[input.name] ?? '';
  const files=element('input',{type:'file',multiple:true,accept:'image/*,.heic,.heif','aria-describedby':'market-photo-help market-photo-status'});
  const photos=element('div',{class:'market-thumbnails'});
  const photoHelp=element('small',{id:'market-photo-help'},'Up to four photos, 15 MB each. JPEG, PNG, WebP and iPhone HEIC/HEIF are supported.');
  const photoStatus=element('p',{id:'market-photo-status',role:'status',class:'market-sell-feedback'});
  let selection=0;
  let prepared=Promise.resolve({images:[]});
  files.addEventListener('change',()=>{
    const selected=[...files.files];
    const currentSelection=++selection;
    photos.replaceChildren();
    photoStatus.textContent=selected.length?'Preparing photos…':'';
    prepared=(async()=>{
      if (selected.length>4) return {error:'Choose up to four photos.'};
      const images=[];
      for (const [index,file] of selected.entries()) {
        try {
          images.push(await encodePhoto(file));
        } catch (error) {
          return {error:'Photo '+(index+1)+' ('+file.name+'): '+error.message};
        }
        if (currentSelection!==selection) return {images:[]};
      }
      return {images};
    })().then(result=>{
      if (currentSelection===selection) {
        photoStatus.textContent=result.error || '';
        if (result.images) {
          photos.replaceChildren(...result.images.map((jpeg,index)=>
            element('img',{src:'data:image/jpeg;base64,'+jpeg,alt:'Selected photo '+(index+1)})));
        }
      }
      return result;
    });
  });
  const titleText=item?'Edit listing':'Sell an item';
  if (!item && getMarketAccount()) seller.value=getMarketAccount().username;
  const fields=element('fieldset',{class:'market-sell-fields',disabled:enabled!==true},
    field('Listing title',title),
    element('div',{class:'market-form-grid'},field('Category',category),field('Condition',condition),
      field('Price in rupees (0 for free)',price),field('Locality in Ujire',locality)),
    field('Description',description),field('Seller display name',seller),
    field('Photos',files),photoHelp,photoStatus,photos,
    ...(item?.photoCount?[element('p',{},'Choose new photos to replace the existing set.')]:[]),
    element('p',{},'Leave phone numbers and exact addresses out of the listing. Buyers can message you privately.'),
    element('button',{type:'submit'},instantPublish?(item?'Save changes':'Publish listing'):
      (item?'Send changes for review':'Submit listing for review')));
  const heading=element('h2',{tabindex:'-1'},titleText);
  const status=element('p',{class:'market-sell-feedback',role:'status',tabindex:'-1'});
  const form=element('form',{class:'panel market-form',id:item?null:'sell'},heading,fields,status);
  const report=message=>{status.textContent=message;};
  const id=item?.id || crypto.randomUUID();
  submit(form,async()=>{
    if (!enabled) return;
    report(item?'Saving changes…':'Preparing your listing…');
    files.disabled=true;
    try {
      const {images,error}=await prepared;
      if (error) throw Error(error);
      await api(item?'edit':'create',{
        id,revision:item?.revision,title:title.value,seller:seller.value,locality:locality.value,
        price:Number(price.value),category:category.value,condition:condition.value,description:description.value,
        photos:!item || images.length?images:undefined
      },true);
    } finally {
      files.disabled=false;
    }
    if (current===renderVersion) location.hash='#mine';
  },report);
  return form;
}

function signIn() {
  if (location.hash!=='#sign-in') {
    returnTo=location.hash || '#browse';
    location.hash='#sign-in';
  }
}

function oldAccessCode() {
  try {return localStorage.getItem(legacyStorage) || '';} catch {return '';}
}

async function linkOldAccess(recovery) {
  const session=getMarketAccount()?.token;
  if (!session) return;
  await marketAuth('auth-claim',{session,recovery});
  try {
    if (oldAccessCode()===recovery) localStorage.removeItem(legacyStorage);
  } catch {}
}

function signInForm() {
  const email=element('input',{type:'email',required:true,maxlength:254,autocomplete:'email',placeholder:'name@example.com'});
  const firstName=element('input',{required:true,maxlength:40,autocomplete:'given-name'});
  const password=element('input',{type:'password',required:true,maxlength:64,autocomplete:'current-password'});
  const code=element('input',{type:'text',required:true,inputmode:'numeric',autocomplete:'one-time-code',maxlength:6,pattern:'[0-9]{6}'});
  const revoke=element('input',{type:'checkbox'});
  const heading=element('h2',{},'Log in to Marketplace');
  const intro=element('p',{},'Use your email and password to sell items or message a seller.');
  const firstNameField=field('First name',firstName);
  const codeField=field('One-time code',code);
  const passwordLabel=element('span',{},'Password');
  const passwordField=element('label',{},passwordLabel,password);
  const revokeField=element('label',{class:'market-checkbox'},revoke,' Log out of my other devices');
  const action=element('button',{type:'submit'},'Log in');
  const note=element('p',{role:'status',class:'market-sell-feedback'});
  const change=button('Change email',()=>{challenge=null;code.value='';update();email.focus();});
  const resend=button('Resend code',()=>sendCode());
  const signup=button('Create an account',()=>setMode('signup'));
  const reset=button('Forgot password?',()=>setMode('reset'));
  const login=button('Back to log in',()=>setMode('login'));
  const actions=element('div',{class:'market-actions market-auth-actions'},action,signup,reset,login,change,resend);
  const form=element('form',{class:'panel market-form market-auth-form'},
    heading,intro,firstNameField,field('Email address',email),passwordField,codeField,revokeField,actions,note);
  let mode='login';
  let busy=false;
  let challenge=null;

  function visibility(wrapper,input,visible) {
    wrapper.hidden=!visible;
    input.disabled=!visible;
  }
  function update() {
    const loggingIn=mode==='login';
    heading.textContent=loggingIn?(typeof serviceReturn==='string'?'Log in to Namma Ujire':'Log in to Marketplace'):mode==='signup'?(typeof serviceReturn==='string'?'Create your Namma Ujire account':'Create your Marketplace account'):'Reset your password';
    intro.textContent=loggingIn?(typeof serviceReturn==='string'?'Use your email and password to book a service or track your requests.':'Use your email and password to sell items or message a seller.')
      :mode==='signup'?'Choose a password and verify your email with a one-time code. Then use your email and password to log in.'
        :'Verify your email to choose a new password.';
    visibility(firstNameField,firstName,mode==='signup' && !challenge);
    visibility(codeField,code,Boolean(challenge));
    visibility(passwordField,password,loggingIn || mode==='signup' || Boolean(challenge));
    passwordLabel.textContent=loggingIn?'Password':mode==='signup'?'Create password':'New password';
    visibility(revokeField,revoke,mode==='reset' && Boolean(challenge));
    password.autocomplete=loggingIn?'current-password':'new-password';
    password.minLength=loggingIn?1:6;
    password.placeholder=loggingIn?'':'At least 6 characters';
    email.readOnly=Boolean(challenge);
    signup.hidden=!loggingIn;
    reset.hidden=!loggingIn;
    login.hidden=loggingIn;
    change.hidden=!challenge;
    resend.hidden=!challenge;
    action.textContent=loggingIn?'Log in':!challenge?'Send verification code':mode==='signup'?'Verify and create account':'Save new password';
    for (const control of [action,signup,reset,login,change,resend]) control.disabled=busy;
  }
  function setMode(next,message='') {
    mode=next;
    challenge=null;
    code.value='';
    password.value='';
    note.textContent=message;
    update();
    email.focus();
  }
  async function sendCode() {
    if (busy || !email.reportValidity() || (mode==='signup' && !firstName.disabled && !firstName.reportValidity())) return;
    busy=true;
    update();
    note.textContent='Sending your verification code…';
    try {
      const response=await marketAuth('auth-send',{mode,email:email.value,firstName:firstName.value});
      challenge=response.challenge;
      code.value='';
      note.textContent=mode==='signup'
        ? 'Check your inbox or spam folder. Already registered? Go back to log in.'
        : 'If the address has a Marketplace account, a code will arrive in your inbox.';
    } catch(error) {note.textContent=error.message;}
    finally {
      busy=false;
      update();
      if (challenge) code.focus();
    }
  }
  async function finish(account) {
    const prior=oldAccessCode();
    setMarketAccount(account);
    if (/^[a-f0-9]{64}$/.test(prior)) {
      try {await linkOldAccess(prior);} catch {}
    }
    finishSignInNavigation();
    lastUnreadCheck=0;
    refreshUnread();
  }

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (busy) return;
    if (mode!=='login' && !challenge) {await sendCode();return;}
    busy=true;
    update();
    note.textContent=mode==='login'?'Logging in…':'Checking your code…';
    try {
      if (mode==='login') await finish(await marketAuth('auth-password',{email:email.value,password:password.value}));
      else {
        const result=await marketAuth('auth-verify',{
          email:email.value,challenge,code:code.value,password:password.value,logoutOtherSessions:revoke.checked
        });
        if (result.reset) setMode('login','Password reset. Log in with your new password.');
        else await finish(result);
      }
    } catch(error) {note.textContent=error.message;}
    finally {busy=false;update();}
  });
  update();
  return form;
}

function transferBox() {
  const input=element('input',{maxlength:64,autocomplete:'off',spellcheck:false,type:'password',required:true});
  const form=element('form',{},field('Earlier Marketplace access code',input),element('button',{type:'submit'},'Link earlier listings and messages'));
  submit(form,async()=>{
    const value=input.value.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(value)) throw Error('Enter the complete earlier access code.');
    await linkOldAccess(value);
    await render();
    say('Earlier listings and messages are now linked to your email account.');
    refreshUnread();
  });
  return element('details',{class:'panel market-recovery'},element('summary',{},'Link earlier listings and messages'),
    element('p',{},'Use your saved access code from before email sign-in. You’ll only need it once.'),form);
}

async function mine(current) {
  const {items}=await api('mine',{},true);
  if (current!==renderVersion) return;
  const rows=items.map(item=>{
    const actions=element('div',{class:'market-actions'});
    if (['pending','available','reserved'].includes(item.status)) actions.append(link('Edit','#edit/'+item.id,'market-secondary'));
    const next=item.status==='pending' && instantPublish?['available']:
      {available:['reserved','sold'],reserved:['available','sold'],sold:['available']}[item.status] || [];
    for (const status of [...next,'removed']) {
      const labels={available:item.status==='pending'?'Publish':'Mark available',reserved:'Reserve',sold:'Mark sold',removed:'Remove'};
      const control=button(labels[status],async()=>{
        if (status==='removed' && !confirm('Remove this listing from the marketplace?')) return;
        control.disabled=true;
        try {
          await api('status',{id:item.id,revision:item.revision,status},true);
          if (current===renderVersion) await render();
        } catch(error) {if (current===renderVersion) say(error.message);}
        finally {control.disabled=false;}
      });
      actions.append(control);
    }
    return element('article',{class:'panel market-listing-row'},
      element('div',{},element('h2',{},item.title),element('p',{},item.status==='pending' && instantPublish?'Ready to publish':statuses[item.status])),actions);
  });
  content.replaceChildren(
    ...(items.length?rows:[empty('No listings yet','Your items will appear here after you post them.',link('Sell an item','#sell','button'))]),
    transferBox());
}

async function inbox(current) {
  const {items}=await api('inbox',{},true);
  if (current!==renderVersion) return;
  content.replaceChildren(
    ...(items.length?items.map(item=>{
      const row=link(item.title+' · '+item.contact,'#message/'+item.id,'panel market-inbox-row');
      if (item.unread>0) {
        row.dataset.unread='true';
        row.append(element('span',{class:'market-unread'},unreadLabel(item.unread)));
      }
      return row;
    })
      :[empty('No messages yet','When you contact a seller or a buyer contacts you, the conversation will appear here.')]),
    transferBox());
}

async function conversation(id,current) {
  const {thread,messages}=await api('conversation',{thread:id},true);
  if (current!==renderVersion) return;
  const log=element('div',{class:'market-messages'},...messages.map(message=>
    element('article',{class:'market-message'+(message.side===thread.side?' market-message-own':'')},
      element('small',{},(message.side===thread.side?'You':message.side==='buyer'?'Buyer':'Seller')+' · '+stamp.format(message.created)),
      element('p',{},message.body))));
  const panel=element('div',{class:'panel market-conversation'},
    element('div',{class:'market-actions'},link('← All messages','#messages'),button('Refresh',()=>render())),
    element('h2',{},thread.title),log);
  if (thread.status!=='removed') {
    const body=element('textarea',{required:true,maxlength:700,rows:3});
    const form=element('form',{},field('Reply',body),element('button',{type:'submit'},'Send reply'));
    submit(form,async()=>{
      await api('reply',{thread:id,body:body.value},true);
      if (current===renderVersion) await render();
    });
    panel.append(form);
  } else panel.append(element('p',{},'This listing was removed. The conversation is closed.'));
  content.replaceChildren(panel);
  log.scrollTop=log.scrollHeight;
  if (unreadSupported && messages.length) {
    const through=messages.at(-1).id;
    if (Number.isSafeInteger(through)) {
      pendingRead={view:current,thread:id,through,key:savedIdentity()};
      markVisibleConversationRead();
    }
  }
}

async function render(focusSell=false) {
  const current=++renderVersion;
  const [view,id]=location.hash.slice(1).split('/');
  document.querySelector('#market-sign-in').hidden=Boolean(getMarketAccount());
  const active=['saved','mine','messages'].includes(view)?view:view==='message'?'messages':'browse';
  for (const link of document.querySelectorAll('.market-tabs a')) {
    if (link.hash==='#'+active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (view==='sign-in') {
    say('');
    if (getMarketAccount()) finishSignInNavigation();
    else if (emailReady) content.replaceChildren(signInForm());
    else content.replaceChildren(empty('Marketplace login is not available yet',
      'You can browse listings while sign-in is being set up.',link('Browse listings','#browse','button')));
    return;
  }
  if (['sell','mine','messages','message','edit'].includes(view) && !getMarketAccount()) {
    signIn();
    return;
  }
  if (view==='sell') {
    say('');
    const form=listingForm(current);
    if (enabled!==true) form.insertBefore(
      element('p',{class:'market-posting-notice',role:'status'},enabled===null
        ? 'Checking whether new listings can be submitted…'
        : 'New listings can’t be submitted right now.'),
      form.querySelector('fieldset'));
    if (enabled===false) form.append(button('Check availability',checkAvailability));
    content.replaceChildren(form);
    if (focusSell) form.querySelector('h2').focus();
    return;
  }
  if (enabled!==true) {
    say(enabled===null?'Connecting to the marketplace…':'Marketplace listings and messages are temporarily unavailable.');
    content.replaceChildren(...(enabled===false?[button('Check availability',checkAvailability)]:[]));
    return;
  }
  say('Loading…');
  content.replaceChildren();
  try {
    if (view==='saved') await saved(current);
    else if (view==='mine') await mine(current);
    else if (view==='messages') await inbox(current);
    else if (view==='item' && id) await itemView(id,current);
    else if (view==='message' && id) await conversation(id,current);
    else if (view==='edit' && id) {
      const {items}=await api('mine',{},true);
      if (current!==renderVersion) return;
      const item=items.find(item=>item.id===id);
      if (!item) throw Error('This listing is unavailable.');
      content.replaceChildren(listingForm(current,item));
    } else {await browse(current);return;}
    if (current===renderVersion) say('');
  } catch(error) {
    if (current===renderVersion) say(error.message);
  }
}

async function checkAvailability() {
  enabled=null;
  render();
  try {
    const response=await fetch(endpoint,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
    const info=await response.json();
    enabled=response.ok && info.available && info.version===1;
    unreadSupported=enabled && info.unreadMessages===true;
    emailReady=enabled && info.passwordSignIn===true;
    instantPublish=enabled && info.instantPublish===true;
  } catch {enabled=false;instantPublish=false;}
  render();
  refreshUnread();
}
window.addEventListener('hashchange',()=>render(location.hash==='#sell'));
document.querySelector('#market-notice-close').addEventListener('click',hideNotice);
notice.querySelector('a').addEventListener('click',hideNotice);
function syncVisibleMessages() {
  if (document.hidden) return;
  if (pendingRead?.view===renderVersion) markVisibleConversationRead();
  else refreshUnread();
}
document.addEventListener('visibilitychange',syncVisibleMessages);
window.addEventListener('focus',syncVisibleMessages);
window.addEventListener('market-account-change',()=>{
  resetUnread();
  if (location.hash!=='#sign-in') render();
  refreshUnread();
});
setInterval(syncVisibleMessages,60000);
checkAvailability();
