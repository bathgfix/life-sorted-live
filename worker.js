
const enc=new TextEncoder();
const norm=e=>String(e||'').trim().toLowerCase();
const now=()=>new Date().toISOString();
async function hash(s){const b=await crypto.subtle.digest('SHA-256',enc.encode(String(s)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function eq(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function makeCode(){const a=new Uint8Array(8);crypto.getRandomValues(a);const h=[...a].map(x=>x.toString(16).padStart(2,'0').toUpperCase()).join('');return 'LSL-'+h.match(/.{4}/g).join('-')}
function token(){const a=new Uint8Array(32);crypto.getRandomValues(a);return [...a].map(x=>x.toString(16).padStart(2,'0')).join('')}
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store',...headers}});
const html=(body,status=200)=>new Response(body,{status,headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store'}});
const page=(title,inner)=>`<!doctype html><link rel=manifest href="/manifest.webmanifest"><meta name=viewport content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui;margin:0;background:linear-gradient(160deg,#7FD8D2,#00A896 55%,#0B6E8C);min-height:100vh;display:grid;place-items:center}.card{background:#fff;border-radius:20px;padding:28px;max-width:420px;width:calc(100% - 48px);box-shadow:0 20px 50px #0004}input,button{width:100%;box-sizing:border-box;padding:14px;margin:8px 0;border-radius:12px;border:1px solid #bbb;font-size:16px}button{background:#111;color:#fff;border:0;font-weight:700}.msg{min-height:24px}</style><div class=card>${inner}</div>`;
const login=page('LIFE SORTED LIVE',`<h1>LIFE SORTED LIVE</h1><p>Enter the email you used on Etsy and your private access code.</p><input id=email type=email placeholder="Etsy email" autocomplete=email><input id=code placeholder="LSL-XXXX-XXXX-XXXX-XXXX"><button onclick=go()>Open my planner</button><p class=msg id=msg></p><script>let d=localStorage.lsl_device;if(!d){d=crypto.randomUUID();localStorage.lsl_device=d}async function go(){msg.textContent='Checking...';let r=await fetch('/api/activate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:email.value,code:code.value,deviceId:d})});let j=await r.json();if(r.ok)location='/planner/';else msg.textContent=j.error}</script>`);
const admin=page('A+ Admin',`<h1>A+ Admin</h1><input id=key type=password placeholder="Admin key"><input id=email type=email placeholder="Buyer Etsy email"><button onclick=act('codes')>Create / reissue code</button><button onclick=act('revoke')>Revoke access</button><button onclick=list()>List buyers</button><pre id=out style="white-space:pre-wrap"></pre><script>async function act(a){let r=await fetch('/api/admin/'+a,{method:'POST',headers:{'content-type':'application/json','x-admin-key':key.value},body:JSON.stringify({email:email.value})});out.textContent=JSON.stringify(await r.json(),null,2)}async function list(){let r=await fetch('/api/admin/buyers',{headers:{'x-admin-key':key.value}});out.textContent=JSON.stringify(await r.json(),null,2)}</script>`);

let ready;
function init(db){
  if(!ready) ready=db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS buyers(email TEXT PRIMARY KEY,code_hash TEXT NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS devices(email TEXT NOT NULL,device_id TEXT NOT NULL,first_seen TEXT NOT NULL,PRIMARY KEY(email,device_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,email TEXT NOT NULL,device_id TEXT NOT NULL,expires INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS records(email TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(email,collection,id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS attempts(k TEXT NOT NULL,ts INTEGER NOT NULL)`)
  ]);
  return ready;
}
function cookies(req){return Object.fromEntries(String(req.headers.get('cookie')||'').split(';').map(x=>x.trim().split('=').map(decodeURIComponent)).filter(x=>x[0]))}
async function session(req,db){
  const t=cookies(req).lsl_session; if(!t)return null;
  const s=await db.prepare(`SELECT s.email,s.device_id,b.status FROM sessions s JOIN buyers b ON b.email=s.email WHERE s.token_hash=? AND s.expires>?`).bind(await hash(t),Date.now()).first();
  return s&&s.status==='active'?s:null;
}
async function records(db,email,action,args){
  const col=String(args.collection||''); if(!/^[A-Za-z0-9_-]{1,64}$/.test(col))throw Error('Bad collection');
  if(action==='records.list'){
    const {results}=await db.prepare(`SELECT id,value,created_at,updated_at FROM records WHERE email=? AND collection=? ORDER BY created_at`).bind(email,col).all();
    return {records:results.map(r=>({id:r.id,value:JSON.parse(r.value),created_at:r.created_at,updated_at:r.updated_at})),next_cursor:null};
  }
  if(action==='records.get'){
    const r=await db.prepare(`SELECT id,value,created_at,updated_at FROM records WHERE email=? AND collection=? AND id=?`).bind(email,col,String(args.id)).first();
    return r?{id:r.id,value:JSON.parse(r.value),created_at:r.created_at,updated_at:r.updated_at}:null;
  }
  if(action==='records.create'){
    const id='i_'+crypto.randomUUID().replaceAll('-',''),ts=now();
    await db.prepare(`INSERT INTO records VALUES(?,?,?,?,?,?)`).bind(email,col,id,JSON.stringify(args.value??null),ts,ts).run();
    return {id,value:args.value,created_at:ts,updated_at:ts};
  }
  if(action==='records.replace'){
    const ts=now();
    const r=await db.prepare(`UPDATE records SET value=?,updated_at=? WHERE email=? AND collection=? AND id=?`).bind(JSON.stringify(args.value??null),ts,email,col,String(args.id)).run();
    if(!r.meta.changes)throw Error('Record not found');
    const row=await db.prepare(`SELECT created_at FROM records WHERE email=? AND collection=? AND id=?`).bind(email,col,String(args.id)).first();
    return {id:args.id,value:args.value,created_at:row.created_at,updated_at:ts};
  }
  if(action==='records.delete'){
    const r=await db.prepare(`DELETE FROM records WHERE email=? AND collection=? AND id=?`).bind(email,col,String(args.id)).run();
    return !!r.meta.changes;
  }
  throw Error('Unknown action');
}

export default {
  async fetch(req,env){
    try{
      if(!env.DB)return json({error:'Database not connected yet.'},500);
      if(!env.ADMIN_KEY||env.ADMIN_KEY.length<16)return json({error:'Admin key not set yet.'},500);
      await init(env.DB);
      const url=new URL(req.url),db=env.DB;
      if(url.pathname==='/health')return json({ok:true});
      if(['/manifest.webmanifest','/sw.js','/icon-192.png','/icon-512.png'].includes(url.pathname))return env.ASSETS.fetch(new Request(url.origin+url.pathname,req));
      if(url.pathname==='/')return html(login);
      if(url.pathname==='/admin')return html(admin);

      if(url.pathname==='/api/activate'&&req.method==='POST'){
        const a=await req.json(),email=norm(a.email);
        const ip=req.headers.get('cf-connecting-ip')||'unknown',k=ip+'|'+email,t=Date.now();
        await db.prepare(`DELETE FROM attempts WHERE ts<?`).bind(t-900000).run();
        const att=await db.prepare(`SELECT COUNT(*) n FROM attempts WHERE k=?`).bind(k).first();
        if(att.n>=10)return json({error:'Too many tries. Wait 15 minutes.'},429);
        const b=await db.prepare(`SELECT * FROM buyers WHERE email=?`).bind(email).first();
        const given=await hash(String(a.code||'').trim().toUpperCase());
        if(!b||b.status!=='active'||!eq(given,b.code_hash)){
          await db.prepare(`INSERT INTO attempts VALUES(?,?)`).bind(k,t).run();
          return json({error:'Email or code not recognised.'},401);
        }
        const dev=String(a.deviceId||''); if(!dev)return json({error:'Device missing.'},400);
        const has=await db.prepare(`SELECT device_id FROM devices WHERE email=? AND device_id=?`).bind(email,dev).first();
        if(!has){
          const c=await db.prepare(`SELECT COUNT(*) n FROM devices WHERE email=?`).bind(email).first();
          if(c.n>=3)return json({error:'Already open on 3 devices. Contact the seller to reset a device.'},403);
          await db.prepare(`INSERT INTO devices VALUES(?,?,?)`).bind(email,dev,now()).run();
        }
        const tok=token();
        await db.prepare(`INSERT INTO sessions VALUES(?,?,?,?)`).bind(await hash(tok),email,dev,Date.now()+180*864e5).run();
        return json({ok:true},200,{'set-cookie':`lsl_session=${tok}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=15552000`});
      }

      if(url.pathname.startsWith('/api/admin/')){
        const given=await hash(req.headers.get('x-admin-key')||''),want=await hash(env.ADMIN_KEY);
        if(!eq(given,want))return json({error:'Admin key wrong.'},401);
        if(url.pathname==='/api/admin/buyers'){
          const {results}=await db.prepare(`SELECT b.email,b.status,b.created,(SELECT COUNT(*) FROM devices d WHERE d.email=b.email) devices FROM buyers b ORDER BY b.created`).all();
          return json({buyers:results});
        }
        const a=await req.json(),email=norm(a.email);
        if(!email.includes('@'))return json({error:'Buyer email needed.'},400);
        if(url.pathname==='/api/admin/codes'){
          const c=makeCode();
          await db.prepare(`INSERT INTO buyers VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,status='active'`)
            .bind(email,await hash(c),'active',now()).run();
          await db.prepare(`DELETE FROM sessions WHERE email=?`).bind(email).run();
          return json({email,code:c,note:'Shown once. Send this code to the buyer email.'});
        }
        if(url.pathname==='/api/admin/revoke'){
          await db.batch([
            db.prepare(`UPDATE buyers SET status='revoked' WHERE email=?`).bind(email),
            db.prepare(`DELETE FROM sessions WHERE email=?`).bind(email)
          ]);
          return json({ok:true});
        }
      }

      if(url.pathname==='/planner'||url.pathname==='/planner/'){
        if(!await session(req,db))return Response.redirect(url.origin+'/',302);
        return env.ASSETS.fetch(new Request(url.origin+'/index.html',req));
      }
      if(url.pathname==='/planner/actions'&&req.method==='POST'){
        const s=await session(req,db); if(!s)return json({error:'Sign in first.'},401);
        const a=await req.json();
        return json({data:await records(db,s.email,a.action,a.args||{})});
      }
      return json({error:'Not found'},404);
    }catch(e){return json({error:e.message},400)}
  }
};
