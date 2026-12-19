'use strict';
if(location.protocol!=='https:') {
  document.querySelector('#login').hidden=true;
  location.replace('https://nammaujire.com/admin/');
} else {
  const $=id=>document.getElementById(id);
  let key='',offset=0,timer,version=0;
  function logout(message=''){
    clearTimeout(timer);
    version++;
    key='';
    offset=0;
    $('posts').replaceChildren();
    clearStats();
    switchTab(false);
    $('key').value='';
    $('panel').hidden=true;
    $('login').hidden=false;
    $('status').textContent=message;
  }
  window.addEventListener('pagehide',()=>logout());
  async function request(action,fields){
    clearTimeout(timer);
    timer=setTimeout(()=>logout('Session expired. Sign in again.'),15*60*1000);
    const response=await fetch('https://nammaujire-board.rajeshacharya65.workers.dev/board',{
      method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',credentials:'omit',
      body:JSON.stringify({action,adminKey:key,...fields}),signal:AbortSignal.timeout(15000)
    });
    const data=await response.json();
    if(!response.ok) throw Error(data.error||'Request failed.');
    return data;
  }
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
      }catch(e){if(current===version)logout(e.message);}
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
    }catch(e){if(current===version)logout(e.message);}
  }
  $('login').onsubmit=e=>{
    e.preventDefault();
    key=$('key').value;
    $('key').value='';
    load(0);
  };
  function switchTab(stats){
    $('analytics').hidden=!stats;
    $('moderation').hidden=stats;
    $('traffic').setAttribute('aria-pressed',String(stats));
    $('moderate').setAttribute('aria-pressed',String(!stats));
  }
  function clearStats(){
    $('filterEvents').oninput=null;
    $('filterEvents').value='';
    for(const id of ['events','usage','locations','recent','sessions','views']) $(id).replaceChildren();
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
    switchTab(true);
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
        const rows=data.activity.map(r=>[r.ip+' · #'+r.label,where(r)+' · '+stamp.format(r.seen),pageName(r.page)+' · '+r.action]);
        const draw=()=>table('events',['IP / tab','Location / IST','Page / action'],rows.filter(row=>
          row.join(' ').toLowerCase().includes($('filterEvents').value.trim().toLowerCase())));
        $('filterEvents').oninput=draw;
        draw();
      }
      table('recent',['Tab / IST','Location','Last page','Views'],data.recent.map(r=>['#'+r.label+' · '+stamp.format(r.seen),where(r),r.section,r.views]));
    } catch(e){
      if(current===version)$('status').textContent='Visitor analytics unavailable. Check Worker deployment or sign in again.';
    }
  }
  $('traffic').onclick=stats;
  $('period').onchange=stats;
  $('updateStats').onclick=stats;
  $('moderate').onclick=()=>{switchTab(false);clearStats();load(offset);};
  $('logout').onclick=()=>logout();
  $('refresh').onclick=()=>load(offset);
  $('prev').onclick=()=>load(offset-25);
  $('next').onclick=()=>load(offset+25);
}
