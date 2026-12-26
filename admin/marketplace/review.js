const endpoint='https://nammaujire-board.rajeshacharya65.workers.dev/marketplace';
const get=id=>document.getElementById(id);
const login=get('market-login');
const panel=get('market-admin-panel');
const queue=get('market-review');
const status=get('market-feedback');
const price=new Intl.NumberFormat('en-IN',{maximumFractionDigits:0,style:'currency',currency:'INR'});
let key='';
let version=0;
let timer;
let photos=[];
function clear() {
  for (const url of photos) URL.revokeObjectURL(url);
  photos=[];
  queue.replaceChildren();
}
function signOut(message='') {
  clearTimeout(timer);
  version++;
  key='';
  clear();
  login.hidden=false;
  panel.hidden=true;
  status.textContent=message;
}
async function api(action,fields={}) {
  clearTimeout(timer);
  timer=setTimeout(()=>signOut('Your session ended. Sign in again.'),15*60*1000);
  const response=await fetch(endpoint,{
    method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
    body:JSON.stringify({action,adminKey:key,...fields})
  });
  if (response.ok && action==='admin-photo') return response.blob();
  const data=await response.json().catch(()=>null);
  if (!response.ok || !data) throw Error(data?.error==='Not found'
    ? 'Marketplace moderation requires the updated Worker.' : data?.error || 'Marketplace unavailable.');
  return data;
}
function create(tag,text='') {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
function card(item,current) {
  const article=create('article');
  article.className='panel market-form';
  article.append(create('h2',item.title),
    create('p',item.seller+' · '+item.locality+' · '+price.format(item.price)));
  const description=create('p',item.description);
  description.className='market-description';
  article.append(description);
  if (item.reports) article.append(create('p',item.reports+' report(s) · '+item.reasons));
  const gallery=create('div');
  gallery.className='market-thumbnails';
  article.append(gallery);
  if (item.photoCount) {
    const show=create('button','Load photos ('+item.photoCount+')');
    show.className='market-secondary';
    show.onclick=async()=>{
      show.disabled=true;
      try {
        const blobs=await Promise.all(Array.from({length:item.photoCount},(_,position)=>api('admin-photo',{id:item.id,position})));
        if (current!==version) return;
        show.remove();
        for (const [index,blob] of blobs.entries()) {
          const url=URL.createObjectURL(blob);
          photos.push(url);
          const photo=create('a');
          photo.href=url;
          photo.target='_blank';
          photo.rel='noopener noreferrer';
          const image=create('img');
          image.src=url;
          image.alt='Listing photo '+(index+1);
          photo.append(image);
          gallery.append(photo);
        }
      } catch(error) {if(current===version) status.textContent=error.message;}
      finally {show.disabled=false;}
    };
    gallery.append(show);
  }
  const actions=create('div');
  actions.className='market-actions';
  const decisions=item.status==='pending'?[['approve','Approve listing'],['remove','Remove listing']]
    :[['dismiss','Dismiss reports'],['remove','Remove listing']];
  for (const [decision,label] of decisions) {
    const button=create('button',label);
    button.onclick=async()=>{
      button.disabled=true;
      try {
        await api('admin-review',{id:item.id,decision});
        if (current===version) await load('Review saved.');
      } catch(error) {if (current===version) status.textContent=error.message;}
      finally {button.disabled=false;}
    };
    actions.append(button);
  }
  article.append(actions);
  return article;
}
async function load(message='') {
  const current=++version;
  clear();
  status.textContent='Loading review queue…';
  try {
    const {items}=await api('admin-list');
    if (current!==version) return;
    login.hidden=true;
    panel.hidden=false;
    status.textContent=message || (items.length?'':'No listings need review.');
    queue.replaceChildren(...items.map(item=>card(item,current)));
  } catch(error) {
    if (current===version) signOut(error.message);
  }
}
login.addEventListener('submit',event=>{
  event.preventDefault();
  key=get('market-admin-key').value;
  get('market-admin-key').value='';
  load();
});
get('market-refresh').onclick=()=>load();
get('market-signout').onclick=()=>signOut();
window.addEventListener('pagehide',()=>signOut());
