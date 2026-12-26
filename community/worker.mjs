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

const servicePath = '/service-requests';
const requestStatuses = ['Pending','In progress','On hold','Completed'];
const requestServices = new Set([
  'Plumber','Electrician','Auto Rickshaw','Barber','Aluminium Cupboards & Fabrication',
  'Plywood Cupboards & Carpentry','Inverter and Battery Service','AC Service','Appliance Repair'
]);
const digest = text=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
const isTrackingCode = code=>typeof code==='string' && /^[a-f0-9]{32}$/.test(code);
async function trackingDigestOf(code) {
  const bytes=new Uint8Array(await digest(code));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function readServicePayload(request) {
  const reader=request.body?.getReader();
  if (!reader) return null;
  const chunks=[];
  let size=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>2048) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Response(new Blob(chunks)).json().catch(()=>null);
}

export default {
  async fetch(request, env) {
    const path=new URL(request.url).pathname;
    if (path===servicePath) {
      if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
      if (request.method==='GET') {
        return json({
          version:2,
          available:typeof env.ADMIN_KEY==='string' && env.ADMIN_KEY.length>=24,
          services:[...requestServices],
          trackingIds:true
        });
      }
      if (request.method!=='POST') return error('Method not allowed',405);
      if (request.headers.get('Origin')!==origin) return error('Open the secure Namma Ujire site.',403);
      if (request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return error('Expected JSON');
      const board=env.BOARD.get(env.BOARD.idFromName('ujire'));
      return board.fetch(request);
    }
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
      const board=env.BOARD.get(env.BOARD.idFromName('ujire'));
      return board.fetch('https://internal/visit',{method:'POST',body:JSON.stringify({
        id:event.id,action,page,section:event.section,city:cf.city||'',region:cf.region||'',country:cf.country||''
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
      CREATE TABLE IF NOT EXISTS service_requests (
        id INTEGER PRIMARY KEY,
        tracking_digest TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL,
        locality TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        created INTEGER NOT NULL,
        updated INTEGER NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        service TEXT NOT NULL DEFAULT 'Plumber',
        tracking_code TEXT
      );
      CREATE INDEX IF NOT EXISTS service_requests_created ON service_requests(created);
    `);
    const requestColumns=this.sql.exec('PRAGMA table_info(service_requests)').toArray();
    if (!requestColumns.some(column=>column.name==='service')) {
      this.sql.exec("ALTER TABLE service_requests ADD COLUMN service TEXT NOT NULL DEFAULT 'Plumber'");
    }
    if (!requestColumns.some(column=>column.name==='tracking_code')) {
      this.sql.exec('ALTER TABLE service_requests ADD COLUMN tracking_code TEXT');
    }
    // Remove only the legacy address field values, preserving activity and vote records.
    const legacyActivity=this.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='activity'").toArray();
    if (legacyActivity.length) this.sql.exec('UPDATE activity SET ip=NULL WHERE ip IS NOT NULL');
    this.salt = ctx.storage.kv.get('salt') || crypto.randomUUID();
    ctx.storage.kv.put('salt',this.salt);
  }

  async alarm() {
    const now=Date.now();
    const today=Math.floor((now+19800000)/86400000);
    const legacyActivity=this.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='activity'").toArray();
    if (legacyActivity.length) this.sql.exec('DELETE FROM activity WHERE seen<=?',(today-6)*86400000-19800000-1);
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

  async adminAuthorized(key) {
    return typeof key==='string' && key.length<=256 &&
      typeof this.adminKey==='string' && this.adminKey.length>=24 &&
      crypto.subtle.timingSafeEqual(await digest(key),await digest(this.adminKey));
  }

  async serviceRequest(request) {
    const data=await readServicePayload(request);
    if (!data || typeof data!=='object') return error('Invalid request.');
    if (typeof this.adminKey!=='string' || this.adminKey.length<24) {
      return error('Plumbing requests are currently unavailable.',503);
    }

    if (data.action==='list' || data.action==='update') {
      if (!await this.adminAuthorized(data.adminKey)) return error('Incorrect admin key.',403);
      if (data.action==='list') {
        const before=data.before ?? 0;
        if (!Number.isSafeInteger(before) || before<0) return error('Invalid page.');
        const all=data.status==='All';
        if (!all && !requestStatuses.includes(data.status)) return error('Invalid status.');
        const code=data.code ?? '';
        if (code!=='' && !isTrackingCode(code)) return error('Enter a valid tracking ID.');
        const targetDigest=code?await trackingDigestOf(code):'';
        const rows=this.sql.exec(
          'SELECT id, service, phone, locality, status, created, updated, revision, tracking_code AS trackingId '+
          'FROM service_requests WHERE (?=0 OR id<?) AND (?=1 OR status=?) '+
          "AND (?='' OR tracking_digest=?) ORDER BY id DESC LIMIT 26",
          before,before,all?1:0,data.status,targetDigest,targetDigest).toArray();
        const items=rows.slice(0,25);
        if (code && items.length) {
          this.saveTrackingCode(targetDigest,code);
          items[0].trackingId=code;
        }
        return json({items,next:rows.length>25?items.at(-1).id:null,trackingLookup:true});
      }

      if (!Number.isSafeInteger(data.id) || data.id<1 ||
          !Number.isSafeInteger(data.revision) || data.revision<1 ||
          !requestStatuses.includes(data.status)) return error('Invalid status update.');
      const updated=this.sql.exec(
        'UPDATE service_requests SET status=?, updated=?, revision=revision+1 '+
        'WHERE id=? AND revision=? RETURNING id',
        data.status,Date.now(),data.id,data.revision).toArray();
      if (!updated.length) return error('This request changed. Refresh the queue before updating it.',409);
      return json({saved:true});
    }

    if (data.action!=='track' && data.action!=='create') return error('Invalid action.');
    if (!isTrackingCode(data.code)) return error('Enter a valid tracking code.');
    const trackingDigest=await trackingDigestOf(data.code);
    const track=()=>this.sql.exec(
      'SELECT service, status, created, updated FROM service_requests WHERE tracking_digest=?',
      trackingDigest).toArray()[0];
    if (data.action==='track') {
      const item=track();
      if (item) this.saveTrackingCode(trackingDigest,data.code);
      return item?json({item}):error('Request not found. Check your tracking code.',404);
    }

    // The original plumbing form did not send a service name.
    const requestedService=data.service ?? 'Plumber';
    const service=requestedService==='Auto rickshaw'?'Auto Rickshaw':requestedService;
    if (!requestServices.has(service)) return error('Choose a service from the list.');
    const phone=typeof data.phone==='string'?data.phone.trim().replace(/[ ()-]/g,''):'';
    const number=phone.replace(/^\+91(?=[0-9]{10}$)/,'');
    if (!/^[6-9][0-9]{9}$/.test(number)) return error('Enter a valid Indian mobile number.');
    const locality=typeof data.locality==='string'?data.locality.trim().replace(/\s+/g,' '):'';
    if (locality.length<2 || locality.length>120 || /[\u0000-\u001f\u007f]/u.test(locality)) {
      return error('Enter a locality or landmark in 2 to 120 characters.');
    }
    const existing=track();
    if (existing) {
      this.saveTrackingCode(trackingDigest,data.code);
      return json({item:existing});
    }
    const now=Date.now();
    const {count}=this.sql.exec('SELECT count(*) AS count FROM service_requests WHERE created>?',now-60000).one();
    if (count>=25) return error('The request queue is busy. Please try again in a minute.',429);
    this.sql.exec('INSERT INTO service_requests (tracking_digest,tracking_code,service,phone,locality,created,updated) VALUES (?,?,?,?,?,?,?)',
      trackingDigest,data.code,service,'+91'+number,locality,now,now);
    return json({item:track()},201);
  }

  saveTrackingCode(digestValue,code) {
    // Legacy bookings only stored a digest. Record the matching code when it is used.
    this.sql.exec('UPDATE service_requests SET tracking_code=? WHERE tracking_digest=? AND tracking_code IS NULL',
      code,digestValue);
  }

  async fetch(request) {
    if (new URL(request.url).pathname===servicePath) return this.serviceRequest(request);
    const day=Math.floor((Date.now()+19800000)/86400000); // IST
    if(new URL(request.url).pathname==='/visit'){
      const v=await request.json();
      const now=Date.now();
      this.sql.exec(`INSERT INTO usage_counts VALUES(?,?,?,1)
        ON CONFLICT(day,page,action) DO UPDATE SET hits=hits+1`,day,v.page,v.action);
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
      if (!await this.adminAuthorized(data.adminKey))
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
        return json({totals,locations,recent,usage});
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

