// Run node build.cjs after editing site.js, template.html.txt or explore.json.
const fs = require('node:fs'), vm = require('node:vm');
process.chdir(__dirname);
const read = name => fs.readFileSync(name,'utf8');
const layout = read('template.html.txt');
const base = 'https://nammaujire.com';
const places = JSON.parse(read('explore.json'));
const paths = new Set();
const main = {}, newsBox = {};
// Share the browser's card and guide renderers without network requests.
const render = vm.runInNewContext(read('site.js').split('start().catch')[0]+
  '\n({escapeText,types,inCategory,directoryHeading,home,socialLinks,placeCards,showPlace,calls,contacts,services,serviceCards,serviceRequestIntro,renderNews,search})',{
  location:new URL(base), URLSearchParams,
  document:{addEventListener(){},querySelector(selector){return ({main,'#news':newsBox})[selector]}}
});
const {escapeText:esc,types,inCategory,directoryHeading,home,socialLinks,placeCards,showPlace,calls,contacts,services,serviceCards,serviceRequestIntro,renderNews,search}=render;
function page(path,title,description,body,id) {
  if(paths.has(path)) throw Error(path);
  const url=base+path, name='Namma Ujire';
  const head=[
    '<title>'+esc(title)+'</title>',
    '<meta name="description" content="'+esc(description)+'">',
    '<link rel="canonical" href="'+url+'">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="'+name+'">',
    '<meta property="og:url" content="'+url+'">',
    '<meta property="og:title" content="'+esc(title)+'">',
    '<meta property="og:description" content="'+esc(description)+'">',
    '<meta property="og:image" content="'+base+'/images/seal-384.png">'
  ];
  if(path==='/') {
    const site={'@context':'https://schema.org','@type':'WebSite',name,alternateName:['ನಮ್ಮ ಉಜಿರೆ','NammaUjire'],url,inLanguage:['en-IN','kn-IN'],description};
    head.push('<script type="application/ld+json">'+JSON.stringify(site)+'</script>');
  }
  if(['/ask/','/services/plumbing/','/services/track/'].includes(path)) head.push('<meta name="robots" content="noindex,follow">');
  else paths.add(path);
  const root='.'+path;
  fs.mkdirSync(root,{recursive:true});
  const content='<main class="wrap'+(path==='/'?' home':'')+'" id="main"'+(id?' data-page-id="'+id+'"':'')+'>'+body+'</main>';
  fs.writeFileSync(root+'index.html',layout.replace('{{HEAD}}',()=>head.join('\n'))
    .replace('{{MAIN}}',()=>content).replace('{{SOCIAL}}',socialLinks));
}
const stories=JSON.parse(read('news.json'));
renderNews(stories,4);
const featured=[3,6,2,4,15,27].map(id=>places.find(p=>p.id===id));
page('/','Namma Ujire (ನಮ್ಮ ಉಜಿರೆ) | Ujire news and local guide',
  'Explore Ujire in Dakshina Kannada, Karnataka. Read Kannada news, find hotels, restaurants, schools and local services, and discover places to visit around Belthangady.',
  home().replace('Loading headlines…',()=>newsBox.innerHTML).replace('aria-label="Featured places">',tag=>tag+placeCards(featured)));
renderNews(stories,50);
page('/daily/','Ujire news in Kannada | ಉಜಿರೆ ಸುದ್ದಿ | Namma Ujire','Read Ujire headlines in Kannada from local and regional newspapers. Follow links to the original local reporting.',
  '<h1>Ujire news</h1><p lang="kn">ಉಜಿರೆ ಸುದ್ದಿ</p><div class="panel" id="news">'+newsBox.innerHTML+'</div>');
page('/services/','Local services in Ujire | Namma Ujire','Book local services in Ujire and track your request. The Namma Ujire team helps connect you with a provider.',
  '<h1>Local services in Ujire</h1>'+serviceRequestIntro()+'<div class="grid">'+serviceCards(services)+'</div>');
const serviceRequestPage=`
  <div class="service-flow">
    <div class="service-nav"><a href="/services/">← All services</a><a href="/services/track/">Track a request →</a></div>
    <h1>Book a service</h1>
    <p>Share your number and locality. The team will call you to help arrange the service.</p>
    <form class="panel service-form" id="service-request" method="post">
      <label for="requested-service">Service</label>
      <select id="requested-service" required>
        <option value="">Choose a service</option>
        ${services.map(([name])=>'<option>'+esc(name)+'</option>').join('')}
      </select>
      <label>Mobile number<input id="service-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="10-digit Indian mobile number" maxlength="20" required></label>
      <label>Locality or nearby landmark<input id="service-locality" type="text" placeholder="For example, near Ujire bus stand" minlength="2" maxlength="120" required></label>
      <label for="service-help">What do you need help with? (optional)</label>
      <textarea id="service-help" rows="3" aria-describedby="help-limit" maxlength="110" placeholder="Briefly describe what you need"></textarea>
      <small id="help-limit"></small>
      <button type="submit" disabled>Send booking request</button>
      <p id="service-feedback" role="status"></p>
    </form>
    <section class="panel tint service-confirmation" id="booking-confirmation" hidden aria-labelledby="booking-received">
      <h2 id="booking-received" tabindex="-1">Request received</h2>
      <p id="booking-summary"></p>
      <p class="booking-id"><strong>Tracking ID</strong> <code id="booking-tracking-id"></code></p>
      <p>Save your private tracking link to check for updates.</p>
      <div class="service-nav"><a class="button" id="booking-track" href="/services/track/">Track this request</a>
      <button type="button" class="service-secondary" id="booking-copy">Copy tracking link</button></div>
      <p id="booking-copy-feedback" role="status"></p>
    </section>
  </div>
  <noscript>Enable JavaScript to send a booking request.</noscript>
  <script type="module" src="/service-requests.js?v=help1"></script>`;
const trackingPage=`
  <div class="service-flow">
    <div class="service-nav"><a href="/services/">← All services</a></div>
    <h1>Track a request</h1>
    <p>Enter the tracking code from your booking, or open the private link you saved.</p>
    <div class="panel">
      <form id="service-track" class="service-form" method="post">
        <label>Tracking code<input id="service-code" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" required></label>
        <div class="service-nav">
          <button type="submit" disabled>Check status</button>
          <button type="button" class="service-secondary" id="track-another" hidden>Track another request</button>
        </div>
      </form>
      <p id="tracking-feedback" role="status"></p>
      <div id="tracking-result" hidden>
        <p id="tracking-service"></p>
        <strong id="tracking-status" class="service-status"></strong>
        <p id="tracking-updated"></p>
        <p>Save your private tracking link to check for updates later.</p>
        <button type="button" class="service-secondary" id="copy-tracking">Copy tracking link</button>
      </div>
    </div>
  </div>
  <noscript>Enable JavaScript to check the status of a request.</noscript>
  <script type="module" src="/service-requests.js?v=help1"></script>`;
const requestTitle='Book a service in Ujire | Namma Ujire';
const requestDescription='Send a booking request for a local service in Ujire.';
page('/services/request/',requestTitle,requestDescription,serviceRequestPage);
page('/services/plumbing/',requestTitle,requestDescription,serviceRequestPage);
page('/services/track/','Track a request | Namma Ujire','Check the latest status of your local service request.',trackingPage);
page('/marketplace/','Ujire Marketplace | Namma Ujire','Buy and sell locally in Ujire. Browse listings, save items and message sellers privately.',`
  <link rel="stylesheet" href="/marketplace.css?v=password1">
  <div class="market-heading">
    <div><h1>Ujire Marketplace</h1><p>Buy and sell with people in Ujire.</p></div>
    <div class="market-actions">
      <a class="button market-sell" href="#sell">＋ Sell an item</a>
      <a class="button market-sign-in" id="market-sign-in" href="#sign-in" hidden>Sign in</a>
    </div>
  </div>
  <div class="market-tabs" role="navigation" aria-label="Marketplace">
    <a href="#browse">Browse</a><a href="#saved">Saved</a><a href="#mine">My listings</a>
    <a href="#messages" id="market-inbox-link">Messages<span id="market-unread" class="market-unread" aria-hidden="true" hidden></span></a>
  </div>
  <div class="market-notice" id="market-notice" hidden>
    <span id="market-notice-text" role="status"></span>
    <a href="#messages">Open messages →</a>
    <button type="button" id="market-notice-close" aria-label="Dismiss message notification">×</button>
  </div>
  <p id="market-feedback" role="status">Connecting to the marketplace…</p>
  <div id="market-content"></div>
  <noscript>Enable JavaScript to browse listings or message sellers.</noscript>
  <script type="module" src="/marketplace.js?v=password1"></script>`);
page('/contacts/','Emergency numbers for Ujire | Namma Ujire','Quick links to emergency, ambulance, fire and helpline numbers for residents and visitors in Ujire.',
  '<h1>Emergency numbers</h1><div class="panel">'+calls(contacts)+'</div>');
page('/community/','Ujire community questions and answers | Namma Ujire','Ask Ujire residents about local services, transport and places to visit. Reply to neighbours and vote on answers.',
  '<h1>Ujire community questions</h1><p>Ask a question or share a local recommendation. Enable JavaScript to see and post replies.</p><a href="/services/">Find local services</a>');
page('/privacy/','Visitor privacy | Namma Ujire','Read about visitor analytics and manage your choices for this browser.', `
  <h1>Visitor privacy</h1>
  <div class="panel">
    <p>Basic analytics count page views and feature use, with a daily tab ID and approximate city retained for up to 30 days.</p>
    <p id="privacy-status" role="status"></p>
    <div id="privacy-controls" hidden>
      <p><button type="button">Turn off all counting</button></p>
    </div>
    <noscript>Enable JavaScript to manage your analytics settings.</noscript>
  </div>`);
page('/ask/','Search Ujire | Namma Ujire','Search places, news and services in Ujire.','<h1>Search Ujire</h1>'+search());
const groups={'':'All places',...types,lodging:'Hotels and lodges'};
const route=key=>'/locations/'+(key?key+'/':'');
const nav='<div class="chips">'+Object.entries(groups).map(([k,v])=>'<a href="'+route(k)+'">'+esc(v)+'</a>').join('')+'</div>';
for(const key of Object.keys(groups)){
  const stay=key==='lodging';
  const list=places.filter(p=>!key || (stay?p.lodging:inCategory(p,key)));
  if(!list.length) throw Error(key);
  const heading=directoryHeading(stay?'food':key,stay?'stay':'');
  const intro=key==='food'?'Find vegetarian and non-vegetarian food, small hotels, tea stalls and cafés in Ujire.':
    stay?'Browse hotels, lodges, serviced apartments and homestays in Ujire, with landmarks and map links.':
    key==='education'?'Explore schools and colleges in Ujire, Karnataka, with campus locations and directions.':
    !key?'Find places to visit around Ujire and Belthangady, places to stay and eat, and local schools and colleges.':
    'Find '+groups[key].toLowerCase()+' in and around Ujire and Belthangady, Karnataka. See locations, visitor notes and directions.';
  page(route(key),heading+' | Namma Ujire',intro,'<h1>'+esc(heading)+'</h1><p>'+esc(intro)+'</p>'+nav+'<div class="grid">'+placeCards(list)+'</div>');
}
for(const p of places){
  showPlace(p,places);
  page('/locations/'+p.id+'/',p.name+' – '+p.area+' | Namma Ujire',
    [p.name,p.landmark,p.area].filter(Boolean).join(', ')+'. '+p.description,main.innerHTML,p.id);
}
fs.writeFileSync('robots.txt','User-agent: *\nAllow: /\n\nSitemap: '+base+'/sitemap.xml\n');
fs.writeFileSync('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
  [...paths].map(path=>'  <url><loc>'+base+path+'</loc></url>').join('\n')+'\n</urlset>\n');
console.log(paths.size,'sitemap URLs');
