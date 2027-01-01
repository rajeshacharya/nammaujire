import {adminRequest,endAdminSession,hasAdminSession,startAdminSession} from './session.js?v=1';

'use strict';
if(location.protocol!=='https:') {
  document.querySelector('#login').hidden=true;
  location.replace('https://nammaujire.com/admin/');
} else {
  const $=id=>document.getElementById(id);
  let offset=0,version=0;
  let requestPages=[0], nextRequestPage=null;
  let requestCode='';
  const requestStatuses=['Pending','In progress','On hold','Completed'];
  function showSignedOut(message=''){
    version++;
    offset=0;
    $('posts').replaceChildren();
    clearStats();
    switchTab('moderate');
    requestPages=[0];
    requestCode='';
    $('request-code').value='';
    $('request-filter').value='All';
    $('key').value='';
    $('panel').hidden=true;
    $('login').hidden=false;
    $('status').textContent=message;
  }
  const request=(action,fields,route='board')=>adminRequest(route,action,fields);
  function card(item){
    const article=document.createElement('article');
    article.className='panel';
    const label=/^[a-f0-9]{36}$/.test(item.id) && item.body.match(/^\[By ([^\]\r\n]{1,40})\](?:\n|$)/);
    const kind=item.parent?'Reply':'Question';
    function line(tag,value){
      const el=document.createElement(tag);
      el.textContent=value;
      article.append(el);
      return el;
    }
    line('small',kind+' · '+(label?label[1]:'Guest')+' · '+new Date(item.created).toLocaleString('en-IN'));
    line('h3',item.parent?'Re: '+(item.question||'Deleted question'):item.title);
    const body=label?item.body.slice(label[0].length):item.body;
    if(body) line('p',body);
    const button=line('button','Delete '+kind.toLowerCase());
    button.onclick=async()=>{
      const warning=item.parent?'Delete this reply permanently?':'Delete this question permanently? Existing replies will remain.';
      if(!confirm(warning+'\n\n'+(item.parent?body:item.title).slice(0,150))) return;
      const current=++version;
      button.disabled=true;
      try{
        const result=await request('admin-delete',{id:item.id});
        if(current!==version)return;
        if(!result.saved)throw Error('Deletion not confirmed.');
        await load(offset);
      }catch(e){if(current===version)$('status').textContent=e.message;}
      finally {button.disabled=false;}
    };
    return article;
  }
  async function load(start){
    const current=++version;
    $('status').textContent='Loading…';
    try{
      const data=await request('admin-list',{offset:start});
      if(current!==version)return;
      if(!data.items.length && start>0)return load(start-25);
      offset=start;
      $('login').hidden=true;
      $('panel').hidden=false;
      $('status').textContent=data.items.length?'':'No posts yet.';
      $('posts').replaceChildren(...data.items.map(card));
      $('prev').disabled=!start;
      $('next').disabled=!data.more;
      $('number').textContent='Page '+(1+start/25);
    }catch(e){if(current===version)$('status').textContent=e.message;}
  }
  $('login').onsubmit=async e=>{
    e.preventDefault();
    const button=$('login').querySelector('button');
    if (button.disabled) return;
    const key=$('key').value;
    $('key').value='';
    button.disabled=true;
    $('status').textContent='Signing in…';
    try {
      await startAdminSession(key);
      await load(0);
    } catch (error) {
      $('status').textContent=error.message;
    } finally {
      button.disabled=false;
    }
  };
  function switchTab(tab){
    const sections={moderate:'moderation','service-requests':'service-queue',traffic:'analytics'};
    for (const [button,section] of Object.entries(sections)) {
      $(section).hidden=button!==tab;
      $(button).setAttribute('aria-pressed',String(button===tab));
    }
    if (tab!=='service-requests') $('request-cards').replaceChildren();
  }
  function resetRequestPages(){
    requestPages=[0];
    return loadRequests();
  }
  function requestCard(item){
    const article=document.createElement('article');
    article.className='panel';
    const heading=document.createElement('h3');
    const [area,...parts]=item.locality.split(' | Help: ');
    heading.textContent='Request #'+item.id+' · '+(item.service ?? 'Plumber')+' · '+area;
    const phone=document.createElement('a');
    phone.href='tel:'+item.phone;
    phone.textContent='Call '+item.phone;
    const contact=document.createElement('div');
    contact.className='request-contact';
    const tracking=document.createElement('span');
    tracking.append('Tracking ID ');
    const code=document.createElement('code');
    code.textContent=item.trackingId ?? 'Unavailable';
    tracking.append(code);
    contact.append(phone,tracking);
    const date=document.createElement('p');
    date.textContent='Received '+new Date(item.created).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
    const form=document.createElement('form');
    const label=document.createElement('label');
    label.textContent='Status ';
    const select=document.createElement('select');
    for (const status of requestStatuses) select.add(new Option(status,status));
    select.value=item.status;
    label.append(select);
    const button=document.createElement('button');
    const visit=document.createElement('fieldset');
    visit.className='visit-editor';
    visit.hidden=!Object.hasOwn(item,'visit');
    visit.innerHTML=`<legend>Confirmed visit</legend>
      <label>Technician or provider name<input name="provider" autocomplete="off" maxlength="80"></label>
      <label>Expected visit (IST)<input type="datetime-local" name="visitTime" min="2000-01-01T00:00" max="2099-12-31T23:59"></label>
      <label>Visit charge (₹)<input type="number" name="charge" min="0" max="99999999" step="1" inputmode="numeric" placeholder="0 if free"></label>
      <small>Save all three details after confirmation. The customer will see them in My Requests.</small>`;
    const [provider,time,charge]=visit.querySelectorAll('input');
    provider.value=item.visit?.name??'';
    time.value=item.visit?.time??'';
    charge.value=item.visit?.charge??'';
    function values(){
      return provider.value || time.value || charge.value
        ? {name:provider.value.trim(),time:time.value,charge:charge.valueAsNumber} : null;
    }
    const visitChanged=()=>JSON.stringify(values())!==JSON.stringify(item.visit??null);
    function updateButton(){
      const filled=!!values();
      for (const field of [provider,time,charge]) field.required=filled;
      provider.setCustomValidity(filled && !provider.value.trim()?'Enter the provider name.':'');
      button.disabled=!visitChanged() && select.value===item.status;
      button.textContent=visitChanged()?(filled?'Save visit details':'Remove visit details'):'Save status';
    }
    form.oninput=updateButton;
    form.onchange=updateButton;
    form.append(visit,label,button);
    updateButton();
    article.append(heading);
    if(parts.length){
      const note=document.createElement('p');
      note.textContent='Help needed: '+parts.join(' | Help: ');
      note.style.overflowWrap='anywhere';
      article.append(note);
    }
    article.append(contact,date,form);
    form.onsubmit=async event=>{
      event.preventDefault();
      const current=version;
      button.disabled=true;
      select.disabled=true;
      visit.disabled=true;
      const fields={id:item.id,revision:item.revision,status:select.value};
      const changed=visitChanged();
      if (changed) fields.visit=values();
      try {
        await request('update',fields,'service-requests');
        if (current===version) await loadRequests(changed?(fields.visit?'Visit details saved.':'Visit details removed.'):'Status saved.');
      } catch (error) {
        if (current===version) $('status').textContent=error.message;
      } finally {
        select.disabled=false;
        visit.disabled=false;
        updateButton();
      }
    };
    return article;
  }
  async function loadRequests(message=''){
    const current=++version;
    switchTab('service-requests');
    $('request-cards').replaceChildren();
    $('request-prev').disabled=true;
    $('request-next').disabled=true;
    $('status').textContent='Loading service requests…';
    try {
      const data=await request('list',{
        status:$('request-filter').value,before:requestPages.at(-1),code:requestCode
      },'service-requests');
      if (current!==version) return;
      if (requestCode && !data.trackingLookup) {
        $('status').textContent='Tracking ID search is unavailable until the Worker is updated.';
        return;
      }
      nextRequestPage=data.next;
      $('request-prev').disabled=requestPages.length===1;
      $('request-next').disabled=!data.next;
      $('request-cards').replaceChildren(...data.items.map(requestCard));
      $('status').textContent=message || (data.items.length?'':'No service requests match this status.');
    } catch (error) {
      if (current===version) $('status').textContent=error.message==='Not found'
        ? 'Service requests will be available after the Cloudflare Worker is updated.' : error.message;
    }
  }
  function clearStats(){
    for(const id of ['usage','locations','recent','sessions','views']) $(id).replaceChildren();
  }
  function table(id,columns,rows){
    if(!rows.length){$(id).textContent='No visits recorded for this period.';return;}
    const t=document.createElement('table');
    const heading=t.createTHead().insertRow();
    for(const col of columns){
      const th=document.createElement('th'); th.textContent=col;heading.append(th);
    }
    const body=t.createTBody();
    for(const row of rows){
      const tr=body.insertRow();
      for(const value of row){
        const cell=tr.insertCell();
        cell.textContent=value;
      }
    }
    $(id).replaceChildren(t);
  }
  const where=row=>[row.city,row.region,row.country].filter(Boolean).join(', ')||'Unknown';
  async function stats(){
    const current=++version;
    switchTab('traffic');
    clearStats();
    $('status').textContent='Loading visits…';
    try {
      const data=await request('admin-stats',{days:Number($('period').value)});
      if(current!==version)return;
      $('status').textContent='';
      $('sessions').textContent=data.totals.sessions;
      $('views').textContent=data.totals.views;
      table('locations',['City, state, country','Sessions','Views'],data.locations.map(r=>[where(r),r.sessions,r.views]));
      const stamp=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
      const places=await fetch('/explore.json').then(r=>r.json()).catch(()=>[]);
      if(current!==version)return;
      const names=new Map(places.map(p=>['Explore/'+p.id,p.name]));
      const pageName=path=>names.get(path)||path.replace('Explore/','Explore · ');
      if(!data.usage){
        $('usage').textContent='Activity tracking requires the updated Cloudflare Worker.';
      }else{
        table('usage',['Page','Feature','Count'],data.usage.map(r=>[pageName(r.page),r.action,r.hits]));

      }
      table('recent',['Tab / IST','Location','Last page','Views'],data.recent.map(r=>['#'+r.label+' · '+stamp.format(r.seen),where(r),r.section,r.views]));
    } catch(e){
      if(current===version)$('status').textContent='Visitor analytics unavailable. Check Worker deployment or sign in again.';
    }
  }
  $('traffic').onclick=stats;
  $('period').onchange=stats;
  $('updateStats').onclick=stats;
  $('moderate').onclick=()=>{switchTab('moderate');clearStats();load(offset);};
  $('service-requests').onclick=resetRequestPages;
  $('request-lookup').onsubmit=event=>{
    event.preventDefault();
    const code=$('request-code').value.trim().toLowerCase().replace(/[\s-]/g,'');
    if (!/^[a-f0-9]{32}$/.test(code)) {
      $('status').textContent='Enter the tracking ID from the booking.';
      return;
    }
    requestCode=code;
    $('request-filter').value='All';
    resetRequestPages();
  };
  $('request-lookup').onreset=()=>{
    requestCode='';
    resetRequestPages();
  };
  $('request-filter').onchange=resetRequestPages;
  $('request-refresh').onclick=()=>loadRequests();
  $('request-prev').onclick=()=>{requestPages.pop();return loadRequests();};
  $('request-next').onclick=()=>{requestPages.push(nextRequestPage);return loadRequests();};
  $('logout').onclick=async ()=>{
    $('logout').disabled=true;
    try {await endAdminSession();}
    catch (error) {$('status').textContent=error.message;}
    finally {$('logout').disabled=false;}
  };
  $('refresh').onclick=()=>load(offset);
  $('prev').onclick=()=>load(offset-25);
  $('next').onclick=()=>load(offset+25);
  window.addEventListener('admin-session-change',event=>{
    if (hasAdminSession()) load(0);
    else showSignedOut(event.detail);
  });
  if (hasAdminSession()) load(0);
}
