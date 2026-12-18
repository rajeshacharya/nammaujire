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
  $('logout').onclick=()=>logout();
  $('refresh').onclick=()=>load(offset);
  $('prev').onclick=()=>load(offset-25);
  $('next').onclick=()=>load(offset+25);
}
