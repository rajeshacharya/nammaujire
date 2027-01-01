if (location.protocol==='http:' && location.hostname==='nammaujire.com' && ['/community/','/ask/'].includes(location.pathname)) {
  location.replace('https://nammaujire.com'+location.pathname+location.search+location.hash);
}
const main = document.querySelector('main');
const path = location.pathname.replace(/index\.html$/, '');
const params = new URLSearchParams(location.search);
const repo = 'rajeshacharya/nammaujire';
const query = (params.get('q') || '').trim();
const contacts = [['Emergency • Police', '112'], ['Ambulance', '108'], ['Fire brigade', '101'], ['Women’s helpline', '1091'], ['Child helpline', '1098']];
const services = [
  ['Plumber','Leaking taps, pipes and fittings', '🚰'],
  ['Electrician','Lights, switches and wiring', '⚡'],
  ['Auto Rickshaw','Local pickups and drop-offs', '🛺'],
  ['Barber','Haircuts and beard trims', '✂️'],
  ['Aluminium Cupboards & Fabrication','Cabinets, frames and fittings', '<svg width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="3" width="22" height="24" rx="2" fill="#9aaabc" fill-opacity=".28"/><path d="M16 3v24M13 13v4m6-4v4M8 27v2m16-2v2"/></svg>'],
  ['Plywood Cupboards & Carpentry','Cupboards, shelves and woodwork', '🪚'],
  ['Inverter and Battery Service','Backup power and battery checks', '🔋'],
  ['AC Service','AC cleaning, servicing and repairs', '❄️'],
  ['Appliance Repair','Help with household appliances', '🛠️']
];
const escapeText = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const date = value => new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
const matches = text => !query || query.toLowerCase().split(/\s+/).some(word => text.toLowerCase().includes(word));
const encode = encodeURIComponent;
const localNews = '/news.json?v=ujire-archive1';
const liveNews = 'https://raw.githubusercontent.com/' + repo + '/main/community/news.json';
const paths = {
  home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
  news:'M5 5H2v14a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2V3H6v16a2 2 0 0 1-2 2M10 7h7v5h-7zM10 16h7',
  chat:'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2zM7 9h10M7 13h6',
  service:'M3 7h18v13H3zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 11q9 5 18 0M12 12v3',
  market:'M4 9h16l1 11H3L4 9zM8 9V7a4 4 0 0 1 8 0v2',
  phone:'M6 3H4a2 2 0 0 0-2 2c1 9 8 16 17 17a2 2 0 0 0 2-2v-4l-5-2-2 2a16 16 0 0 1-6-6l2-2-2-5z',
  explore:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM16 8l-2.5 5.5L8 16l2.5-5.5z',
  search:'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 0 1 15 0zM16 16l5 5',
  next:'M4 12h16m-7-7 7 7-7 7',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0zM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0z'
};
function icon(key) {
  return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[key]}"/></svg>`;
}
function shortcuts() {
  const links = [
    ['daily','news','Ujire news','ಕನ್ನಡ ಸುದ್ದಿ'],
    ['services','service','Local services','Find help nearby'],
    ['community','chat','Community','Ask & answer'],
    ['contacts','phone','Emergency','Tap to call']
  ];
  return '<div class="shortcuts">' + links.map(([route,key,title,note]) =>
    `<a class="tile" href="/${route}/"><span class="icon">${icon(key)}</span><span>${title}<small>${note}</small></span>${icon('next')}</a>`).join('') + '</div>';
}
function search() {
  return `<form class="search" role="search" action="/ask/">${icon('search')}<input name="q" type="search" aria-label="Search Ujire" placeholder="Search places, services, news…" value="${escapeText(query)}"><button>Search</button></form>`;
}

function calls(list) {
  return list.map(([title,number]) => `<a class="story row" href="tel:${number}">${title} <b>${number} ${icon("phone")}</b></a>`).join('');
}
function serviceRequestIntro() {
  return `<div class="service-request-intro">
    <p>Select a service to book. Our team will call to help arrange it.</p>
    <a class="service-track-link" href="/services/track/">Track a request →</a>
  </div>`;
}
function serviceCards(list) {
  return list.map(([name,description,symbol]) => `<a class="panel service" href="/services/request/?service=${encode(name)}">
    <span class="service-symbol" aria-hidden="true">${symbol}</span>
    <div class="service-copy"><h2>${escapeText(name)}</h2><p>${escapeText(description)}</p></div>
    <span class="service-card-arrow" aria-hidden="true">→</span>
  </a>`).join('');
}
async function json(url) {
  const response = await fetch(url,{signal:AbortSignal.timeout(9000)});
  if (!response.ok) throw Error('Unavailable');
  return response.json();
}

function newsStories(feeds) {
  const publishers = {'Udayavani':'udayavani.com','Vijaya Karnataka':'vijaykarnataka.com','Vijayavani':'www.vijayavani.net','Suddi Udaya':'suddiudaya.com','Suddi Bidugade':'belthangady.suddinews.com'};
  const byUrl=new Map();
  for (const data of feeds) {
    for (const [source,host] of Object.entries(publishers)) {
      for (const item of data[source]?.items || []) {
        if (item.location==='Ujire' && typeof item.title==='string' &&
            item.url?.startsWith('https://'+host+'/') && Number.isFinite(Date.parse(item.date)) &&
            matches(item.title+' '+source+' Ujire ಉಜಿರೆ')) {
          byUrl.set(item.url,{...item,source});
        }
      }
    }
  }
  const seen=new Set();
  return [...byUrl.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).filter(item=>{
    const key=item.title.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu,'').toLowerCase();
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderNews(target,stories) {
  target.innerHTML=stories.map(item=>
    `<a class="story" target="_blank" rel="noopener noreferrer" href="${escapeText(item.url)}"><small><span class="source">${item.source}</span>${date(item.date)} <span class="out">↗</span></small><strong lang="kn">${escapeText(item.title)}</strong></a>`).join('') || 'No matching stories.';
}

async function news(limit=20,paginate=false) {
  const target=document.querySelector('#news');
  const results=await Promise.allSettled([json(localNews),json(liveNews)]);
  const feeds=results.filter(result=>result.status==='fulfilled').map(result=>result.value);
  if (!feeds.length) {
    target.textContent='Could not load the headlines. Refresh to try again.';
    return;
  }
  const stories=newsStories(feeds);
  if (!paginate) {
    renderNews(target,stories.slice(0,limit));
    return;
  }
  const controls=document.querySelector('#news-pages');
  const pageCount=Math.max(1,Math.ceil(stories.length/limit));
  const pageUrl=page=>page===1?'/daily/':'/daily/?page='+page;
  function showPage() {
    const requested=Number(new URLSearchParams(location.search).get('page'));
    const page=Number.isSafeInteger(requested) && requested>0?Math.min(requested,pageCount):1;
    renderNews(target,stories.slice((page-1)*limit,page*limit));
    controls.hidden=pageCount===1;
    if (controls.hidden) return;
    controls.innerHTML=`${page>1?`<a href="${pageUrl(page-1)}">← Previous</a>`:'<span></span>'}
      <span aria-live="polite">Page ${page} of ${pageCount}</span>
      ${page<pageCount?`<a href="${pageUrl(page+1)}">Next →</a>`:'<span></span>'}`;
  }
  controls.addEventListener('click',event=>{
    const link=event.target.closest('a');
    if (!link || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState(null,'',link.href);
    showPage();
    target.focus();
  });
  window.addEventListener('popstate',showPage);
  showPage();
}
const types = {
  food:'Hotels & restaurants', nature:'Hills & trails', falls:'Waterfalls', rivers:'Rivers & lakes', parks:'Parks & gardens',
  historical:'Heritage & museums', temples:'Temples', jain:'Jain sites', churches:'Churches',
  mosques:'Mosques & dargahs', education:'Schools & colleges'
};
const directoryUrl = '/explore.json?v=sdm-primary2';
const foodLabels = {
  veg:'Veg menu', nonveg:'Serves non-veg', egg:'Contains egg',
  unknown:'Check with outlet', stay:'Lodging'
};
function matchesFoodFilter(place,key) {
  return !key || (key==='stay' ? place.lodging : place.diet===key);
}
function foodInfo(place) {
  if (!place.diet) return '';
  return `<div class="food-info"><span class="diet ${place.diet}">${foodLabels[place.diet]}</span>
    ${place.lodging && place.diet!=='stay'?'<span class="diet stay">Lodging</span>':''}
    ${place.temporaryClosure?'<strong>Temporarily closed</strong>':''}</div>
    <span class="landmark">${escapeText(place.landmark)}</span>`;
}
function inCategory(place, key) {
  return place.category === key || Boolean(place.alsoIn?.includes(key));
}
function placeText(place) {
  const aliases = {mosques:'masjid',churches:'church',jain:'basadi',education:'school college',falls:'falls arbi'};
  return [place.name,place.area,place.description,place.lodging?'lodging lodge lodges stays accommodation rooms hotels':'',place.diet?"Ujire restaurant hotel food dining eatery":null,place.landmark,foodLabels[place.diet],place.aliases,types[place.category],...(place.alsoIn || []).map(key=>types[key]),aliases[place.category]].join(' ').toLowerCase();
}
function placeMatches(place, search, anyWord=false) {
  const terms=search.toLowerCase().replace(/\bnon[ -]?veg(?:etarian)?\b/g,'nonveg')
    .replace(/\bpure[ -]?veg(?:etarian)?\b/g,'veg').trim().split(/\s+/);
  const menu=terms.find(t=>['veg','vegetarian','nonveg'].includes(t));
  if(menu && place.diet!==(menu==='nonveg'?'nonveg':'veg')) return false;
  const words=terms.filter(t=>t!==menu);
  const text=placeText(place).replace(/[’']/g,'');
  const contains=w=>text.includes(w.replace(/[’']/g,''));
  return anyWord && !menu ? words.some(contains) : words.every(contains);
}
function placeUrl(id) {
  return '/locations/'+id+'/';
}
// External previews can expire. Keep the original listing and map usable.
document.addEventListener('error', event => {
  const img=event.target;
  if (!(img instanceof HTMLImageElement) || !img.matches('img[data-preview]')) return;
  img.removeAttribute('data-preview');
  img.alt='Namma Ujire';
  img.classList.add('preview-missing');
  img.src='/images/seal-180.png';
  const card=img.closest('.place-card, .guide-detail');
  const caption=card?.querySelector('.scene');
  if (caption) caption.textContent='View on Google Maps';
  const link=card?.querySelector('small a');
  if (link) link.parentElement.replaceChildren(link);
},true);
function placeImage(place,large=false) {
  if (place.panorama) {
    const view = `<iframe class="street-view" src="${escapeText(place.panorama)}" title="Street View near ${escapeText(place.name)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>`;
    if (large) return view + '<small>Google Street View · Nearby street, drag to look around</small>';
    return `<div class="street-preview">${view}</div>`;
  }
  if (!place.image) return `<span class="guide-logo"><img loading="lazy" src="/images/seal-384.png" alt="Namma Ujire"></span>`;
  const preview=place.image.startsWith('https://')?'data-preview referrerpolicy="no-referrer" ':'';
  return `<img ${preview}class="${large?'cover':'photo'}" loading="${large?'eager':'lazy'}" src="${escapeText(place.image)}" alt="${escapeText(place.photoCaption ? place.name + ' · ' + place.photoCaption : place.name)}">`;
}
function placeCards(list) {
  return list.map(place=>place.panorama ? `<article class="card place-card">
    ${placeImage(place)}
    <a class="pad" href="${placeUrl(place.id)}"><span class="source">${types[place.category]}</span>
    <h3>${escapeText(place.name)} →</h3><small>${escapeText(place.photoCaption)}</small></a>
  </article>` : `<a class="card place-card" href="${placeUrl(place.id)}">
    ${placeImage(place)}
    <div class="pad"><span class="source">${types[place.category]}</span>
    <h3>${escapeText(place.name)}</h3>${place.diet?foodInfo(place):`<span class="muted">${escapeText(place.area)}</span>`}${place.photoCaption ? `<small class="scene">${escapeText(place.photoCaption)}</small>` : ''}</div>
  </a>`).join('');
}
function showPlace(place,places) {
  const {category,name,area,description,map,source,credit} = place;
  const back = '/locations/'+(place.lodging?'lodging':category)+'/';
  const access = {
    food:place.listingOnly?'Check the address and current menu before visiting. The map opens a name search.':
      place.lodging?'Contact the property to check room availability and meals.':'Menus can change. Ask the outlet about ingredients and shared cooking equipment.',
    nature:'Check forest access, permits and weather before setting out. A summit pin is not a trailhead.',
    falls:'Check seasonal closures and access with the forest office. A waterfall pin marks the feature, not an entry point.',
    rivers:'The map identifies the waterway or nearby locality. Public access and swimming conditions vary.',
    education:'Contact the institution before visiting the campus.'
  };
  const related = places.filter(p=>p.id!==place.id && p.category===category && (!place.lodging || (p.lodging && !p.temporaryClosure))).slice(0,3);
  main.innerHTML = `<div class="row"><a href="/locations/">← Explore Ujire</a><a href="${back}">${place.lodging?'Lodging':types[category]} →</a></div>
    <article class="panel guide-detail">
      <div>${placeImage(place,true)}
      ${credit?`<small>Photo · <a href="${escapeText(credit[2])}">${escapeText(credit[0])}</a> · ${credit[3]?`<a href="${escapeText(credit[3])}">${escapeText(credit[1])}</a>`:escapeText(credit[1])}</small>`:''}</div>
      <div><p class="source">${escapeText(area)}</p><h1>${escapeText(name)}</h1>
      ${foodInfo(place)}<p>${escapeText(description)}</p>
      <p class="muted">${access[category]||(['temples','mosques','churches','jain'].includes(category)?'Check visiting hours, entry customs and photography rules locally.':'')}</p>
      <a class="button" href="${escapeText(map)}">Open in Google Maps ↗</a>
      ${source?`<a class="ref" href="${escapeText(source)}">${source.includes('openstreetmap')?'© OpenStreetMap contributors':'Source'} ↗</a>`:''}</div>
    </article><section><h2>More ${place.lodging?'places to stay':types[category].toLowerCase()}</h2><div class="grid">${placeCards(related)}</div></section>`;
}
function directoryHeading(type,diet) {
  if (type==='food' && diet==='stay') return 'Hotels and lodges in Ujire';
  if (type==='food') return 'Hotels and restaurants in Ujire';
  if (type==='education') return 'Schools and colleges in Ujire';
  return type?types[type]+' around Ujire':'Explore Ujire';
}
function directoryPath(type,diet) {
  const key=type==='food' && diet==='stay'?'lodging':type;
  return '/locations/'+(key?key+'/':'');
}
function directory(places) {
  const legacy = path.split('/')[2];
  const place = places.find(p=>String(p.id)===(params.get('place')||legacy));
  if (place) {

    return showPlace(place,places);
  }
  let type = params.get('type') || (legacy==='lodging'?'food':legacy);
  if (!Object.hasOwn(types,type)) type='';
  const areas = [...new Set(places.map(p=>p.area))].sort();
  main.innerHTML = `<h1>Explore Ujire</h1><p class="muted">Hotels, restaurants, schools and colleges in Ujire · Places to visit across Belthangady taluk and the nearby Ghats</p>
  <div class="finder"><input type="search" placeholder="Search by name, village or landmark" aria-label="Search places">
    <select aria-label="Choose locality"><option value="">All localities</option>${areas.map(a=>`<option>${escapeText(a)}</option>`).join('')}</select>
    <button id="reset">Clear filters</button></div>
  <select class="mobile-types" aria-label="Place category"></select><div class="chips" id="categories"></div>
  <section id="food-options" aria-label="Ujire dining filters" hidden>
    <div id="diet-filters"></div>
    <small id="food-hint">Veg menu means the published menu or listing is vegetarian. Places serving non-veg may also offer veg dishes. Confirm ingredients with the outlet.</small>
  </section>
  <div class="row"><strong id="count"  aria-live="polite"></strong></div><div class="grid" id="results"></div><small class="gap">Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="${directoryUrl}">Directory data</a> · OpenStreetMap data under ODbL</small>`;
  const input=main.querySelector('input');
  const locality=main.querySelector('select');
  input.value=query;
  if(areas.includes(params.get('area'))) locality.value=params.get('area');
  const picker=main.querySelector('.mobile-types');
  const foodOptions=main.querySelector('#food-options');
  const foodHint=main.querySelector('#food-hint');
  const menuHint=foodHint.textContent;
  const dietFilters=main.querySelector('#diet-filters');
  let diet=Object.hasOwn(foodLabels,params.get('diet'))?params.get('diet'):(legacy==='lodging'?'stay':'');
  dietFilters.onclick=e=>{
    const button=e.target.closest('button');
    if(button){diet=button.dataset.diet;render();dietFilters.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
  };
  picker.onchange=()=>{type=picker.value;render()};
  function render() {
    const candidates=places.filter(p=>(!locality.value || p.area===locality.value) && placeMatches(p,input.value));
    if(type!=='food') diet='';
    foodOptions.hidden=type!=='food';
    const group=candidates.filter(p=>!type || inCategory(p,type));
    if(type==='food'){
      foodHint.textContent=diet==='stay'?'Hotels, lodges, guesthouses and homestays in Ujire. Hotels with restaurants also appear under their menu type.':menuHint;
      dietFilters.innerHTML=Object.entries({'':'All',...foodLabels}).map(([key,label])=>{
        const total=key?group.filter(p=>matchesFoodFilter(p,key)).length:group.length;
        return `<button type="button" data-diet="${key}" aria-pressed="${diet===key}">${label} · ${total}</button>`;
      }).join('');
    }
    const visible=group.filter(p=>matchesFoodFilter(p,diet));
    if(diet==='stay') visible.sort((a,b)=>Number(!!a.temporaryClosure)-Number(!!b.temporaryClosure) || a.name.replace(/^The /,'').localeCompare(b.name.replace(/^The /,'')));
    const filters=new URLSearchParams();
    if (input.value) filters.set('q',input.value);
    if (locality.value) filters.set('area',locality.value);

    if (diet && diet!=='stay') filters.set('diet',diet);
    const route=directoryPath(type,diet);
    history.replaceState(null,'',route+(filters.size?'?'+filters:''));
    document.querySelector('link[rel=canonical]').href='https://nammaujire.com'+route;
    const heading=directoryHeading(type,diet);
    main.querySelector('h1').textContent=heading;
    document.title=heading+' | Namma Ujire';
    document.querySelector('#categories').innerHTML=Object.entries({'':'All places',...types}).map(([key,label])=>{
      const count=key?candidates.filter(p=>inCategory(p,key)).length:candidates.length;
      const next=new URLSearchParams(filters);
      if(key!=='food') next.delete('diet');
      const target=directoryPath(key,'')+(next.size?'?'+next:'');
      return `<a data-type="${key}" class="${type===key?'selected':''}" href="${escapeText(target)}">${label} · ${count}</a>`;
    }).join('');
    picker.replaceChildren(...Array.from(document.querySelectorAll('#categories a'),link=>{
      const key = link.dataset.type;
      return new Option(link.textContent,key,false,key===type);
    }));
    document.querySelector('#count').textContent=visible.length+' '+(visible.length===1?'place':'places');
    document.querySelector('#results').innerHTML=placeCards(visible) || '<p>No places match. Try another search or clear the filters.</p>';
  }
  input.oninput=render;
  locality.onchange=render;
  document.querySelector('#reset').onclick=()=>{input.value='';locality.value='';type='';render()};
  render();
}

const endpoint = 'https://nammaujire-board.rajeshacharya65.workers.dev/board';
const keyFor = id=>'ujire:delete:'+id;
const hex = bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const nameField = `<label data-community-name>Display name (optional)<input name="author" maxlength="40" placeholder="Guest" autocomplete="nickname"></label>`;
let communityAccount=()=>null;
const invalidCommunityName=/[\[\]\u0000-\u001f\u202a-\u202e\u2066-\u2069]/gu;
const normalizeCommunityName=name=>name.trim().replace(/\s+/g,' ');

function syncCommunityName(field) {
  const signedIn=Boolean(communityAccount());
  field.hidden=signedIn;
  field.querySelector('input').disabled=signedIn;
}

function askForm() {
  const topic = params.get('topic');
  const prompt = topic ? 'Can anyone recommend a '+topic.toLowerCase()+' in Ujire?' : query;
  return `<form class="panel tint" id="ask"><h2>Ask your neighbours</h2>
  <p>Your name and post will be public.</p>
  ${nameField}
  <label>Question<input required maxlength="175" name="title" value="${escapeText(prompt)}" placeholder="Can anyone recommend a plumber?"></label>
  <label>Details (optional)<textarea maxlength="750" name="details" placeholder="Which area? What do you need?"></textarea></label>
  <small>Keep this browser’s site data to delete your post later. Avoid sharing personal details.</small><button>Post</button><p role="status"></p></form>`;
}

async function send(payload) {
  const response = await fetch(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok || !result.saved) throw Error(result.error || 'Please retry.');
  recordActivity(payload.action==='vote'?(payload.score?'Vote':'Remove vote'):
    payload.action==='delete'?'Delete own post':payload.parent?'Reply':'Ask question');
}
function reportError(error) {
  return error instanceof TypeError || error.name==='TimeoutError'
    ? 'Could not reach the board. Please retry.' : error.message;
}
function bindForm(form,parent,refresh) {
  syncCommunityName(form.querySelector('[data-community-name]'));
  let previous, id, secret;
  form.onsubmit = async event=>{
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    const status = form.querySelector('[role=status]');
    const values = new FormData(form);
    const account=communityAccount();
    const author=account
      ? normalizeCommunityName(account.username.replace(invalidCommunityName,'')).slice(0,40) || 'Member'
      : normalizeCommunityName(String(values.get('author') ?? '')) || 'Guest';
    if (!account && author.replace(invalidCommunityName,'')!==author) {
      status.textContent='Please use a name without brackets or control characters.';
      return;
    }
    const title = String(values.get('title') || '').trim();
    const body = values.get('details').trim();
    if (parent ? !body : !title) {
      status.textContent = parent ? 'Enter a reply.' : 'Enter a question.';
      return;
    }
    button.disabled = true;
    status.textContent = 'Posting…';
    try {
      const content = JSON.stringify([author,title,body]);
      if (content!==previous) {
        secret=hex(crypto.getRandomValues(new Uint8Array(32)));
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));
        id=hex(new Uint8Array(digest).slice(0,18));
        previous = content;
      }
      try {
        localStorage.setItem(keyFor(id),secret);
        if(localStorage.getItem(keyFor(id))!==secret) throw Error();
      } catch { throw Error('Enable site storage so this browser can save your deletion key.'); }
      await send({action:'post',parent,id,title,body:'[By '+author+']\n'+body});
      previous = null;
      for (const field of form.querySelectorAll('[name=title],textarea')) field.value = '';
      status.textContent = parent ? 'Reply posted.' : 'Question posted.';
      await refresh();
    } catch (error) { status.textContent = reportError(error); }
    finally { button.disabled = false; }
  };
}

function entry(item,isReply=false,reload) {
  const signed=/^[a-f0-9]{36}$/.test(item.id);
  const label=signed && item.body.match(/^\[By ([^\]\r\n]{1,40})\](?:\n|$)/);
  const removed=!item.title && !item.body;
  const author=removed?'Question deleted':label?label[1]:'Guest';
  const body=label?item.body.slice(label[0].length):item.body;
  const article = document.createElement('article');
  article.className = isReply ? 'reply' : 'thread';
  article.innerHTML = `<small><bdi>${escapeText(author)}</bdi> · ${date(item.created)}</small>
    <h3>${escapeText(item.title)}</h3><p>${escapeText(body)}</p>
    <div class="actions"></div><small role="status"></small>`;
  const actions = article.querySelector('.actions');
  const status = article.querySelector('[role=status]');
  if(!removed) for (const [score,label,icon,key] of [[1,'Like','👍','likes'],[-1,'Dislike','👎','dislikes']]) {
    const button = document.createElement('button');
    button.dataset.score = score;
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-pressed',item.mine===score);
    button.textContent = icon+' '+item[key];
    button.onclick = async ()=>{
      const buttons = actions.querySelectorAll('[data-score]');
      buttons.forEach(b=>b.disabled=true);
      const next = item.mine===score ? 0 : score;
      try {
        await send({action:'vote',parent:item.id,score:next});
        for (const b of buttons) {
          const value = Number(b.dataset.score);
          const field = value===1 ? 'likes' : 'dislikes';
          item[field] += Number(next===value)-Number(item.mine===value);
          b.textContent = (value===1?'👍 ':'👎 ')+item[field];
          b.setAttribute('aria-pressed',next===value);
        }
        item.mine = next;
        status.textContent = '';
      } catch(error) { status.textContent = reportError(error); }
      finally { buttons.forEach(b=>b.disabled=false); }
    };
    actions.append(button);
  }
  let key;
  try { if(signed && !removed) key=localStorage.getItem(keyFor(item.id)); } catch {}
  if(key && item.canDelete) {
    const del=document.createElement('button');
    del.type='button';
    del.textContent='Delete';
    del.className='remove-post';
    del.onclick=async()=>{
      if(!confirm(isReply?'Delete this reply permanently?':'Delete your question and name? Existing replies will remain.')) return;
      del.disabled=true;
      try {
        await send({action:'delete',id:item.id,key});
        localStorage.removeItem(keyFor(item.id));
        await reload();
      } catch(error){status.textContent=reportError(error);del.disabled=false;}
    };
    actions.append(del);
  }
  if (isReply) return article;
  const toggle = document.createElement('button');
  toggle.textContent = 'Reply ('+item.replies+')';
  actions.prepend(toggle);
  const thread = document.createElement('div');
  thread.hidden = true;
  thread.innerHTML = '<form>'+nameField+'<label>Your reply<textarea name="details" required maxlength="750"></textarea></label><button>Post reply</button><p role="status"></p></form><div class="answers"></div>';
  article.append(thread);
  const answers = thread.querySelector('.answers');
  let version = 0;
  async function refresh() {
    const current = ++version;
    try {
      const replies = await json(endpoint+'?parent='+encode(item.id));
      if (current!==version) return;
      toggle.textContent = (removed?'View replies (':'Reply (')+replies.length+')';
      answers.replaceChildren(...replies.map(reply=>entry(reply,true,removed?reload:refresh)));
    } catch { if (current===version) answers.textContent='Close and reopen replies to retry.'; }
  }
  if(removed) {
    thread.querySelector('form').remove();
    toggle.textContent='View replies ('+item.replies+')';
  } else bindForm(thread.querySelector('form'),item.id,refresh);
  toggle.onclick = ()=>{
    thread.hidden = !thread.hidden;
    if (!thread.hidden) {recordActivity('Open replies');refresh();}
  };
  return article;
}

async function board(limit=100) {
  try {
    const accountModule=await import('/market-account.js?v=1');
    communityAccount=accountModule.getMarketAccount;
    window.addEventListener('market-account-change',()=>{
      document.querySelectorAll('[data-community-name]').forEach(syncCommunityName);
    });
  } catch {
    // The public board still accepts guest posts if the account script is unavailable.
  }
  const target = document.querySelector('#questions');
  let version = 0;
  async function refresh(showAll=false) {
    const current = ++version;
    try {
      const items = await json(endpoint);
      if (version!==current) return;
      const visible = items.filter(q=>showAll || matches(q.title+' '+q.body)).slice(0,limit);
      target.replaceChildren(...visible.map(q=>entry(q,false,()=>refresh(true))));
      if (!visible.length) target.textContent = query ? 'No matching questions.' : 'Be the first to ask a question about Ujire.';
    } catch { if (version===current) target.textContent='Unable to load questions. Refresh to try again.'; }
  }
  bindForm(document.querySelector('#ask'),null,()=>refresh(true));
  refresh();
}
const newsPanel = '<div class="panel" id="news">Loading headlines…</div>';
const questions = '<div id="questions">Loading questions…</div>';
const explore = '<div class="row"><h2>Explore Ujire</h2><a href="/locations/">All places →</a></div>';
const socialProfiles = [
  {name:'Facebook', style:'facebook', url:'https://www.facebook.com/nammellaraujire'},
  {name:'Instagram', style:'instagram', url:'https://www.instagram.com/namma.ujire/'}
];

function socialLinks() {
  return `<div class="social-links" role="group" aria-label="Namma Ujire social media">
    ${socialProfiles.map(({name, style, url}) => `<a class="social-link social-link--${style}" href="${url}"
      target="_blank" rel="noopener noreferrer" aria-label="${name} (opens in a new tab)">
      <span class="social-mark" aria-hidden="true"></span><span>${name}</span><span class="social-arrow" aria-hidden="true">↗</span>
    </a>`).join('')}
  </div>`;
}

function home() {
  return `<div class="hero">
    <div class="town-scene" aria-hidden="true">
      <svg viewBox="0 0 2172 724" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="temple-outline">
            <path d="M439 568L458 381 468 376 467 326 477 323 488 299 500 276 499 253 512 245 527 198 527 183 545 136 554 110 552 88 558 63 558 47 568 46 575 67 582 67 584 49 590 49 592 67 598 67 600 49 606 49 608 67 614 67 616 49 622 49 623 67 629 67 631 49 637 49 639 67 644 67 646 49 652 49 654 67 659 67 661 49 667 49 669 67 675 67 676 49 682 49 684 67 693 67 695 46 706 47 710 76 714 112 717 134 731 178 736 186 751 239 762 251 765 278 778 301 789 315 797 327 794 370 805 380 826 568Z"/>
          </clipPath>
          <clipPath id="street-front">
            <path d="M1530 549L1567 553 1585 555 1591 565 1604 566 1606 576 1591 578 1591 584 1599 585 1599 578 1611 578 1616 586 1616 597 1619 597 1620 586 1626 583 1642 582 1651 586 1653 598 1658 598 1658 582 1669 577 1671 550 1700 529 1700 640 1530 640Z"/>
          </clipPath>
        </defs>
        <image class="temple" href="/images/ujire-janardhana.jpg" width="1280" height="573" transform="translate(1444 444) scale(.279)" clip-path="url(#temple-outline)"/>
        <image href="/images/ujire-town.webp" width="2172" height="724" clip-path="url(#street-front)"/>
      </svg>
    </div>
    <div class="wrap">
      <div class="eyebrow" lang="kn">ನಮ್ಮ ಉಜಿರೆ</div>
      <h1>Namma <em>Ujire</em></h1>
      <p>Find local news, services and places to visit in Ujire, Karnataka.</p>
      ${search()}
    </div>
  </div>
  ${shortcuts()}
  <section class="social-strip" aria-labelledby="follow-title">
    <h2 id="follow-title">Follow Namma Ujire</h2>
    ${socialLinks()}
  </section>
  <section class="discover">
    <div class="row">${explore}
      <div class="gallery-controls"><button aria-label="Previous place">${icon('next')}</button><button aria-label="Next place">${icon('next')}</button></div>
    </div>
    <div id="places" aria-label="Featured places"></div>
  </section>
  <div class="chips town-links" role="navigation" aria-label="Ujire guides"><a href="/locations/lodging/">Hotels and lodges</a><a href="/locations/food/">Restaurants</a><a href="/locations/education/">Schools and colleges</a><a href="/locations/falls/">Waterfalls</a><a href="/locations/temples/">Temples</a></div>
  <section class="split home-feed">
    <div><div class="row"><h2>Ujire news</h2><a href="/daily/">All headlines →</a></div>${newsPanel}</div>
    <div>
      <div class="panel tint">${icon('chat')}<h2>Ask your neighbours</h2><p>Looking for a recommendation? Get answers from people in Ujire.</p><a class="button" href="/community/#ask">＋ Ask a question</a></div>
      <section><div class="row"><h2>Quick calls</h2><a href="/contacts/">All numbers →</a></div><div class="panel">${calls(contacts.slice(0,3))}</div></section>
    </div>
  </section>`;
}

async function start() {
  const area = path.split('/')[1];
  main.dataset.area = area;
  document.querySelectorAll('nav a').forEach((a,index)=>{
    a.insertAdjacentHTML('afterbegin',icon(['home','news','explore','service','chat','market'][index]));
    if (a.pathname==='/'+(area?area+'/':'')) a.setAttribute('aria-current','page');
  });
  if (area==='privacy' || area==='marketplace') return;
  if(area==='locations' && params.has('place') && /^\d+$/.test(params.get('place'))) {
    const id=params.get('place');
    if (main.dataset.pageId!==id) {
      const data=await json(directoryUrl);
      const place=data.find(p=>String(p.id)===id);
      if(place) {
        location.replace(placeUrl(id)+location.hash);
        return;
      }
    }
  }
  if (area==='daily') {
    main.innerHTML = '<h1>Ujire news</h1><p>Ujire headlines in Kannada, refreshed every Monday.</p>'+
      '<div class="panel" id="news" tabindex="-1">Loading headlines…</div>'+
      '<div class="news-pagination" id="news-pages" role="navigation" aria-label="News pages" hidden></div>';
    news(10,true);
  } else if (area==='community') {
    main.innerHTML = `<h1>Community questions</h1><p>Ask a question, reply to a neighbour or vote on a helpful answer.</p><div class="split"><div class="panel">${questions}</div>${askForm()}</div>`;
    board();
  } else if (area==='contacts') {
    main.innerHTML = '<h1>Emergency numbers</h1><p>Tap a number to open your phone dialler.</p><div class="panel">'+calls(contacts)+'</div>';
  } else if (area==='services') {
    if (['/services/request/','/services/plumbing/','/services/track/'].includes(path)) return;
    main.innerHTML = '<h1>Local services in Ujire</h1>'+serviceRequestIntro()+'<div class="grid">'+serviceCards(services)+'</div>';
  } else if (area==='locations') {
    if(!main.dataset.pageId) directory(await json(directoryUrl));
  } else if (area==='ask') {
    const found = serviceCards(services.filter(service=>matches(service.join(' '))));
    const numbers = calls(contacts.filter(pair=>matches(pair.join(' '))));
    const foundPlaces = (await json(directoryUrl)).filter(p=>placeMatches(p,query,true));
    const places = placeCards(foundPlaces.slice(0,9));
    main.innerHTML = `<h1>Search Ujire</h1>${search()}
    ${found?'<section class="grid">'+found+'</section>':''}
    ${numbers?'<section class="panel">'+numbers+'</section>':''}
    ${places?'<section class="grid">'+places+'</section>':''}
    ${foundPlaces.length>9 ? '<a class="more" href="/locations/?q='+encode(query)+'">Search all places →</a>' : ''}
    <section class="split"><div><h2>Questions</h2>${questions}<h2 class="gap">News</h2>${newsPanel}</div>${askForm()}</section>`;
    board();
    news(5);
  } else {
    main.classList.add('home');
    main.innerHTML = home();
    news(4);
    const places = await json(directoryUrl);
    const featured = [3,6,2,4,15,27].map(id=>places.find(p=>p.id===id)).filter(Boolean);
    const gallery = document.querySelector('#places');
    gallery.innerHTML = placeCards(featured);
    const buttons = document.querySelectorAll('.gallery-controls button');
    function updateGallery() {
      buttons[0].disabled = gallery.scrollLeft < 2;
      buttons[1].disabled = gallery.scrollLeft + gallery.clientWidth >= gallery.scrollWidth - 2;
    }
    buttons.forEach((button,i)=>button.onclick=()=>{
      const distance=gallery.children[1].offsetLeft-gallery.children[0].offsetLeft;
      gallery.scrollBy({left:i?distance:-distance,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });
    gallery.addEventListener('scroll',updateGallery);
    new ResizeObserver(updateGallery).observe(gallery);
    updateGallery();
  }

  document.querySelectorAll('img[data-preview]').forEach(img=>{
    if(img.complete && !img.naturalWidth) img.dispatchEvent(new Event('error'));
  });
  if (location.hash==='#ask') document.querySelector('#ask')?.scrollIntoView();
}
start().catch(()=>{ if (!main.querySelector('h1')) main.innerHTML='<h1>Couldn’t load this page</h1><a href="/">Return home</a>'; });



// Count only named features. Never send form values, link targets or URL parameters.
let recordActivity=()=>{};
const skipCountingKey='ujire:skip-count';
function browserBlocksCounting() {
  return navigator.globalPrivacyControl || navigator.doNotTrack==='1';
}

function showPrivacySettings() {
  const controls=document.querySelector('#privacy-controls');
  if (!controls) return;
  const status=document.querySelector('#privacy-status');
  if (browserBlocksCounting()) {
    status.textContent='Counting is off because this browser requests privacy protection.';
    return;
  }
  const button=controls.querySelector('button');

  function sync() {
    const countingOff=Boolean(localStorage.getItem(skipCountingKey));
    button.textContent=countingOff?'Allow basic counting':'Turn off all counting';
    status.textContent=countingOff?'Counting is off for this browser.':'';
  }

  button.addEventListener('click',()=>{
    if (localStorage.getItem(skipCountingKey)) localStorage.removeItem(skipCountingKey);
    else localStorage.setItem(skipCountingKey,'1');
    sessionStorage.removeItem('ujire:tab');
    sync();
  });
  sync();
  controls.hidden=false;
  window.addEventListener('storage',sync);
}

function countVisit(){
  if(location.origin!=='https://nammaujire.com' || browserBlocksCounting())return;
  const section={'':'Home',locations:'Explore',daily:'News',community:'Community',services:'Services',contacts:'Contacts',ask:'Search'}[path.split('/')[1]];
  if(!section)return;
  recordActivity=action=>{
    try{
      if(localStorage.getItem(skipCountingKey)||navigator.webdriver)return;
      const today=Math.floor((Date.now()+19800000)/86400000);
      let [day,id]=(sessionStorage.getItem('ujire:tab')||'').split(':');
      if(Number(day)!==today||!id){
        id=crypto.randomUUID();
        sessionStorage.setItem('ujire:tab',today+':'+id);
      }
      const page=section==='Explore'?location.pathname.split('/')[2]:undefined;
      const payload={id,section,page,action};
      fetch(endpoint.replace('/board',action==='View'?'/visit':'/activity'),{method:'POST',credentials:'omit',
        referrerPolicy:'no-referrer',keepalive:true,body:JSON.stringify(payload)}).catch(()=>{});
    }catch{}
  };
  recordActivity('View');
  document.addEventListener('click',e=>{
    const a=e.target.closest('a');
    if(a?.matches('#news .story'))recordActivity('Open news');
    else if(a?.hostname==='www.google.com' && a.pathname.startsWith('/maps'))recordActivity('Open map');
    else if(a?.protocol==='tel:')recordActivity('Call');
    else if(a?.matches('.guide-detail .ref'))recordActivity('Open source');
    else if(e.target.closest('#categories a,#diet-filters button'))recordActivity('Filter');
  });
  document.addEventListener('change',e=>{
    if(e.target.matches('.finder select,.mobile-types'))recordActivity('Filter');
    if(e.target.matches('.finder input')&&e.target.value)recordActivity('Search');
  });
  document.addEventListener('submit',e=>{if(e.target.matches('form.search'))recordActivity('Search');});
}
try { localStorage.removeItem('ujire:details-v1'); } catch {}
try { showPrivacySettings(); } catch {
  const status=document.querySelector('#privacy-status');
  if (status) status.textContent='Settings are unavailable because this browser blocks local storage.';
}
try{countVisit();}catch{}
