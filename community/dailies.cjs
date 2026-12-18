// Read public headlines and publication metadata only. Run with Playwright and Chrome.
const { chromium } = require('playwright-core');
const local = /(?:ಉಜಿರೆ|ಉಜಿರೇ|\bujire\b)/i;
const uv = 'https://udayavani.com';
const vv = 'https://www.vijayavani.net';
const vk = 'https://vijaykarnataka.com';
async function page(browser) {
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  await p.route('**/*', route => ['document','script','xhr','fetch'].includes(route.request().resourceType()) ? route.continue() : route.abort());
  return p;
}
async function open(p,url) {
  const r = await p.goto(url,{waitUntil:'domcontentloaded',timeout:25000});
  if(!r.ok()) throw Error(String(r.status()));
}
async function article(p,origin) {
  await p.locator('meta[property="og:title"]').first().waitFor({state:'attached',timeout:5000}).catch(()=>{});
  const info=await p.evaluate(()=>{
    const meta=key=>document.querySelector('meta[property="'+key+'"],meta[name="'+key+'"]')?.content;
    const schema=Array.from(document.querySelectorAll('script[type="application/ld+json"]'),s=>s.textContent).join(' ');
    return {url:document.querySelector('link[rel=canonical]')?.href||location.href,
      title:meta('og:title')||document.querySelector('h1')?.innerText,
      date:meta('article:published_time')||schema.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1]};
  });
  if(info.url.startsWith(origin+'/') && info.title && local.test(info.title) && Number.isFinite(Date.parse(info.date))) return info;
}
async function collect(browser, origin) {
  const p=await page(browser), results=[];
  try {
    if(origin===uv) {
      const search=origin+'/SearchResults?searchText='+encodeURIComponent('ಉಜಿರೆ')+'&lang=kn';
      const cards=p.locator('.search_results_first_news,.search_results_sub_news_card');
      await open(p,search);
      await cards.first().waitFor();
      const titles=await cards.allInnerTexts();
      for(const [i,title] of titles.slice(0,4).entries()) {
        if(!local.test(title)||/years? ago|(?:[4-9]|1[0-2]) months? ago/i.test(title)) continue;
        if(!p.url().includes('/SearchResults')) await open(p,search);
        const popup=p.waitForEvent('popup',{timeout:3000}).catch(()=>null);
        await cards.nth(i).click({timeout:8000});
        const tab=await popup||p;
        const story=await article(tab,origin);
        if(story && !story.url.includes('SearchResults')) results.push(story);
        if(tab!==p) await tab.close();
      }
    } else {
      const urls=new Set();
      const pages=origin===vv?['/tag/ujire','/district/dakshinakannada']:['/news/mangaluru/articlelist/11182260.cms'];
      for(const path of pages) {
        await open(p,origin+path);
        const links=await p.evaluate(()=>Array.from(document.links,a=>[a.href,a.textContent+' '+(a.querySelector('img')?.alt||'')]));
        if(!links.length) throw Error('No links');
        for(const [url,label] of links) {
          if(url.startsWith(origin+'/') && (origin===vk?url.includes('/articleshow/'):url.includes('/district/')) && local.test(label)) urls.add(url);
        }
      }
      for(const url of [...urls].slice(0,8)) {
        try {
          await open(p,url);
          const story=await article(p,origin);
          if(story) results.push(story);
        } catch(e) { console.error(origin,e.message.slice(0,90)); }
      }
    }
  } finally { await p.close(); }
  return results;
}
(async()=>{
  const b=await chromium.launch({channel:'chrome'});
  const data={};
  try {
    const timeout=setTimeout(()=>b.close(),105000);
    await Promise.all([uv,vv,vk].map(async origin=>{
      try {data[new URL(origin).hostname]=await collect(b,origin);}
      catch(e){console.error(origin,e.message.slice(0,150));}
    }));
    clearTimeout(timeout);
    console.log(JSON.stringify(data));
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
