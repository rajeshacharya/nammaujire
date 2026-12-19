import { DurableObject } from 'cloudflare:workers';

const origin = 'https://nammaujire.com';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};
const json = (body, status=200) => Response.json(body, {status, headers});
const error = (message, status=400) => json({error:message},status);

export default {
  async fetch(request, env) {
    const path=new URL(request.url).pathname;
    if (path==='/visit' || path==='/activity') {
      if(request.method!=='POST' || request.headers.get('Origin')!==origin) return error('Forbidden',403);
      if(Number(request.headers.get('Content-Length') || Infinity)>320) return error('Invalid visit');
      const event=await request.json().catch(()=>null);
      if(typeof event?.id!=='string' || !/^[a-f0-9-]{36}$/.test(event.id) ||
         !['Home','Explore','News','Community','Services','Contacts','Search'].includes(event.section)) return error('Invalid visit');
      const action=path==='/visit'?'View':event.action;
      if(!['View','Open map','Open news','Search','Filter','Open replies','Ask question','Reply','Vote','Remove vote','Delete own post','Call','Open source'].includes(action)) return error('Invalid action');
      const page=event.section==='Explore' && typeof event.page==='string' &&
        /^(?:[1-9][0-9]{0,3}|food|lodging|education|nature|falls|rivers|parks|historical|temples|jain|churches|mosques)$/.test(event.page)
        ? 'Explore/'+event.page : event.section;
      const cf=request.cf||{};
      const ip=event.consent==='details-v1' && request.headers.get('Sec-GPC')!=='1' && request.headers.get('DNT')!=='1'
        ? request.headers.get('CF-Connecting-IP') : null;
      const board=env.BOARD.get(env.BOARD.idFromName('ujire'));
      return board.fetch('https://internal/visit',{method:'POST',body:JSON.stringify({
        id:event.id,action,page,ip,section:event.section,city:cf.city||'',region:cf.region||'',country:cf.country||''
      })});
    }
    if (path !== '/board') return error('Not found',404);
    if (request.method === 'OPTIONS') return new Response(null,{headers});
    if (request.method === 'POST') {
      if (request.headers.get('Origin') !== origin) return error('Open the secure Namma Ujire site.',403);
      if (!request.headers.get('Content-Type')?.startsWith('application/json')) return error('Expected JSON');
      if (Number(request.headers.get('Content-Length') || Infinity) > 8192) return error('Post is too long.',413);
    } else if (request.method !== 'GET') return error('Method not allowed',405);
    const board = env.BOARD.get(env.BOARD.idFromName('ujire'));
    return board.fetch(request);
  }
};

export class Community extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.adminKey = env.ADMIN_KEY;
    this.storage=ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS usage_counts (
        day INTEGER, page TEXT, action TEXT, hits INTEGER, PRIMARY KEY(day,page,action)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS activity (
        seen INTEGER, label TEXT, ip TEXT, city TEXT, region TEXT, country TEXT, page TEXT, action TEXT
      );
      CREATE INDEX IF NOT EXISTS activity_time ON activity(seen);
      CREATE TABLE IF NOT EXISTS visits (
        day INTEGER, session TEXT, city TEXT, region TEXT, country TEXT,
        section TEXT, seen INTEGER, views INTEGER, PRIMARY KEY(day,session)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY, parent TEXT, title TEXT, body TEXT, created INTEGER,
        hidden INTEGER DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS by_thread ON posts(parent,created);
      CREATE TABLE IF NOT EXISTS votes (
        post TEXT, visitor TEXT, score INTEGER, PRIMARY KEY(post,visitor)
      );
      CREATE TABLE IF NOT EXISTS limits (
        visitor TEXT PRIMARY KEY, started INTEGER, count INTEGER
      );
      CREATE INDEX IF NOT EXISTS by_age ON limits(started);
    `);
    this.salt = ctx.storage.kv.get('salt') || crypto.randomUUID();
    ctx.storage.kv.put('salt',this.salt);
  }

  async alarm() {
    const now=Date.now();
    const today=Math.floor((now+19800000)/86400000);
    this.sql.exec('DELETE FROM activity WHERE seen<=?',(today-6)*86400000-19800000-1);
    this.sql.exec('DELETE FROM usage_counts WHERE day<?',today-29);
    this.sql.exec('DELETE FROM visits WHERE day<?',today-29);
    if(this.sql.exec('SELECT 1 FROM usage_counts LIMIT 1').toArray().length)
      await this.storage.setAlarm((today+1)*86400000-19800000);
  }

  remove(id) {
    const row = this.sql.exec('SELECT parent FROM posts WHERE id=? AND hidden=0',id).toArray()[0];
    if (!row) return json({saved:true});
    this.sql.exec('DELETE FROM votes WHERE post=?',id);
    // Leave an empty question only while other authors still have replies.
    this.sql.exec("UPDATE posts SET title='', body='' WHERE id=?",id);
    for (const target of [id,row.parent]) {
      if (target) this.sql.exec(`DELETE FROM posts WHERE id=? AND title='' AND body=''
        AND NOT EXISTS (SELECT 1 FROM posts WHERE parent=? AND hidden=0)`,target,target);
    }
    return json({saved:true});
  }

  async fetch(request) {
    const day=Math.floor((Date.now()+19800000)/86400000); // IST
    if(new URL(request.url).pathname==='/visit'){
      const v=await request.json();
      const now=Date.now();
      this.sql.exec(`INSERT INTO usage_counts VALUES(?,?,?,1)
        ON CONFLICT(day,page,action) DO UPDATE SET hits=hits+1`,day,v.page,v.action);
      if(v.ip){
        this.sql.exec('INSERT INTO activity VALUES(?,?,?,?,?,?,?,?)',
          now,v.id.slice(0,8),v.ip,v.city,v.region,v.country,v.page,v.action);
      }
      if(v.action==='View') this.sql.exec(`INSERT INTO visits VALUES(?,?,?,?,?,?,?,1)
        ON CONFLICT(day,session) DO UPDATE SET seen=excluded.seen,
        section=excluded.section,views=views+1`,
        day,v.id,v.city,v.region,v.country,v.section,now);
      if(await this.storage.getAlarm()===null) await this.storage.setAlarm((day+1)*86400000-19800000);
      return new Response(null,{status:204,headers});
    }
    const address = request.headers.get('CF-Connecting-IP') || 'local';
    const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(this.salt + address));
    const visitor = Array.from(new Uint8Array(hash)).join('.');
    if (request.method === 'GET') {
      const parent = new URL(request.url).searchParams.get('parent');
      const rows = this.sql.exec(`
        SELECT p.id,p.title,p.body,p.created, 1 AS canDelete,
          (SELECT COUNT(*) FROM posts WHERE parent=p.id AND hidden=0) replies,
          (SELECT COUNT(*) FROM votes WHERE post=p.id AND score=1) likes,
          (SELECT COUNT(*) FROM votes WHERE post=p.id AND score=-1) dislikes,
          (SELECT score FROM votes WHERE post=p.id AND visitor=?) mine
        FROM posts p WHERE p.hidden=0 AND p.parent IS ?
          AND (p.parent IS NULL OR EXISTS (SELECT 1 FROM posts WHERE id=p.parent AND hidden=0))
        ORDER BY p.created DESC LIMIT 100`,visitor,parent);
      return json(rows.toArray());
    }
    const data = await request.json().catch(()=>null);
    if (!data || typeof data !== 'object') return error('Invalid request');
    const admin = data.action==='admin-stats' || data.action==='admin-list' || data.action==='admin-delete';
    const now = Date.now();
    this.sql.exec('DELETE FROM limits WHERE started < ?',now-60000);
    const rate = this.sql.exec(`INSERT INTO limits VALUES(?,?,1)
      ON CONFLICT(visitor) DO UPDATE SET count=count+1 RETURNING count`,admin?'admin:'+visitor:visitor,now).one();
    if (rate.count>20) return error('Please wait a minute before trying again.',429);
    if (admin) {
      if (!this.adminKey || this.adminKey.length<24) return error('Admin access is not configured.',503);
      const digest = text=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
      if (typeof data.adminKey!=='string' ||
          !crypto.subtle.timingSafeEqual(await digest(data.adminKey),await digest(this.adminKey)))
        return error('Incorrect admin key.',403);
      if(data.action==='admin-stats'){
        const since=day-([1,7,30].includes(data.days)?data.days:7)+1;
        this.sql.exec('DELETE FROM visits WHERE day<?',day-29);
        const totals=this.sql.exec(`SELECT count(*) sessions,coalesce(sum(views),0) views
          FROM visits WHERE day>=?`,since).one();
        const locations=this.sql.exec(`SELECT city,region,country,count(*) sessions,sum(views) views
          FROM visits WHERE day>=? GROUP BY city,region,country ORDER BY sessions DESC,views DESC LIMIT 20`,since).toArray();
        const recent=this.sql.exec(`SELECT substr(session,1,8) label,city,region,country,section,seen,views
          FROM visits WHERE day>=? ORDER BY seen DESC LIMIT 50`,since).toArray();
        const usage=this.sql.exec(`SELECT page,action,sum(hits) hits FROM usage_counts
          WHERE day>=? GROUP BY page,action ORDER BY hits DESC LIMIT 100`,since).toArray();
        const activity=this.sql.exec(`SELECT * FROM activity WHERE seen>=? ORDER BY seen DESC LIMIT 150`,
          Math.max(since,day-6)*86400000-19800000).toArray();
        return json({totals,locations,recent,usage,activity});
      }
      if (data.action==='admin-list') {
        const offset=data.offset??0;
        if (!Number.isSafeInteger(offset) || offset<0) return error('Invalid page.');
        const rows=this.sql.exec(`
          SELECT p.id,p.parent,p.title,p.body,p.created,q.title AS question
          FROM posts p LEFT JOIN posts q ON p.parent=q.id
          WHERE p.hidden=0 AND length(p.title||p.body)>0
          ORDER BY p.created DESC,p.id DESC LIMIT 26 OFFSET ?`,offset).toArray();
        return json({items:rows.slice(0,25),more:rows.length>25});
      }
      if (typeof data.id!=='string' || !/^[a-f0-9-]{36}$/.test(data.id)) return error('Invalid post.');
      return this.remove(data.id);
    }
    // New post IDs commit to a private random key. Legacy UUIDs have no proof of authorship.
    if (data.action==='delete') {
      if (typeof data.id!=='string' || !/^[a-f0-9]{36}$/.test(data.id) ||
          typeof data.key!=='string' || !/^[a-f0-9]{64}$/.test(data.key)) return error('Invalid proof.',403);
      const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.key));
      const id = Array.from(new Uint8Array(digest).slice(0,18), b=>b.toString(16).padStart(2,'0')).join('');
      if (id!==data.id) return error('Only the author can delete this post.',403);
      return this.remove(id);
    }
    const parent = data.parent ?? null;
    if (parent !== null) {
      if (typeof parent !== 'string') return error('Invalid thread');
      const row = this.sql.exec('SELECT parent FROM posts WHERE id=? AND hidden=0 AND length(title||body)>0',parent).toArray()[0];
      if (!row) return error('Post unavailable.',404);
      if (data.action==='vote' && [-1,0,1].includes(data.score)) {
        this.sql.exec('INSERT OR REPLACE INTO votes VALUES(?,?,?)',parent,visitor,data.score);
        return json({saved:true});
      }
      if (row.parent !== null) return error('Reply to the question.');
    }
    if (data.action!=='post' || typeof data.id!=='string' || !/^[a-f0-9-]{36}$/.test(data.id)) return error('Invalid post.');
    const title = typeof data.title==='string' ? data.title.trim() : '';
    const body = typeof data.body==='string' ? data.body.trim() : '';
    if ((!parent && !title) || (parent && !body) || title.length>175 || body.length>800) return error('Check the length of your post.');
    if (/https?:\/\/|www\./i.test(title+' '+body)) return error('Please remove web links to help prevent spam.');
    if (/^[a-f0-9]{36}$/.test(data.id) && body.startsWith('[By ')) {
      const match=body.match(/^\[By ([^\]\r\n]{1,40})\](?:\n|$)/);
      if (!match || (parent && !body.slice(match[0].length).trim())) return error('Check the display name or reply.');
    }
    if (rate.count>8) return error('Please wait a minute before posting again.',429);
    this.sql.exec('INSERT OR IGNORE INTO posts(id,parent,title,body,created) VALUES(?,?,?,?,?)',data.id,parent,title,body,now);
    return json({saved:true,id:data.id});
  }
}

