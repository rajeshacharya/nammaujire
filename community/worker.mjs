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
const adminSessionPath = '/admin-session';
const marketPath = '/marketplace';
const marketCategories = ['Furniture','Electronics','Appliances','Vehicles & parts','Tools & garden','Clothing','Books & study','Sports & hobbies','Other'];
const marketConditions = ['New','Like new','Good','Fair','Needs repair'];
const marketVisible = "'available','reserved','sold'";
const marketId = value=>typeof value==='string' && /^[a-f0-9-]{36}$/.test(value);
const marketKey = value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const marketEmail = value=>{
  if (typeof value!=='string') return '';
  const email=value.trim().toLowerCase();
  return email.length<=254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)?email:'';
};
const marketText = (value,max)=>typeof value==='string' && value.trim().length<=max?value.trim():'';
function requestWithVisit(row) {
  return {...row,visit:row.visit ? JSON.parse(row.visit) : null};
}

function confirmedVisit(input) {
  const name=typeof input?.name==='string'?input.name.trim():'';
  const {time,charge}=input??{};
  if (!name || name.length>80 || /[\u0000-\u001f\u007f]/u.test(name) ||
      typeof time!=='string' || !/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(time) ||
      !Number.isSafeInteger(charge) || charge<0 || charge>99999999) return null;
  // Keep the admin's IST wall time and validate the calendar date independently of host TZ.
  const date=new Date(time+'Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0,16)!==time) return null;
  return JSON.stringify({name,time,charge});
}

const requestStatuses = ['Pending','In progress','On hold','Completed'];
const requestServices = new Set([
  'Plumber','Electrician','Auto Rickshaw','Barber','Aluminium Cupboards & Fabrication',
  'Plywood Cupboards & Carpentry','Inverter and Battery Service','AC Service','Appliance Repair'
]);
const digest = text=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
const marketPasswordReady = env=>typeof env.DESCOPE_PROJECT_ID==='string' && /^[a-zA-Z0-9]{15,64}$/.test(env.DESCOPE_PROJECT_ID);
const randomToken = ()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),
  byte=>byte.toString(16).padStart(2,'0')).join('');
const isTrackingCode = code=>typeof code==='string' && /^[a-f0-9]{32}$/.test(code);
async function trackingDigestOf(code) {
  const bytes=new Uint8Array(await digest(code));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function readServicePayload(request,maxBytes=2048) {
  const reader=request.body?.getReader();
  if (!reader) return null;
  const chunks=[];
  let size=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>maxBytes) {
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
    if (path===marketPath || path.startsWith(marketPath+'/photo/')) {
      if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
      if (request.method==='GET' && path===marketPath) {
        return json({
          available:typeof env.ADMIN_KEY==='string' && env.ADMIN_KEY.length>=24,version:1,
          unreadMessages:true,passwordSignIn:marketPasswordReady(env),instantPublish:true
        });
      }
      const photo=request.method==='GET' && path.startsWith(marketPath+'/photo/');
      if (!photo && (path!==marketPath || request.method!=='POST' ||
          request.headers.get('Origin')!==origin ||
          request.headers.get('Content-Type')?.split(';')[0]!=='application/json')) {
        return error('Open the secure Namma Ujire marketplace.',403);
      }
      return env.BOARD.get(env.BOARD.idFromName('ujire-marketplace')).fetch(request);
    }
    if (path===adminSessionPath) {
      if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
      if (request.method!=='POST' || request.headers.get('Origin')!==origin ||
          request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return error('Forbidden',403);
      return env.BOARD.get(env.BOARD.idFromName('ujire')).fetch(request);
    }
    if (path===servicePath) {
      if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
      if (request.method==='GET') {
        return json({
          version:2,
          available:typeof env.ADMIN_KEY==='string' && env.ADMIN_KEY.length>=24,
          services:[...requestServices],
          trackingIds:true,
          visitDetails:true,accountBookings:marketPasswordReady(env)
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
    this.marketEmailSettings = env;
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
        tracking_code TEXT,
        account TEXT
      );
      CREATE INDEX IF NOT EXISTS service_requests_created ON service_requests(created);
      CREATE TABLE IF NOT EXISTS admin_sessions (
        digest TEXT PRIMARY KEY, key_digest TEXT NOT NULL
      ) WITHOUT ROWID;
    `);
    const requestColumns=this.sql.exec('PRAGMA table_info(service_requests)').toArray();
    if (!requestColumns.some(column=>column.name==='service')) {
      this.sql.exec("ALTER TABLE service_requests ADD COLUMN service TEXT NOT NULL DEFAULT 'Plumber'");
    }
    if (!requestColumns.some(column=>column.name==='tracking_code')) {
      this.sql.exec('ALTER TABLE service_requests ADD COLUMN tracking_code TEXT');
    }
    if (!requestColumns.some(column=>column.name==='account')) {
      this.sql.exec('ALTER TABLE service_requests ADD COLUMN account TEXT');
    }
    if (!requestColumns.some(column=>column.name==='visit')) {
      this.sql.exec('ALTER TABLE service_requests ADD COLUMN visit TEXT');
    }
    this.sql.exec('CREATE INDEX IF NOT EXISTS service_requests_account ON service_requests(account,id)');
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

  async adminSession(request) {
    const data=await readServicePayload(request);
    if (data?.action==='login') {
      if (!await this.adminAuthorized(data.key)) return error('Incorrect admin key.',403);
      const token=randomToken();
      const [sessionDigest,keyDigest]=await Promise.all([trackingDigestOf(token),trackingDigestOf(this.adminKey)]);
      this.storage.transactionSync(()=>{
        this.sql.exec('DELETE FROM admin_sessions WHERE key_digest!=?',keyDigest);
        this.sql.exec('INSERT INTO admin_sessions VALUES (?,?)',sessionDigest,keyDigest);
      });
      return json({token});
    }
    if (data?.action==='logout' && marketKey(data.session)) {
      this.sql.exec('DELETE FROM admin_sessions WHERE digest=?',await trackingDigestOf(data.session));
      return json({saved:true});
    }
    return error('Invalid admin session request.');
  }

  async validAdminSession(token) {
    if (!marketKey(token) || typeof this.adminKey!=='string' || this.adminKey.length<24) return false;
    const [sessionDigest,keyDigest]=await Promise.all([trackingDigestOf(token),trackingDigestOf(this.adminKey)]);
    return Boolean(this.sql.exec('SELECT 1 FROM admin_sessions WHERE digest=? AND key_digest=?',
      sessionDigest,keyDigest).toArray().length);
  }

  async adminRejection(data,market=false) {
    if (data.adminSession===undefined) {
      return await this.adminAuthorized(data.adminKey)?null:error('Incorrect admin key.',403);
    }
    let valid=false;
    if (marketKey(data.adminSession)) {
      if (market) {
        const namespace=this.marketEmailSettings.BOARD;
        const admin=namespace.get(namespace.idFromName('ujire'));
        const response=await admin.fetch('https://internal/verify-admin-session', {method:'POST',body:data.adminSession});
        if (response.status!==204 && response.status!==401) return error('Could not check your admin sign-in.',503);
        valid=response.status===204;
      } else valid=await this.validAdminSession(data.adminSession);
    }
    return valid?null:error('Admin sign-in is no longer valid. Sign in again.',401);
  }

  async serviceAccount(session) {
    if (!marketKey(session)) return null;
    const namespace=this.marketEmailSettings.BOARD;
    const market=namespace.get(namespace.idFromName('ujire-marketplace'));
    const response=await market.fetch('https://internal/service-account', {method:'POST',body:session});
    if (response.status===401) return null;
    if (!response.ok) throw Error('Service account lookup failed');
    return (await response.json()).account;
  }

  async serviceRequest(request) {
    const data=await readServicePayload(request);
    if (!data || typeof data!=='object') return error('Invalid request.');
    if (typeof this.adminKey!=='string' || this.adminKey.length<24) {
      return error('Service requests are currently unavailable.',503);
    }

    if (data.action==='list' || data.action==='update') {
      const rejection=await this.adminRejection(data);
      if (rejection) return rejection;
      if (data.action==='list') {
        const before=data.before ?? 0;
        if (!Number.isSafeInteger(before) || before<0) return error('Invalid page.');
        const all=data.status==='All';
        if (!all && !requestStatuses.includes(data.status)) return error('Invalid status.');
        const code=data.code ?? '';
        if (code!=='' && !isTrackingCode(code)) return error('Enter a valid tracking ID.');
        const targetDigest=code?await trackingDigestOf(code):'';
        const rows=this.sql.exec(
          'SELECT id, service, phone, locality, visit, status, created, updated, revision, tracking_code AS trackingId '+
          'FROM service_requests WHERE (?=0 OR id<?) AND (?=1 OR status=?) '+
          "AND (?='' OR tracking_digest=?) ORDER BY id DESC LIMIT 26",
          before,before,all?1:0,data.status,targetDigest,targetDigest).toArray();
        const items=rows.slice(0,25).map(requestWithVisit);
        if (code && items.length) {
          this.saveTrackingCode(targetDigest,code);
          items[0].trackingId=code;
        }
        return json({items,next:rows.length>25?items.at(-1).id:null,trackingLookup:true});
      }

      if (!Number.isSafeInteger(data.id) || data.id<1 ||
          !Number.isSafeInteger(data.revision) || data.revision<1 ||
          !requestStatuses.includes(data.status)) return error('Invalid status update.');
      // Omitted visit preserves the assignment for older status-only clients.
      const changeVisit=Object.hasOwn(data,'visit');
      const visit=confirmedVisit(data.visit);
      if (changeVisit && data.visit!==null && !visit) {
        return error('Enter the technician name, valid visit date and time, and charge.');
      }
      const updated=this.sql.exec(
        'UPDATE service_requests SET status=?, visit=CASE WHEN ? THEN ? ELSE visit END, updated=?, revision=revision+1 '+
        'WHERE id=? AND revision=? RETURNING id',
        data.status,changeVisit?1:0,visit,Date.now(),data.id,data.revision).toArray();
      if (!updated.length) return error('This request changed. Refresh the queue before updating it.',409);
      return json({saved:true});
    }

    if (!['track','create','mine','claim'].includes(data.action)) return error('Invalid action.');
    const requiresAccount=data.action!=='track';
    let account=null;
    if (requiresAccount || data.session) {
      try {
        account=await this.serviceAccount(data.session);
      } catch {
        return error('Could not check your sign-in. Please try again.',503);
      }
      if (!account) return error('Log in to manage your service requests.',401);
    }

    if (data.action==='mine') {
      const before=data.before ?? 0;
      if (!Number.isSafeInteger(before) || before<0) return error('Invalid page.');
      const rows=this.sql.exec(
        'SELECT id, service, locality, visit, status, created, updated, tracking_code AS trackingId '+
        'FROM service_requests WHERE account=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT 26',
        account,before,before).toArray();
      const items=rows.slice(0,25).map(requestWithVisit);
      return json({items,next:rows.length>25?items.at(-1).id:null});
    }

    if (!isTrackingCode(data.code)) return error('Enter a valid tracking code.');
    const trackingDigest=await trackingDigestOf(data.code);
    const track=()=>this.sql.exec(
      'SELECT service, status, created, updated FROM service_requests WHERE tracking_digest=? '+
      'AND (account IS NULL OR account=?)',
      trackingDigest,account).toArray()[0];
    if (data.action==='track') {
      const item=track();
      if (item) this.saveTrackingCode(trackingDigest,data.code);
      return item?json({item}):error('Request not found. Check your tracking code or sign in to the account that booked it.',404);
    }
    if (data.action==='claim') {
      const claimed=this.sql.exec(
        'UPDATE service_requests SET account=?, tracking_code=COALESCE(tracking_code,?) '+
        'WHERE tracking_digest=? AND (account IS NULL OR account=?) RETURNING id',
        account,data.code,trackingDigest,account).toArray();
      return claimed.length?json({saved:true}):error('This booking could not be added. Check your tracking code.',404);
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
    const existing=this.sql.exec('SELECT account, service, status, created, updated FROM service_requests WHERE tracking_digest=?',
      trackingDigest).toArray()[0];
    if (existing) {
      const {account:owner,...item}=existing;
      return owner===account?json({item}):error('Start a new request and try again.',409);
    }
    const now=Date.now();
    const {count}=this.sql.exec('SELECT count(*) AS count FROM service_requests WHERE created>?',now-60000).one();
    if (count>=25) return error('The request queue is busy. Please try again in a minute.',429);
    this.sql.exec(
      'INSERT INTO service_requests (tracking_digest,tracking_code,service,phone,locality,created,updated,account) VALUES (?,?,?,?,?,?,?,?)',
      trackingDigest,data.code,service,'+91'+number,locality,now,now,account);
    return json({item:track()},201);
  }

  saveTrackingCode(digestValue,code) {
    // Legacy bookings only stored a digest. Record the matching code when it is used.
    this.sql.exec('UPDATE service_requests SET tracking_code=? WHERE tracking_digest=? AND tracking_code IS NULL',
      code,digestValue);
  }

  setupMarket() {
    if (this.marketReady) return;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS market_listings (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
        category TEXT NOT NULL, condition TEXT NOT NULL, price INTEGER NOT NULL, locality TEXT NOT NULL,
        seller TEXT NOT NULL, status TEXT NOT NULL, photoCount INTEGER NOT NULL, created INTEGER NOT NULL,
        updated INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS market_public ON market_listings(status,created);
      CREATE INDEX IF NOT EXISTS market_owner ON market_listings(owner,created);
      CREATE TABLE IF NOT EXISTS market_photos (
        listing TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
        position INTEGER NOT NULL, jpeg BLOB NOT NULL, PRIMARY KEY(listing,position)
      );
      CREATE TABLE IF NOT EXISTS market_reports (
        listing TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
        reporter TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL,
        PRIMARY KEY(listing,reporter)
      );
      CREATE TABLE IF NOT EXISTS market_threads (
        id TEXT PRIMARY KEY, listing TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
        buyer TEXT NOT NULL, buyerName TEXT NOT NULL, updated INTEGER NOT NULL,
        buyerRead INTEGER NOT NULL DEFAULT 0, sellerRead INTEGER NOT NULL DEFAULT 0, UNIQUE(listing,buyer)
      );
      CREATE INDEX IF NOT EXISTS market_buyer ON market_threads(buyer,updated);
      CREATE TABLE IF NOT EXISTS market_messages (
        id INTEGER PRIMARY KEY, thread TEXT NOT NULL REFERENCES market_threads(id) ON DELETE CASCADE,
        side TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS market_thread_messages ON market_messages(thread,id);
      CREATE TABLE IF NOT EXISTS market_accounts (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, username TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS market_sessions (
        digest TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES market_accounts(id), created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS market_email_challenges (
        email TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL, first_name TEXT NOT NULL,
        sent INTEGER NOT NULL, window INTEGER NOT NULL, sends INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, busy_until INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS market_email_budget (day INTEGER PRIMARY KEY, sends INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS market_password_attempts (email TEXT PRIMARY KEY, window INTEGER NOT NULL, attempts INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS market_claims (
        legacy TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES market_accounts(id)
      );
      CREATE INDEX IF NOT EXISTS market_claims_account ON market_claims(account);
      CREATE VIEW IF NOT EXISTS market_owned_listings AS SELECT l.*,coalesce(c.account,l.owner) AS principal
        FROM market_listings l LEFT JOIN market_claims c ON c.legacy=l.owner;
      CREATE VIEW IF NOT EXISTS market_owned_threads AS SELECT t.*,coalesce(c.account,t.buyer) AS buyerPrincipal
        FROM market_threads t LEFT JOIN market_claims c ON c.legacy=t.buyer;
    `);
    const threadColumns=this.sql.exec('PRAGMA table_info(market_threads)').toArray();
    if (!threadColumns.some(column=>column.name==='buyerRead')) {
      this.sql.exec('ALTER TABLE market_threads ADD COLUMN buyerRead INTEGER NOT NULL DEFAULT 0');
    }
    if (!threadColumns.some(column=>column.name==='sellerRead')) {
      this.sql.exec('ALTER TABLE market_threads ADD COLUMN sellerRead INTEGER NOT NULL DEFAULT 0');
    }
    const accountColumns=this.sql.exec('PRAGMA table_info(market_accounts)').toArray();
    if (!accountColumns.some(column=>column.name==='descope_id')) {
      this.sql.exec('ALTER TABLE market_accounts ADD COLUMN descope_id TEXT');
    }
    this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS market_descope_account ON market_accounts(descope_id)');
    this.marketReady=true;
  }

  marketPhoto(path) {
    const [,listing,position]=path.match(/^\/marketplace\/photo\/([a-f0-9-]{36})\/([0-3])$/) || [];
    if (!listing) return error('Photo not found.',404);
    const row=this.sql.exec(`
      SELECT p.jpeg FROM market_photos p JOIN market_listings l ON l.id=p.listing
      WHERE p.listing=? AND p.position=? AND l.status IN (${marketVisible})
    `,listing,Number(position)).toArray()[0];
    if (!row) return error('Photo not found.',404);
    return new Response(row.jpeg,{
      headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}
    });
  }

  marketBrowse(data) {
    const clauses=[data.sold?"status='sold'":"status IN ('available','reserved')"];
    const params=[];
    const keyword=marketText(data.q,80).toLowerCase();
    if (keyword) {
      clauses.push("instr(lower(title || ' ' || locality || ' ' || description), ?) > 0");
      params.push(keyword);
    }
    if (marketCategories.includes(data.category)) {
      clauses.push('category=?');
      params.push(data.category);
    }
    const sorts={newest:'created DESC,id DESC',low:'price ASC,created DESC,id DESC',high:'price DESC,created DESC,id DESC'};
    const sort=Object.hasOwn(sorts,data.sort)?sorts[data.sort]:sorts.newest;
    const offset=Number.isSafeInteger(data.offset) && data.offset>=0 && data.offset<=240?data.offset:0;
    const rows=this.sql.exec(`
      SELECT id,title,category,condition,price,locality,status,photoCount,created,updated FROM market_listings
      WHERE ${clauses.join(' AND ')} ORDER BY ${sort} LIMIT 25 OFFSET ?
    `,...params,offset).toArray();
    return json({items:rows.slice(0,24),next:rows.length>24 && offset<240?offset+24:null});
  }

  marketPhotos(photos) {
    if (!Array.isArray(photos) || photos.length>4) return null;
    const jpeg=[];
    for (const photo of photos) {
      if (typeof photo!=='string' || photo.length>190000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo)) return null;
      try {
        const bytes=Uint8Array.from(atob(photo),char=>char.charCodeAt(0));
        if (bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255 ||
            bytes.at(-2)!==255 || bytes.at(-1)!==217) return null;
        jpeg.push(bytes.buffer);
      } catch {
        return null;
      }
    }
    return jpeg;
  }

  saveMarketListing(data,owner) {
    const title=marketText(data.title,85);
    const description=marketText(data.description,1200);
    const locality=marketText(data.locality,65);
    const seller=marketText(data.seller,40);
    if (title.length<4 || description.length<10 || locality.length<2 || seller.length<2 ||
        !marketCategories.includes(data.category) || !marketConditions.includes(data.condition) ||
        !Number.isSafeInteger(data.price) || data.price<0 || data.price>100000000 ||
        /https?:\/\/|www\.|(?:\+91[ -]?)?[6-9]\d{9}\b/i.test([title,description,locality,seller].join(' '))) {
      return error('Check the listing details. Leave out phone numbers and links.');
    }
    const now=Date.now();
    const photos=data.photos===undefined && data.action==='edit'?undefined:this.marketPhotos(data.photos);
    if (photos===null) return error('Choose up to four supported photos.');
    if (data.action==='edit') {
      if (!marketId(data.id) || !Number.isSafeInteger(data.revision)) return error('Invalid listing.');
      return this.storage.transactionSync(()=>{
        const edited=this.sql.exec(`
          UPDATE market_listings SET title=?,description=?,category=?,condition=?,price=?,locality=?,seller=?,
            status=CASE WHEN status='pending' THEN 'available' ELSE status END,
            updated=?,revision=revision+1,photoCount=coalesce(?,photoCount)
          WHERE id=? AND id IN (SELECT id FROM market_owned_listings WHERE principal=?)
            AND revision=? AND status IN ('pending','available','reserved') RETURNING status
        `,title,description,data.category,data.condition,data.price,locality,seller,now,photos?.length??null,
          data.id,owner,data.revision).toArray();
        if (!edited.length) return error('This listing changed. Refresh your listings.',409);
        if (photos) {
          this.sql.exec('DELETE FROM market_photos WHERE listing=?',data.id);
          photos.forEach((jpeg,position)=>this.sql.exec('INSERT INTO market_photos VALUES (?,?,?)',data.id,position,jpeg));
        }
        return json({id:data.id,status:edited[0].status});
      });
    }
    if (!marketId(data.id)) return error('Invalid listing.');
    const existing=this.sql.exec('SELECT id,status FROM market_owned_listings WHERE id=? AND principal=?',data.id,owner).toArray()[0];
    if (existing) return json(existing);
    const recent=this.sql.exec(`
      SELECT count(*) AS hits FROM market_owned_listings WHERE principal=? AND created>?
    `,owner,now-86400000).one().hits;
    if (recent>=8) return error('Please wait before posting more listings.',429);
    this.storage.transactionSync(()=>{
      this.sql.exec(`
        INSERT INTO market_listings
          (id,owner,title,description,category,condition,price,locality,seller,status,photoCount,created,updated)
        VALUES (?,?,?,?,?,?,?,?,?,'available',?,?,?)
      `,data.id,owner,title,description,data.category,data.condition,data.price,locality,seller,photos.length,now,now);
      photos.forEach((jpeg,position)=>this.sql.exec('INSERT INTO market_photos VALUES (?,?,?)',data.id,position,jpeg));
    });
    return json({id:data.id,status:'available'},201);
  }

  marketAdmin(data) {
    if (data.action==='admin-list') {
      return json({items:this.sql.exec(`
        SELECT l.id,l.title,l.description,l.seller,l.price,l.locality,l.status,l.photoCount,l.created,
          (SELECT count(*) FROM market_reports WHERE listing=l.id) AS reports,
          (SELECT group_concat(DISTINCT reason) FROM market_reports WHERE listing=l.id) AS reasons
        FROM market_listings l WHERE l.status='pending' OR EXISTS (SELECT 1 FROM market_reports WHERE listing=l.id)
        ORDER BY l.updated DESC LIMIT 60
      `).toArray()});
    }
    if (!marketId(data.id) || !['approve','remove','dismiss'].includes(data.decision)) return error('Invalid moderation action.');
    const existing=this.sql.exec('SELECT status FROM market_listings WHERE id=?',data.id).toArray()[0];
    if (!existing) return error('Listing not found.',404);
    if (data.decision==='approve' && existing.status!=='pending') return error('This listing is no longer pending.',409);
    this.storage.transactionSync(()=>{
      if (data.decision!=='dismiss') {
        this.sql.exec('UPDATE market_listings SET status=?,updated=?,revision=revision+1 WHERE id=?',
          data.decision==='approve'?'available':'removed',Date.now(),data.id);
      }
      this.sql.exec('DELETE FROM market_reports WHERE listing=?',data.id);
    });
    return json({saved:true});
  }

  marketUnread(owner) {
    return this.sql.exec(`
      SELECT count(*) AS count,coalesce(max(m.id),0) AS latest
      FROM market_owned_threads t JOIN market_owned_listings l ON l.id=t.listing
      JOIN market_messages m ON m.thread=t.id
      WHERE (t.buyerPrincipal=? AND m.side='seller' AND m.id>t.buyerRead)
         OR (l.principal=? AND m.side='buyer' AND m.id>t.sellerRead)
    `,owner,owner).one();
  }

  marketMessage(data,owner) {
    if (data.action==='unread') return json(this.marketUnread(owner));
    if (data.action==='inbox') {
      return json({items:this.sql.exec(`
        SELECT t.id,t.listing,l.title,t.updated,
          CASE WHEN t.buyerPrincipal=? THEN l.seller ELSE t.buyerName END AS contact,
          (SELECT count(*) FROM market_messages m WHERE m.thread=t.id AND (
            (t.buyerPrincipal=? AND m.side='seller' AND m.id>t.buyerRead)
            OR (l.principal=? AND m.side='buyer' AND m.id>t.sellerRead)
          )) AS unread
        FROM market_owned_threads t JOIN market_owned_listings l ON l.id=t.listing
        WHERE t.buyerPrincipal=? OR l.principal=? ORDER BY t.updated DESC LIMIT 80
      `,owner,owner,owner,owner,owner).toArray()});
    }
    if (data.action==='conversation' || data.action==='reply' || data.action==='read') {
      if (!marketId(data.thread)) return error('Conversation not found.',404);
      const thread=this.sql.exec(`
        SELECT t.id,t.listing,l.title,l.status,CASE WHEN t.buyerPrincipal=? THEN 'buyer' ELSE 'seller' END AS side
        FROM market_owned_threads t JOIN market_owned_listings l ON l.id=t.listing
        WHERE t.id=? AND (t.buyerPrincipal=? OR l.principal=?)
      `,owner,data.thread,owner,owner).toArray()[0];
      if (!thread) return error('Conversation not found.',404);
      if (data.action==='conversation') {
        const messages=this.sql.exec(`
          SELECT id,side,body,created FROM market_messages WHERE thread=? ORDER BY id DESC LIMIT 100
        `,thread.id).toArray().reverse();
        return json({thread,messages});
      }
      if (data.action==='read') {
        if (!Number.isSafeInteger(data.through) || data.through<1) return error('Invalid read position.');
        const {through}=this.sql.exec(`
          SELECT coalesce(max(id),0) AS through FROM market_messages
          WHERE thread=? AND side!=? AND id<=?
        `,thread.id,thread.side,data.through).one();
        const column=thread.side==='buyer'?'buyerRead':'sellerRead';
        this.sql.exec(`UPDATE market_threads SET ${column}=max(${column},?) WHERE id=?`,through,thread.id);
        return json(this.marketUnread(owner));
      }
      if (thread.status==='removed') return error('Messaging is closed for this listing.',409);
      return this.addMarketMessage(thread.id,thread.side,data.body,owner);
    }
    if (data.action==='contact') {
      const buyerName=marketText(data.name,40);
      const body=marketText(data.body,700);
      if (buyerName.length<2 || !marketId(data.listing) || !body) return error('Enter your name and a message.');
      const listing=this.sql.exec(`
        SELECT principal FROM market_owned_listings WHERE id=? AND status IN ('available','reserved')
      `,data.listing).toArray()[0];
      if (!listing || listing.principal===owner) return error('You cannot contact the seller for this listing.');
      const thread=this.sql.exec('SELECT id FROM market_owned_threads WHERE listing=? AND buyerPrincipal=? ORDER BY updated DESC LIMIT 1',data.listing,owner).toArray()[0];
      if (thread) return this.addMarketMessage(thread.id,'buyer',body,owner);
      const id=crypto.randomUUID();
      return this.storage.transactionSync(()=>{
        const count=this.sql.exec('SELECT count(*) AS hits FROM market_threads WHERE buyer=?',owner).one().hits;
        if (count>=100) return error('You have reached the conversation limit.',429);
        const result=this.addMarketMessage(id,'buyer',body,owner,()=>{
          this.sql.exec('INSERT INTO market_threads (id,listing,buyer,buyerName,updated) VALUES (?,?,?,?,?)',
            id,data.listing,owner,buyerName,Date.now());
        });
        return result;
      });
    }
    return error('Unknown marketplace action.');
  }

  addMarketMessage(thread,side,value,owner,initializeThread) {
    const body=marketText(value,700);
    if (!body) return error('Enter a message of up to 700 characters.');
    const now=Date.now();
    this.sql.exec('DELETE FROM limits WHERE started<?',now-60000);
    const rate=this.sql.exec(`
      INSERT INTO limits VALUES(?,?,1) ON CONFLICT(visitor) DO UPDATE SET count=count+1 RETURNING count
    `,'market-chat:'+owner,now).one().count;
    if (rate>12) return error('Please wait before sending another message.',429);
    initializeThread?.();
    this.sql.exec('INSERT INTO market_messages(thread,side,body,created) VALUES (?,?,?,?)',thread,side,body,now);
    this.sql.exec('UPDATE market_threads SET updated=? WHERE id=?',now,thread);
    return json({saved:true,thread});
  }

  async marketRequest(request) {
    this.setupMarket();
    if (request.method==='GET') return this.marketPhoto(new URL(request.url).pathname);
    const data=await readServicePayload(request,790000);
    if (!data || typeof data!=='object') return error('Invalid marketplace request.');
    if (data.action==='browse') return this.marketBrowse(data);
    if (data.action==='saved') {
      if (!Array.isArray(data.ids) || data.ids.length>40 || !data.ids.every(marketId)) return error('Invalid saved listings.');
      if (!data.ids.length) return json({items:[]});
      const rows=this.sql.exec(`
        SELECT id,title,category,condition,price,locality,status,photoCount,created,updated
        FROM market_listings WHERE status IN (${marketVisible}) AND id IN (${data.ids.map(()=>'?').join(',')})
      `,...data.ids).toArray();
      const byId=new Map(rows.map(row=>[row.id,row]));
      return json({items:[...new Set(data.ids)].map(id=>byId.get(id)).filter(Boolean)});
    }
    if (data.action==='detail') {
      if (!marketId(data.id)) return error('Listing not found.',404);
      const item=this.sql.exec(`
        SELECT id,title,description,category,condition,price,locality,seller,status,photoCount,created,updated
        FROM market_listings WHERE id=? AND status IN (${marketVisible})
      `,data.id).toArray()[0];
      return item?json({item}):error('Listing not found.',404);
    }
    if (data.action==='admin-list' || data.action==='admin-review' || data.action==='admin-photo') {
      const rejection=await this.adminRejection(data,true);
      if (rejection) return rejection;
      if (data.action==='admin-photo') {
        if (!marketId(data.id) || !Number.isInteger(data.position) || data.position<0 || data.position>3) return error('Invalid photo.');
        const row=this.sql.exec('SELECT jpeg FROM market_photos WHERE listing=? AND position=?',data.id,data.position).toArray()[0];
        return row?new Response(row.jpeg,{headers:{...headers,'Content-Type':'image/jpeg'}}):error('Photo not found.',404);
      }
      return this.marketAdmin(data);
    }
    if (data.action==='auth-send') return this.sendMarketCode(data);
    if (data.action==='auth-verify') return this.verifyMarketCode(data);
    if (data.action==='auth-password') return this.signInMarketPassword(data);
    const account=await this.marketSession(data.session);
    if (data.action==='auth-me') return account?json({username:account.username}):error('Sign in to Marketplace.',401);
    if (data.action==='auth-logout') {
      if (account) this.sql.exec('DELETE FROM market_sessions WHERE digest=?',account.sessionDigest);
      return json({saved:true});
    }
    if (data.action==='auth-claim') {
      if (!account) return error('Sign in to Marketplace.',401);
      if (!marketKey(data.recovery)) return error('Enter the complete recovery code.');
      return this.claimMarketplace(account.id,await trackingDigestOf(data.recovery));
    }
    const owner=account?.id;
    if (!owner) return error('Sign in with your email to continue.',401);
    if (data.action==='create' || data.action==='edit') return this.saveMarketListing(data,owner);
    if (data.action==='mine') {
      return json({items:this.sql.exec(`
        SELECT id,title,description,category,condition,price,locality,seller,status,photoCount,revision
        FROM market_owned_listings WHERE principal=? AND status!='removed' ORDER BY updated DESC LIMIT 80
      `,owner).toArray()});
    }
    if (data.action==='status') {
      if (!marketId(data.id) || !Number.isSafeInteger(data.revision) ||
          !['available','reserved','sold','removed'].includes(data.status)) return error('Invalid listing update.');
      const updated=this.sql.exec(`
        UPDATE market_listings SET status=?,updated=?,revision=revision+1
        WHERE id=? AND id IN (SELECT id FROM market_owned_listings WHERE principal=?)
          AND revision=? AND status!='removed' AND (status!='pending' OR ? IN ('available','removed'))
        RETURNING id
      `,data.status,Date.now(),data.id,owner,data.revision,data.status).toArray();
      return updated.length?json({saved:true}):error('This listing changed. Refresh your listings.',409);
    }
    if (data.action==='report') {
      if (!marketId(data.id) || !['Misleading listing','Prohibited item','Spam','Other concern'].includes(data.reason)) return error('Choose a report reason.');
      this.sql.exec(`
        INSERT OR IGNORE INTO market_reports(listing,reporter,reason,created)
        SELECT id,?,?,? FROM market_listings WHERE id=? AND status IN (${marketVisible})
      `,owner,data.reason,Date.now(),data.id);
      return json({saved:true});
    }
    return this.marketMessage(data,owner);
  }

  async marketSession(token) {
    if (!marketKey(token)) return null;
    const sessionDigest=await trackingDigestOf(token);
    const row=this.sql.exec(`
      SELECT a.id,a.username FROM market_sessions s JOIN market_accounts a ON a.id=s.account
      WHERE s.digest=? AND a.descope_id IS NOT NULL
    `,sessionDigest).toArray()[0];
    return row?{...row,sessionDigest}:null;
  }

  claimMarketplace(account,legacy) {
    return this.storage.transactionSync(()=>{
      const claim=this.sql.exec('SELECT account FROM market_claims WHERE legacy=?',legacy).toArray()[0];
      if (claim) return claim.account===account?json({linked:true}):error('This access code was already linked to another account.',409);
      const records=this.sql.exec(`
        SELECT 1 FROM market_listings WHERE owner=? UNION ALL SELECT 1 FROM market_threads WHERE buyer=? LIMIT 1
      `,legacy,legacy).toArray();
      if (!records.length) return error('No earlier listings or messages were found for this access code.',404);
      this.sql.exec('INSERT INTO market_claims VALUES (?,?)',legacy,account);
      return json({linked:true});
    });
  }

  async descope(path,body,refresh) {
    const project=this.marketEmailSettings.DESCOPE_PROJECT_ID;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    try {
      const response=await fetch('https://api.descope.com'+path,{
        method:'POST',redirect:'manual',signal:controller.signal,
        headers:{
          'Content-Type':'application/json',Accept:'application/json',
          'User-Agent':'Namma-Ujire-Marketplace/1.0',
          Authorization:'Bearer '+project+(refresh?':'+refresh:'')
        },
        body:JSON.stringify(body)
      });
      const data=await response.json().catch(()=>null);
      if (response.status>=500 || (response.status>=300 && response.status<400) || (!data && !response.ok)) {
        const status=response.status;
        return {ok:false,status,unavailable:'D'+status};
      }
      if (data?.errorCode==='E061001') {
        return {ok:false,status:response.status,unavailable:'D-METHOD'};
      }
      return {ok:response.ok,status:response.status,data};
    } catch {
      return {ok:false,status:503,unavailable:controller.signal.aborted?'D-TIMEOUT':'D-CONNECTION'};
    } finally {
      clearTimeout(timeout);
    }
  }

  authAccount(email) {
    return this.sql.exec('SELECT id,username,descope_id FROM market_accounts WHERE email=?',email).toArray()[0];
  }

  async startMarketSession(account) {
    const token=randomToken();
    const sessionDigest=await trackingDigestOf(token);
    this.sql.exec('INSERT INTO market_sessions VALUES (?,?,?)',sessionDigest,account.id,Date.now());
    return json({token,username:account.username});
  }

  async sendMarketCode(data) {
    if (!marketPasswordReady(this.marketEmailSettings)) return error('Email verification is not configured yet.',503);
    const email=marketEmail(data.email);
    const firstName=marketText(data.firstName,40);
    const purpose=data.mode;
    if (!email || !['signup','reset'].includes(purpose)) return error('Enter a valid email address.');
    if (purpose==='signup' && (!firstName || /[\u0000-\u001f\u007f]/u.test(firstName))) {
      return error('Enter your first name.');
    }
    const now=Date.now();
    const day=Math.floor(now/86400000);
    const challenge=crypto.randomUUID();
    const reserved=this.storage.transactionSync(()=>{
      const previous=this.sql.exec('SELECT sent,window,sends,busy_until FROM market_email_challenges WHERE email=?',email).toArray()[0];
      const sameHour=previous && now-previous.window<3600000;
      if (previous && (previous.busy_until>now || now-previous.sent<60000 || (sameHour && previous.sends>=3))) return false;
      const total=this.sql.exec('SELECT sends FROM market_email_budget WHERE day=?',day).toArray()[0]?.sends ?? 0;
      if (total>=300) return false;
      this.sql.exec('DELETE FROM market_email_challenges WHERE sent<?',now-86400000);
      this.sql.exec('DELETE FROM market_email_budget WHERE day<?',day-2);
      this.sql.exec(`
        INSERT INTO market_email_budget VALUES (?,1) ON CONFLICT(day) DO UPDATE SET sends=sends+1
      `,day);
      this.sql.exec(`
        INSERT INTO market_email_challenges (email,challenge,purpose,first_name,sent,window,sends,busy_until)
        VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(email) DO UPDATE SET challenge=excluded.challenge,purpose=excluded.purpose,
          first_name=excluded.first_name,sent=excluded.sent,window=excluded.window,sends=excluded.sends,
          attempts=0,busy_until=excluded.busy_until
      `,email,challenge,purpose,purpose==='signup'?firstName:'',now,sameHour?previous.window:now,
        sameHour?previous.sends+1:1,now+15000);
      return true;
    });
    if (!reserved) return error('Please wait before requesting another code.',429);
    const existing=this.authAccount(email)?.descope_id;
    let sent=false;
    try {
      if (purpose==='signup'?!existing:Boolean(existing)) {
        const route=purpose==='signup'?'/v1/auth/otp/signup-in/email':'/v1/auth/otp/signin/email';
        const result=await this.descope(route,{loginId:email});
        if (result.status===429) return error('Please wait before requesting another code.',429);
        if (result.unavailable) return error('Could not send a verification code. Reference '+result.unavailable+'.',503);
        sent=result.ok;
      }
    } catch {
      return error('We could not send a code right now. Please try again later.',503);
    } finally {
      this.sql.exec('UPDATE market_email_challenges SET busy_until=0,attempts=? WHERE email=? AND challenge=?',
        sent?0:5,email,challenge);
    }
    // Give the same response for registered and unregistered addresses.
    return json({challenge});
  }

  async verifyMarketCode(data) {
    if (!marketPasswordReady(this.marketEmailSettings)) return error('Email verification is not configured yet.',503);
    const email=marketEmail(data.email);
    if (!email || !marketId(data.challenge) || typeof data.code!=='string' || !/^[0-9]{6}$/.test(data.code)) {
      return error('Enter the six-digit code from your email.');
    }
    if (typeof data.password!=='string' || data.password.length<6 || data.password.length>64) {
      return error('Use a password between 6 and 64 characters.');
    }
    const invalid=()=>error('The code is incorrect or expired. Try again or request a new code.');
    const now=Date.now();
    const challenge=this.sql.exec(`
      UPDATE market_email_challenges SET attempts=attempts+1,busy_until=?
      WHERE email=? AND challenge=? AND attempts<5 AND sent>=? AND busy_until<=?
      RETURNING purpose,first_name
    `,now+35000,email,data.challenge,now-600000,now).toArray()[0];
    if (!challenge) return invalid();
    let used=false;
    try {
      const verified=await this.descope('/v1/auth/otp/verify/email',{loginId:email,code:data.code});
      if (verified.unavailable) return error('Could not check your verification code. Reference '+verified.unavailable+'.',503);
      if (!verified.ok) return invalid();
      used=true;
      const profile=verified.data?.user;
      if (profile?.verifiedEmail!==true || profile.test===true || marketEmail(profile.email)!==email ||
          typeof profile.userId!=='string' || !profile.userId || !verified.data.refreshJwt) return invalid();
      const existing=this.authAccount(email);
      if (challenge.purpose==='reset' && existing?.descope_id!==profile.userId) return invalid();
      if (challenge.purpose==='signup' && existing?.descope_id) return error('This address already has a Marketplace account. Please log in.',409);
      const changed=await this.descope('/v1/auth/password/update',
        {loginId:email,newPassword:data.password},verified.data.refreshJwt);
      if (changed.unavailable) return error('Could not set your password. Request a new code. Reference '+changed.unavailable+'.',503);
      if (!changed.ok) return error('The password was not accepted. Choose a different password and request a new code.');
      if (challenge.purpose==='reset') {
        if (data.logoutOtherSessions===true) this.sql.exec('DELETE FROM market_sessions WHERE account=?',existing.id);
        return json({reset:true});
      }
      const account=this.storage.transactionSync(()=>{
        const current=this.authAccount(email);
        if (current?.descope_id && current.descope_id!==profile.userId) return null;
        if (current) this.sql.exec('UPDATE market_accounts SET username=?,descope_id=? WHERE id=?',
          challenge.first_name,profile.userId,current.id);
        else this.sql.exec('INSERT INTO market_accounts(id,email,username,descope_id) VALUES (?,?,?,?)',
          'acct:'+crypto.randomUUID(),email,challenge.first_name,profile.userId);
        return this.authAccount(email);
      });
      if (!account) return error('Could not link this Marketplace account.',409);
      return this.startMarketSession(account);
    } catch {
      return error('Could not finish verification. Try again or request a new code.',503);
    } finally {
      this.sql.exec(`
        UPDATE market_email_challenges SET busy_until=0,attempts=CASE WHEN ? THEN 5 ELSE attempts END
        WHERE email=? AND challenge=?
      `,used?1:0,email,data.challenge);
    }
  }

  async signInMarketPassword(data) {
    if (!marketPasswordReady(this.marketEmailSettings)) return error('Marketplace login is not configured yet.',503);
    const email=marketEmail(data.email);
    if (!email || typeof data.password!=='string' || !data.password || data.password.length>128) {
      return error('Enter your email address and password.');
    }
    const now=Date.now();
    const allowed=this.storage.transactionSync(()=>{
      this.sql.exec('DELETE FROM market_password_attempts WHERE window<?',now-900000);
      const previous=this.sql.exec('SELECT attempts FROM market_password_attempts WHERE email=?',email).toArray()[0];
      if (previous?.attempts>=10) return false;
      this.sql.exec(`
        INSERT INTO market_password_attempts VALUES (?,?,1)
        ON CONFLICT(email) DO UPDATE SET attempts=attempts+1
      `,email,now);
      return true;
    });
    if (!allowed) return error('Too many login attempts. Please try again in 15 minutes.',429);
    const account=this.authAccount(email);
    try {
      const result=await this.descope('/v1/auth/password/signin',{loginId:email,password:data.password});
      if (result.unavailable) return error('Marketplace login is temporarily unavailable. Reference '+result.unavailable+'.',503);
      const profile=result.data?.user;
      if (!result.ok || profile?.verifiedEmail!==true || profile.test===true ||
          marketEmail(profile.email)!==email || !account?.descope_id || account.descope_id!==profile.userId) {
        return error('Email or password is incorrect. Have you verified your email?',401);
      }
    } catch {return error('Marketplace login is temporarily unavailable. Please try again.',503);}
    this.sql.exec('DELETE FROM market_password_attempts WHERE email=?',email);
    return this.startMarketSession(account);
  }

  async fetch(request) {
    if (new URL(request.url).pathname.startsWith(marketPath)) return this.marketRequest(request);
    if (new URL(request.url).pathname===servicePath) return this.serviceRequest(request);
    if (new URL(request.url).pathname===adminSessionPath) return this.adminSession(request);
    if (request.url==='https://internal/verify-admin-session' && request.method==='POST') {
      return new Response(null,{status:await this.validAdminSession(await request.text())?204:401});
    }
    // The public fetch handler does not forward this internal session lookup.
    if (request.url==='https://internal/service-account' && request.method==='POST') {
      this.setupMarket();
      const account=await this.marketSession(await request.text());
      return account?json({account:account.id}):error('Sign in required.',401);
    }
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
      const rejection=await this.adminRejection(data);
      if (rejection) return rejection;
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

