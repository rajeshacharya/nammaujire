const main = document.querySelector('main');
const path = location.pathname.replace(/index\.html$/, '');
const params = new URLSearchParams(location.search);
const repo = 'rajeshacharya/nammaujire';
const issues = 'https://github.com/' + repo + '/issues';
const endpoint = 'https://api.github.com/repos/' + repo + '/issues';
const query = (params.get('q') || '').trim();
const contacts = [['Emergency • Police', '112'], ['Ambulance', '108'], ['Fire brigade', '101'], ['Women’s helpline', '1091'], ['Child helpline', '1098']];
const services = ['Plumber','Electrician','Auto rickshaw','Barber','Pharmacy','Hospital','Bus stand','ATM','Mobile repair','Petrol pump','Restaurant','Grocery store'];
const categories = ['education','temples','nature','historical','nature'];
const escapeText = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const date = value => new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
const matches = text => !query || query.toLowerCase().split(/\s+/).some(word => text.toLowerCase().includes(word));
const encode = encodeURIComponent;
const localNews = '/news.json';
const liveNews = 'https://raw.githubusercontent.com/' + repo + '/main/community/news.json';
const types = {'education':'Education','temples':'Temples','nature':'Nature','historical':'History'};
const icons = [
'M3 5h18v14H3z M7 9h4v4H7z M15 9h2 M15 13h2 M7 16h10',
'M3 4h18v13H9l-6 4z M7 9h10 M7 13h6',
'M14 6a5 5 0 0 0-6 6l-5 5 4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4z',
'M7 3H3v4c0 7 7 14 14 14h4v-5l-5-2-2 2a16 16 0 0 1-6-6l2-2z'
];
function shortcuts() {
  const links = [['daily','Local news','ಕನ್ನಡ ಸುದ್ದಿ'],['community','Ask Ujire','Local answers'],['services','Services','Find nearby'],['contacts','Emergency','Tap to call']];
  return '<div class="shortcuts">' + links.map(([route,title,note],i) =>
    `<a class="tile" href="/${route}/"><span class="icon"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[i]}"/></svg></span><span>${title}<small>${note}</small></span></a>`).join('') + '</div>';
}
function search() {
  return `<form class="search" action="/ask/"><input name="q" type="search" aria-label="Search Ujire" placeholder="Try plumber, temple, bus…" value="${escapeText(query)}"><button>Search</button></form>`;
}
function calls(list) {
  return list.map(([title,number]) => `<a class="story row" href="tel:${number}">${title} <b>☎ ${number}</b></a>`).join('');
}
function serviceCards(list) {
  return list.map(name => `<div class="panel"><h3>${name}</h3><a class="more" href="https://www.google.com/maps/search/?api=1&query=${encode(name+' near Ujire Karnataka')}">Find on Maps ↗</a><br><a href="/community/?topic=${encode(name)}#ask">Ask for a recommendation →</a></div>`).join('');
}
async function json(url) {
  const response = await fetch(url,{signal:AbortSignal.timeout(9000)});
  if (!response.ok) throw Error('Unavailable');
  return response.json();
}
function renderNews(data,limit) {
  const publishers = {'Suddi Udaya':'suddiudaya.com','Suddi Bidugade':'belthangady.suddinews.com'};
  const stories = [];
  for (const [source,host] of Object.entries(publishers)) {
    for (const item of data[source]?.items || []) {
      if (item.url.startsWith('https://'+host+'/') && matches(item.title+' '+source)) stories.push({...item,source});
    }
  }
  stories.sort((a,b)=>b.date.localeCompare(a.date));
  const selected = params.get('source');
  const visible = stories.filter(item=>!selected || selected===item.source).slice(0,limit);
  document.querySelector('#news').innerHTML = visible.map(item=>
    `<a class="story" target="_blank" rel="noopener noreferrer" href="${escapeText(item.url)}"><small><span class="source">${item.source}</span>${date(item.date)} ↗</small><strong lang="kn">${escapeText(item.title)}</strong></a>`).join('') || 'No matching stories.';
  const stamp = document.querySelector('#checked');
  if (stamp) stamp.textContent = Object.entries(data).map(([name,value])=>name+' checked '+date(value.checked)).join(' · ');
}
async function news(limit=20) {
  try { renderNews(await json(localNews),limit); } catch {}
  try { renderNews(await json(liveNews),limit); } catch {
    document.querySelector('#news').insertAdjacentHTML('beforeend','<small>Live refresh unavailable. Showing saved links where available.</small>');
  }
}
function placeCards(places,category,limit=5) {
  return places.map(([name,description],i)=>{
    if (category && categories[i]!==category || !matches(name+' '+description+' '+categories[i])) return '';
    return `<a class="card" href="/locations/${i+1}/"><img loading="lazy" src="/images/${i+1}.jpg" alt="${escapeText(name)}"><div class="pad"><span class="source">${types[categories[i]]}</span><h3>${escapeText(name)}</h3><span class="more">View place →</span></div></a>`;
  }).filter(Boolean).slice(0,limit).join('');
}
const boardLink = issues+'?q=is%3Aissue+%22%5BUjire%5D%22+in%3Atitle';
function askForm() {
  const topic = params.get('topic');
  const prompt = topic ? 'Can anyone recommend a '+topic.toLowerCase()+' in Ujire?' : query;
  return `<form class="panel tint" id="ask"><h2>Ask your neighbours</h2>
  <p>Questions and replies are public. Share business contacts with permission and keep personal details private.</p>
  <label>Question<input required maxlength="175" name="title" value="${escapeText(prompt)}" placeholder="Can anyone recommend a plumber?"></label>
  <label>Details (optional)<textarea maxlength="450" name="details" placeholder="Which area? What do you need?"></textarea></label>
  <button>Continue to GitHub ↗</button><small>Sign in free to publish, reply or vote. Keep the [Ujire] tag in the title.</small></form>`;
}
function votes(entry,url) {
  return `<div class="actions"><a href="${url}">Reply ↗</a><a aria-label="Like on GitHub" href="${url}">👍 ${Number(entry.reactions?.['+1']||0)}</a><a aria-label="Dislike on GitHub" href="${url}">👎 ${Number(entry.reactions?.['-1']||0)}</a></div>`;
}
async function board(limit=30) {
  const target = document.querySelector('#questions');
  const form = document.querySelector('#ask');
  if (form) form.onsubmit = event=>{
    event.preventDefault();
    const values = new FormData(form);
    const title = values.get('title').trim();
    if (!title) return form.elements.title.focus();
    location.href = issues+'/new?'+new URLSearchParams({title:'[Ujire] '+title,body:values.get('details').trim()});
  };
  try {
    const all = await json(endpoint+'?state=all&per_page=100&sort=updated');
    const questions = all.filter(q=>!q.pull_request && !q.locked && /^\[Ujire\]/i.test(q.title) && matches(q.title+' '+q.body)).slice(0,limit);
    target.textContent = questions.length ? '' : 'No questions here yet. Start a conversation about Ujire.';
    for (const q of questions) {
      const url = issues+'/'+Number(q.number);
      const article = document.createElement('article');
      article.className = 'thread';
      article.innerHTML = `<small>${escapeText(q.user.login)} · ${date(q.created_at)}</small><h3><a href="${url}">${escapeText(q.title.slice(7))}</a></h3><p>${escapeText(q.body?.slice(0,600))}</p>${votes(q,url)}`;
      target.append(article);
      if (!q.comments) continue;
      const button = document.createElement('button');
      button.textContent = 'Show replies ('+q.comments+')';
      article.append(button);
      button.onclick = async ()=>{
        button.disabled = true;
        try {
          const replies = await json(endpoint+'/'+q.number+'/comments?per_page=100');
          button.remove();
          for (const reply of replies) {
            article.insertAdjacentHTML('beforeend',`<div class="reply"><small>${escapeText(reply.user.login)} · ${date(reply.created_at)}</small><p>${escapeText(reply.body.slice(0,900))}</p>${votes(reply,url+'#issuecomment-'+Number(reply.id))}</div>`);
          }
          article.insertAdjacentHTML('beforeend','<a class="more" href="'+url+'">Full discussion ↗</a>');
        } catch { button.replaceWith('Open the question on GitHub to read replies.'); }
      };
    }
  } catch { target.innerHTML = '<a href="'+boardLink+'">Read the questions on GitHub ↗</a>'; }
}
const newsPanel = '<div class="panel" id="news">Loading headlines…</div>';
const questions = '<div id="questions">Loading questions…</div>';
const explore = '<div class="row"><h2>Explore Ujire</h2><a href="/locations/">All places →</a></div>';
const ask = '<div class="panel tint"><h2>Ask Ujire</h2><p>Need a plumber’s number or advice on getting around? Ask people who live here.</p><a class="button" href="/community/#ask">＋ Ask a question</a></div>';
async function start() {
  const area = path.split('/')[1];
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.pathname==='/'+(area?area+'/':'')));
  if (area==='daily') {
    const links = ['All','Suddi Bidugade','Suddi Udaya'].map(name=>{
      const source = params.get('source') || 'All';
      return `<a class="${name===source?'selected':''}" href="/daily/${name==='All'?'':'?source='+encode(name)}">${name}</a>`;
    });
    main.innerHTML = `<h1>Belthangady news</h1><p>Kannada headlines updated every Monday. Open a story to read it at the source.</p><small id="checked"></small><div class="chips">${links.join('')}</div>${newsPanel}`;
    news();
  } else if (area==='community') {
    main.innerHTML = `<h1>Community questions</h1><p>Open a question or reply on GitHub and use the smiley menu to vote 👍 or 👎.</p><div class="split"><div class="panel">${questions}<div class="gap"><a class="more" href="${boardLink}">Browse all on GitHub ↗</a></div></div>${askForm()}</div>`;
    board();
  } else if (area==='contacts') {
    main.innerHTML = '<h1>Emergency numbers</h1><p>Tap a number to open your phone dialler.</p><div class="panel">'+calls(contacts)+'</div>';
  } else if (area==='services') {
    main.innerHTML = '<h1>Local services</h1><p>Browse nearby businesses on Google Maps or ask neighbours for a recommendation.</p><div class="grid">'+serviceCards(services)+'</div>';
  } else if (area==='locations') {
    const id = path.split('/')[2];
    const places = await json('/places.json');
    if (Number(id)>0 && places[Number(id)-1]) {
      const [name,description,url] = places[Number(id)-1];
      main.innerHTML = `<a href="/locations/">← Explore Ujire</a><img class="cover" src="/images/${Number(id)}.jpg" alt="${escapeText(name)}"><h1>${escapeText(name)}</h1><p>${escapeText(description)}</p><a class="button" href="${escapeText(url)}">Directions on Google Maps ↗</a>`;
    } else {
      const links = Object.entries({'':'All places',...types}).map(([key,name])=>`<a class="${key===id?'selected':''}" href="/locations/${key?key+'/':''}">${name}</a>`);
      main.innerHTML = `<h1>Explore Ujire</h1><div class="chips">${links.join('')}</div><div class="grid">${placeCards(places,id)}</div>`;
    }
  } else if (area==='ask') {
    const found = serviceCards(services.filter(matches));
    const numbers = calls(contacts.filter(pair=>matches(pair.join(' '))));
    const places = placeCards(await json('/places.json'));
    main.innerHTML = `<h1>Search Ujire</h1>${search()}
    ${found?'<section class="grid">'+found+'</section>':''}
    ${numbers?'<section class="panel">'+numbers+'</section>':''}
    ${places?'<section class="grid">'+places+'</section>':''}
    <section class="split"><div><h2>Questions</h2>${questions}<h2 class="gap">News</h2>${newsPanel}</div>${askForm()}</section>`;
    board();
    news(5);
  } else {
    main.innerHTML = `<div class="hero"><span class="eyebrow">ನಮ್ಮ ಉಜಿರೆ &nbsp; / &nbsp; Dakshina Kannada</span>
    <h1>Namma Ujire</h1><p>Find local services, catch up on news and ask your neighbours.</p>${search()}</div>
    ${shortcuts()}
    <div class="split"><div><div class="row"><h2>Local news</h2><a href="/daily/">All headlines →</a></div>${newsPanel}</div>
    <div>${ask}<section><div class="row"><h2>Quick calls</h2><a href="/contacts/">All numbers →</a></div><div class="panel">${calls(contacts.slice(0,3))}</div></section></div></div>
    <section>${explore}<div class="grid" id="places"></div></section>`;
    news(4);
    document.querySelector('#places').innerHTML = placeCards(await json('/places.json'),'',3);
  }
  document.title = main.querySelector('h1').textContent + (area?' · Namma Ujire':' · Your town guide');
  if (location.hash==='#ask') document.querySelector('#ask')?.scrollIntoView();
}
start().catch(()=>{ main.innerHTML='<h1>Couldn’t load this page</h1><a href="/">Return home</a>'; });

