import http from 'node:http';
import { groupSeriesGuideRows } from './series-guide.mjs';
import { filterCatalogue } from './catalogue-filters.mjs';
import { HOME_SECTION_KEYS, isValidHomeSectionOrder } from './home-sections.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Vercel function instances have a read-only project filesystem. /tmp works for
// demo data during a warm instance; local runs use the project data directory.
const dataDir = process.env.VERCEL ? path.join('/tmp', 'nexora-demo-data') : path.join(root, 'data');
const dbPath = path.join(dataDir, 'nexora.json');
const port = Number(process.env.PORT || 4173);
const authAttempts = new Map();
const authSql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
let authSchemaPromise;
const movieSeed = [
  { id:'odyssey', title:'The Odyssey', year:2026, rating:'8.9', genre:'Adventure', type:'Movie', platform:'', poster:'/assets/home-posters/the-odyssey.jpg', art:'linear-gradient(145deg,#1c3445,#c18957 48%,#090d12)', featured:true, description:'A hero. A mission. A journey beyond limits.' },
  { id:'moana', title:'Moana', year:2026, rating:'8.7', genre:'Adventure', type:'Movie', platform:'', poster:'/assets/home-posters/moana.jpg', art:'linear-gradient(160deg,#25a9a6,#f5a957 60%,#073e50)', description:'A new ocean adventure awaits.' },
  { id:'project-hail-mary', title:'Project Hail Mary', year:2026, rating:'8.8', genre:'Sci-Fi', type:'Movie', platform:'', poster:'/assets/home-posters/project-hail-mary.jpg', art:'linear-gradient(160deg,#172a47,#0b1220)', description:'One astronaut. One impossible mission. A journey across the stars.' },
  { id:'the-furious', title:'The Furious', year:2026, rating:'8.2', genre:'Action', type:'Movie', platform:'', poster:'/assets/home-posters/the-furious.jpg', art:'linear-gradient(160deg,#0b5964,#082033)', description:'A pulse-pounding new action story.' },
  { id:'sheep-detectives', title:'The Sheep Detectives', year:2026, rating:'8.4', genre:'Comedy', type:'Movie', platform:'', poster:'/assets/home-posters/the-sheep-detectives.jpg', art:'linear-gradient(160deg,#7a9b3a,#293d25)', description:'A mystery unfolds in the most unexpected flock.' },
  { id:'the-colony', title:'The Colony', year:2026, rating:'7.9', genre:'Sci-Fi', type:'Movie', platform:'', poster:'https://image.tmdb.org/t/p/w500/ptpr0kGAckfQkJeJIt8st5dglvd.jpg', art:'linear-gradient(160deg,#1c3445,#101623)', description:'A story from a world on the edge.' },
  { id:'the-bear', title:'The Bear', year:2024, rating:'8.7', genre:'Drama', type:'TV Show', platform:'', poster:'https://image.tmdb.org/t/p/w500/sHFlbKS3WLqMnp9t2ghADIJFnuQ.jpg', art:'linear-gradient(160deg,#d78b48,#45241b 70%)', description:'A chef returns home to run a family sandwich shop and finds a new team.' , seasons:[{"seasonNumber":1,"title":"Season 1","episodes":[{"episodeNumber":1,"title":"System"},{"episodeNumber":2,"title":"Hands"},{"episodeNumber":3,"title":"Brigade"},{"episodeNumber":4,"title":"Dogs"},{"episodeNumber":5,"title":"Sheridan"},{"episodeNumber":6,"title":"Ceres"},{"episodeNumber":7,"title":"Review"},{"episodeNumber":8,"title":"Braciole"}]},{"seasonNumber":2,"title":"Season 2","episodes":[{"episodeNumber":1,"title":"Beef"},{"episodeNumber":2,"title":"Pasta"},{"episodeNumber":3,"title":"Sundae"},{"episodeNumber":4,"title":"Honeydew"},{"episodeNumber":5,"title":"Pop"},{"episodeNumber":6,"title":"Fishes"},{"episodeNumber":7,"title":"Forks"},{"episodeNumber":8,"title":"Bolognese"},{"episodeNumber":9,"title":"Omelette"},{"episodeNumber":10,"title":"The Bear"}]},{"seasonNumber":3,"title":"Season 3","episodes":[{"episodeNumber":1,"title":"Tomorrow"},{"episodeNumber":2,"title":"Next"},{"episodeNumber":3,"title":"Doors"},{"episodeNumber":4,"title":"Violet"},{"episodeNumber":5,"title":"Children"},{"episodeNumber":6,"title":"Napkins"},{"episodeNumber":7,"title":"Legacy"},{"episodeNumber":8,"title":"Ice Chips"},{"episodeNumber":9,"title":"Apologies"},{"episodeNumber":10,"title":"Forever"}]},{"seasonNumber":4,"title":"Season 4","episodes":[{"episodeNumber":1,"title":"Groundhogs"},{"episodeNumber":2,"title":"Soubise"},{"episodeNumber":3,"title":"Scallop"},{"episodeNumber":4,"title":"Worms"},{"episodeNumber":5,"title":"Replicants"},{"episodeNumber":6,"title":"Sophie"},{"episodeNumber":7,"title":"Bears"},{"episodeNumber":8,"title":"Green"},{"episodeNumber":9,"title":"Tonnato"},{"episodeNumber":10,"title":"Goodbye"}]},{"seasonNumber":5,"title":"Season 5","episodes":[{"episodeNumber":1,"title":"Soda","synopsis":"A storm hits."},{"episodeNumber":2,"title":"Lamb","synopsis":"The staff prepares for the day."},{"episodeNumber":3,"title":"Mint","synopsis":"A new direction."},{"episodeNumber":4,"title":"Ribs","synopsis":"Family meal."},{"episodeNumber":5,"title":"Raspberries","synopsis":"A traffic jam."},{"episodeNumber":6,"title":"Focaccia","synopsis":"A seating chart."},{"episodeNumber":7,"title":"Caramel","synopsis":"A hard service."},{"episodeNumber":8,"title":"The Original Beef of Chicagoland","synopsis":"After service."}]}] },
  { id:'arcane', title:'Arcane', year:2024, rating:'9.0', genre:'Animation', type:'TV Show', platform:'', poster:'https://image.tmdb.org/t/p/w500/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg', art:'linear-gradient(160deg,#35a1a4,#412246 72%)', description:'Two sisters find themselves on opposite sides of a growing conflict.' },
  { id:'severance', title:'Severance', year:2025, rating:'8.7', genre:'Sci-Fi', type:'TV Show', platform:'', poster:'https://image.tmdb.org/t/p/w500/lFf6LLrQjYldcZItzOkGmMMigP7.jpg', art:'linear-gradient(160deg,#e9efe7,#275951 75%)', description:'Office workers undergo a procedure that divides their work and personal lives.' },
  { id:'wicked', title:'Wicked', year:2024, rating:'7.6', genre:'Fantasy', type:'Movie', platform:'', poster:'https://image.tmdb.org/t/p/w500/xDGbZ0JJ3mYaGKy4Nzd9Kph6M9L.jpg', art:'linear-gradient(160deg,#26a06f,#323d68 70%)', description:'Two unlikely friends discover who they are before the world names them.' },
  { id:'the-menu', title:'The Menu', year:2022, rating:'7.2', genre:'Thriller', type:'Movie', platform:'', poster:'https://image.tmdb.org/t/p/w500/fPtUgMcLIboqlTlPrq0bQpKK8eq.jpg', art:'linear-gradient(160deg,#b77043,#131a1c 70%)', description:'A couple visits an exclusive restaurant where the evening has a surprising menu.' },
  { id:'inside-out-two', title:'Inside Out 2', year:2024, rating:'7.6', genre:'Family', type:'Movie', platform:'', poster:'https://lumiere-a.akamaihd.net/v1/images/harbor_teaser_poster_united_kingdom_dc9a9914.jpeg?region=0%2C0%2C770%2C1100', art:'linear-gradient(160deg,#ef784e,#7d56be 70%)', description:'Riley navigates new emotions as she grows into a new chapter of life.' },
 {id:'big-buck-bunny-demo',title:'Big Buck Bunny',year:2008,rating:'7.5',genre:'Animation',type:'Movie',platform:'',poster:'https://peach.blender.org/wp-content/uploads/poster_bunny_big.jpg',art:'linear-gradient(145deg,#7eaf51,#d1a85d 55%,#37442b)',description:'A cheerful open short film from Blender Foundation, available to watch for free in this demo.'}
];
const homepageSectionKeys=HOME_SECTION_KEYS;
let homepageSchemaPromise;
async function ensureHomepageSchema(){
  if(!authSql)return;
  if(!homepageSchemaPromise)homepageSchemaPromise=(async()=>{
    await ensureAuthSchema();
    await authSql`CREATE TABLE IF NOT EXISTS nexora_homepage_sections(section_key TEXT PRIMARY KEY,position SMALLINT NOT NULL CHECK(position>0),updated_by TEXT REFERENCES nexora_users(id) ON DELETE SET NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    const rows=await authSql`SELECT section_key FROM nexora_homepage_sections ORDER BY position,section_key`;
    const order=rows.map(row=>row.section_key).filter(key=>homepageSectionKeys.includes(key));
    let changed=false;
    for(const key of homepageSectionKeys){
      if(order.includes(key))continue;
      const continueAt=order.indexOf('continue-watching');
      const insertAt=key==='trending'&&continueAt>=0?continueAt+1:order.length;
      order.splice(insertAt,0,key);
      changed=true;
    }
    if(changed){
      for(let index=0;index<order.length;index++){
        await authSql`INSERT INTO nexora_homepage_sections(section_key,position) VALUES(${order[index]},${index+1}) ON CONFLICT(section_key) DO UPDATE SET position=EXCLUDED.position`;
      }
    }
  })().catch(error=>{homepageSchemaPromise=null;throw error});
  return homepageSchemaPromise;
}
const planPreview = [
  { id:'free', name:'Nexora Free', price:'$0', amountCents:0, currency:'USD', period:'month', label:'Available in this demo', featured:false, features:['Browse movies and series','Save titles to your watchlist','Watch titles marked free to watch'] },
  { id:'plus', name:'Nexora Plus', price:'$5.99', amountCents:599, currency:'USD', period:'month', label:'Proposed launch plan', featured:true, features:['Stream titles included in Nexora’s licensed catalogue','Discover new additions as rights are secured','Browse and save titles before choosing what to watch'] }
];
const testimonialSeed = [
  { id:'t1', name:'Amara O.', role:'Film lover', quote:'I used to spend more time looking for a movie than watching one. Nexora makes the good stuff easy to find.', rating:5, initials:'AO', color:'#7c3aed' },
  { id:'t2', name:'Daniel K.', role:'Weekend binge watcher', quote:'The platform filters are the feature I did not know I needed. One quick search and we are already watching.', rating:5, initials:'DK', color:'#ec4899' },
  { id:'t3', name:'Tomi A.', role:'Series enthusiast', quote:'My watchlist finally lives in one place. Discovering something new for movie night feels effortless.', rating:5, initials:'TA', color:'#14877c' }
];
let db;
const sessions = new Map();
async function ensureAuthSchema(){
  if(!authSql)return;
  if(!authSchemaPromise)authSchemaPromise=(async()=>{
    await authSql`CREATE TABLE IF NOT EXISTS nexora_users (id TEXT PRIMARY KEY, name VARCHAR(60) NOT NULL, email TEXT NOT NULL UNIQUE, salt CHAR(32) NOT NULL, hash CHAR(128) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    await authSql`CREATE TABLE IF NOT EXISTS nexora_sessions (token_hash CHAR(64) PRIMARY KEY, user_id TEXT NOT NULL REFERENCES nexora_users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    await authSql`CREATE INDEX IF NOT EXISTS nexora_sessions_expiry_idx ON nexora_sessions (expires_at)`;
    const rightsTable=await authSql`SELECT to_regclass('nexora_content_rights') AS name`;
    if(rightsTable[0]?.name){
      await authSql`CREATE TABLE IF NOT EXISTS nexora_rights_audit (id TEXT PRIMARY KEY,right_id CHAR(24) NOT NULL REFERENCES nexora_content_rights(id) ON DELETE CASCADE,changed_by TEXT REFERENCES nexora_users(id) ON DELETE SET NULL,previous_status TEXT NOT NULL CHECK (previous_status IN ('pending','active','revoked')),new_status TEXT NOT NULL CHECK (new_status IN ('pending','active','revoked')),note VARCHAR(500) NOT NULL DEFAULT '',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      await authSql`CREATE INDEX IF NOT EXISTS nexora_rights_audit_recent_idx ON nexora_rights_audit (right_id,created_at DESC)`;
    }
  })().catch(err=>{authSchemaPromise=null;throw err});
  return authSchemaPromise;
}
function sessionHash(token){return createHash('sha256').update(token).digest('hex')}
async function loadDb(){
  await mkdir(dataDir,{recursive:true});
  try { db=JSON.parse(await readFile(dbPath,'utf8')); }
  catch { db={users:[],watchlists:{},newsletter:[],testimonials:[]}; await saveDb(); }
}
async function saveDb(){ await writeFile(dbPath,JSON.stringify(db,null,2)); }
function send(res,status,body,headers={}){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin',...headers});res.end(JSON.stringify(body));}
function parseJsonBody(raw){
  if(Buffer.byteLength(raw)>64_000){const e=new Error('Request too large');e.statusCode=413;throw e;}
  if(!raw)return{};
  try{const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body)){const e=new Error('A JSON object is required.');e.statusCode=400;throw e;}return body;}
  catch(err){if(err.statusCode)throw err;const e=new Error('Invalid JSON request body.');e.statusCode=400;throw e;}
}
async function bodyJson(req){
  // Vercel's Node runtime may parse JSON into req.body before this handler runs.
  // Use that parsed object when available; only read the stream on the local server.
  if(req.body!==undefined&&req.body!==null){
    if(Buffer.isBuffer(req.body))return parseJsonBody(req.body.toString('utf8'));
    if(typeof req.body==='string')return parseJsonBody(req.body);
    if(typeof req.body==='object'&&!Array.isArray(req.body)){
      if(Buffer.byteLength(JSON.stringify(req.body))>64_000){const e=new Error('Request too large');e.statusCode=413;throw e;}
      return req.body;
    }
    const e=new Error('A JSON object is required.');e.statusCode=400;throw e;
  }
  const parts=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>64_000){const e=new Error('Request too large');e.statusCode=413;throw e;}parts.push(chunk);}
  return parseJsonBody(Buffer.concat(parts).toString('utf8'));
}
async function currentUser(req){
  const token=(req.headers.cookie||'').match(/nexora_session=([^;]+)/)?.[1];
  if(!token)return null;
  if(!authSql)return sessions.get(token)||null;
  await ensureAuthSchema();
  const rows=await authSql`SELECT u.id,u.name,u.email FROM nexora_sessions s JOIN nexora_users u ON u.id=s.user_id WHERE s.token_hash=${sessionHash(token)} AND s.expires_at>NOW() LIMIT 1`;
  return rows[0]||null;
}
async function defaultProfileId(user){
  if(!authSql||!user)return null;
  const existing=await authSql`SELECT id FROM nexora_profiles WHERE user_id=${user.id} ORDER BY created_at ASC LIMIT 1`;
  if(existing.length)return existing[0].id;
  const id=randomBytes(12).toString('hex');
  await authSql`INSERT INTO nexora_profiles(id,user_id,name) VALUES(${id},${user.id},${String(user.name||'Viewer').slice(0,60)})`;
  return id;
}
async function activeProfileId(req,user){
  if(!authSql||!user)return null;
  const requested=String(req.headers['x-nexora-profile']||'').trim();
  if(/^[a-f0-9]{24,64}$/i.test(requested)){
    const selected=await authSql`SELECT id FROM nexora_profiles WHERE id=${requested} AND user_id=${user.id} LIMIT 1`;
    if(selected.length)return selected[0].id;
  }
  return defaultProfileId(user);
}
async function hasAdminRole(req,allowed){const user=await currentUser(req);if(!user)return{user:null,allowed:false};if(!authSql)return{user,allowed:false};const rows=await authSql`SELECT role FROM nexora_admin_roles WHERE user_id=${user.id}`;return{user,allowed:rows.some(row=>allowed.includes(row.role))};}
function sameOriginMutation(req){if(!req.headers.origin)return true;const requestHost=String(req.headers['x-forwarded-host']||req.headers.host||'').split(',')[0].trim().toLowerCase();try{return new URL(req.headers.origin).host.toLowerCase()===requestHost}catch{return false}}
function authRateAllowed(req){const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();const now=Date.now(),recent=(authAttempts.get(ip)||[]).filter(t=>now-t<15*60*1000);if(recent.length>=10){authAttempts.set(ip,recent);return false}recent.push(now);authAttempts.set(ip,recent);if(authAttempts.size>5000){for(const [key,times] of authAttempts)if(!times.some(t=>now-t<15*60*1000))authAttempts.delete(key)}return true}
function safeUser(u){return u?{id:u.id,name:u.name,email:u.email}:null;}
function slug(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
async function readSeriesGuide(seriesId){
  if(!authSql)return[];
  try{
    const rows=await authSql`SELECT s.id,s.series_id AS "seriesId",s.season_number AS "seasonNumber",s.title,s.synopsis,e.id AS "episodeId",e.episode_number AS "episodeNumber",e.title AS "episodeTitle",e.synopsis AS "episodeSynopsis",e.runtime_seconds AS "runtimeSeconds" FROM nexora_seasons s LEFT JOIN nexora_episodes e ON e.season_id=s.id WHERE s.series_id=${seriesId} ORDER BY s.season_number,e.episode_number`;
    return groupSeriesGuideRows(rows).get(seriesId)||[];
  }catch(error){console.error("Nexora series guide query failed:",error);return[]}
}
export async function handler(req,res){
  const url=new URL(req.url,'http://localhost');let route=decodeURIComponent(url.pathname);
  if(route==='/api/movie'&&req.method==='GET'){
    const id=url.searchParams.get('id');if(!id||!/^[a-z0-9-]{1,180}$/.test(id))return send(res,400,{error:'A valid title id is required.'});route='/api/movies/'+id;
  }
  if(route==='/api/watchlist-remove'&&req.method==='DELETE'){
    const id=url.searchParams.get('id');if(!id||!/^[a-z0-9-]{1,180}$/.test(id))return send(res,400,{error:'A valid title id is required.'});route='/api/watchlist/'+id;
  }
  if(route==='/api/playback'&&req.method==='GET'){
    const id=url.searchParams.get('id');if(!id||!/^[a-z0-9-]{1,120}$/.test(id))return send(res,400,{error:'A valid content id is required.'});route='/api/content/'+id+'/playback';
  }
  if(route==='/api/admin/content'&&req.method==='POST'){
    const action=url.searchParams.get('action'),id=url.searchParams.get('id');if(['rights','rights-review','publish'].includes(action)){if(!id||!/^[a-z0-9-]{1,120}$/.test(id))return send(res,400,{error:'A valid content id is required.'});route='/api/admin/content/'+id+'/'+action;}
  }
  // Vercel's raw API function route here matches one segment below /api.
  // Keep auth actions on /api/auth and dispatch the operation by query string.
  if(route==='/api/auth'){
    const action=url.searchParams.get('action');
    if(['me','register','login','logout','forgot-password'].includes(action))route=`/api/auth/${action}`;
  }
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!sameOriginMutation(req))return send(res,403,{error:'Cross-origin request denied.'});
  if(req.method==='GET'&&route==='/api/subscription/plans')return send(res,200,{currency:'USD',mode:'preview',checkoutEnabled:false,plans:planPreview,notice:'These USD prices are illustrative demo plans only. Checkout is disabled until content rights and a payment provider are confirmed.'});
  if(req.method==='POST'&&route==='/api/subscription/checkout')return send(res,503,{error:'Subscription checkout is not enabled in this preview. No payment details were accepted.'});
    if(route==='/api/admin/content'&&(req.method==='GET'||req.method==='POST')){
    const access=await hasAdminRole(req,req.method==='GET'?['admin','catalog_editor','rights_manager']:['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with an administrator account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to content management.'});
    if(req.method==='GET'){
      const rows=await authSql`SELECT c.id,c.content_type AS "contentType",c.title,c.synopsis,c.release_year AS "releaseYear",c.status,c.created_at AS "createdAt",COALESCE(json_agg(json_build_object('id',TRIM(r.id),'territory',r.territory,'reference',r.license_reference,'status',r.status,'startsAt',r.starts_at,'expiresAt',r.expires_at,'svodAllowed',r.svod_allowed,'avodAllowed',r.avod_allowed)) FILTER (WHERE r.id IS NOT NULL),'[]'::json) AS rights FROM nexora_content c LEFT JOIN nexora_content_rights r ON r.content_id=c.id GROUP BY c.id ORDER BY c.updated_at DESC LIMIT 200`;
      let guideRows=[];
      try{guideRows=await authSql`SELECT s.id,s.series_id AS "seriesId",s.season_number AS "seasonNumber",s.title,s.synopsis,e.id AS "episodeId",e.episode_number AS "episodeNumber",e.title AS "episodeTitle",e.synopsis AS "episodeSynopsis",e.runtime_seconds AS "runtimeSeconds" FROM nexora_seasons s JOIN nexora_content c ON c.id=s.series_id AND c.content_type='series' LEFT JOIN nexora_episodes e ON e.season_id=s.id ORDER BY s.series_id,s.season_number,e.episode_number`}catch(error){console.error("Nexora admin series guide query failed:",error)}
      const bySeries=groupSeriesGuideRows(guideRows);
      return send(res,200,{content:rows.map(row=>({...row,seasons:bySeries.get(row.id)||[]}))});
    }
    const b=await bodyJson(req),title=String(b.title||'').trim(),synopsis=String(b.synopsis||'').trim(),type=String(b.contentType||'').toLowerCase(),year=b.releaseYear==null?null:Number(b.releaseYear),normalized=normalizeContentMetadata(b),genreNames=[...new Set(String(b.genres||'').split(',').map(value=>value.trim()).filter(Boolean))];
    if(title.length<1||title.length>180||synopsis.length>10000||!['movie','series'].includes(type)||year!==null&&(!Number.isInteger(year)||year<1888||year>2200)||!normalized.ok||genreNames.length>10||genreNames.some(value=>value.length>80))return send(res,400,{error:!normalized.ok?normalized.error:'Enter valid title metadata. Use language codes such as en, country codes such as NG, and up to 10 genres.'});
    const {posterUrl,backdropUrl,originalLanguage,productionCountry,runtimeSeconds,ageRating,director,castNames,trailerVideoId}=normalized.metadata;
    if(posterUrl){let parsed;try{parsed=new URL(posterUrl)}catch{return send(res,400,{error:'Enter a valid poster URL.'})}const allowedHosts=new Set(['image.tmdb.org','lumiere-a.akamaihd.net','images.pexels.com','i.ytimg.com','upload.wikimedia.org','randomuser.me']);if(parsed.protocol!=='https:'||!allowedHosts.has(parsed.hostname)||parsed.username||parsed.password)return send(res,400,{error:'Poster must use HTTPS from an approved image host.'})}
    const id=slug(title)+'-'+randomBytes(5).toString('hex');const rows=await authSql`INSERT INTO nexora_content(id,content_type,title,synopsis,release_year,original_language,production_country,runtime_seconds,age_rating,director,cast_names,backdrop_url,trailer_video_id,status,created_by) VALUES(${id},${type},${title},${synopsis},${year},${originalLanguage},${productionCountry},${runtimeSeconds},${ageRating},${director},${castNames},${backdropUrl||null},${trailerVideoId},'draft',${access.user.id}) RETURNING id,title,content_type AS "contentType",status`;
    for(const name of genreNames){const genreRows=await authSql`INSERT INTO nexora_genres(id,name) VALUES(${slug(name)+'-'+randomBytes(4).toString('hex')},${name}) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id`;await authSql`INSERT INTO nexora_content_genres(content_id,genre_id) VALUES(${id},${genreRows[0].id}) ON CONFLICT DO NOTHING`;}
    if(posterUrl)await authSql`INSERT INTO nexora_playback_assets(id,content_id,asset_type,storage_key,status) VALUES(${randomBytes(12).toString('hex')},${id},'poster',${posterUrl},'ready')`;
    return send(res,201,{content:{...rows[0],originalLanguage:originalLanguage||null,country:productionCountry||null,genres:genreNames}});
  }
  if(req.method==='PATCH'&&route.startsWith('/api/admin/content/')){
    const match=route.match(/^\/api\/admin\/content\/([a-z0-9-]{1,120})\/seasons\/([a-f0-9]{24})$/i);
    if(match){
      const access=await hasAdminRole(req,['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with a catalogue editor account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to edit series.'});
      const seriesId=match[1],seasonId=match[2],b=await bodyJson(req),seasonNumber=Number(b.seasonNumber),title=String(b.title||'').trim(),synopsis=String(b.synopsis||'').trim();
      if(!Number.isInteger(seasonNumber)||seasonNumber<1||seasonNumber>1000||title.length>180||synopsis.length>4000)return send(res,400,{error:'Enter a valid season number, title and synopsis.'});
      const season=await authSql`SELECT id FROM nexora_seasons WHERE id=${seasonId} AND series_id=${seriesId} LIMIT 1`;
      if(!season.length)return send(res,404,{error:'Season not found for this series.'});
      const duplicate=await authSql`SELECT id FROM nexora_seasons WHERE series_id=${seriesId} AND season_number=${seasonNumber} AND id<>${seasonId} LIMIT 1`;
      if(duplicate.length)return send(res,409,{error:'That season number already exists for this series.'});
      const rows=await authSql`UPDATE nexora_seasons SET season_number=${seasonNumber},title=${title||null},synopsis=${synopsis} WHERE id=${seasonId} AND series_id=${seriesId} RETURNING id,series_id AS "seriesId",season_number AS "seasonNumber",title,synopsis`;
      return send(res,200,{season:rows[0]});
    }
    const episodeMatch=route.match(/^\/api\/admin\/content\/([a-z0-9-]{1,120})\/seasons\/([a-f0-9]{24})\/episodes\/([a-f0-9]{24})$/i);
    if(episodeMatch){
      const access=await hasAdminRole(req,['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with a catalogue editor account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to edit series.'});
      const seriesId=episodeMatch[1],seasonId=episodeMatch[2],episodeId=episodeMatch[3],b=await bodyJson(req),episodeNumber=Number(b.episodeNumber),title=String(b.title||'').trim(),synopsis=String(b.synopsis||'').trim(),runtimeSeconds=b.runtimeSeconds==null||b.runtimeSeconds===''?null:Number(b.runtimeSeconds);
      if(!Number.isInteger(episodeNumber)||episodeNumber<1||episodeNumber>1000||title.length<1||title.length>180||synopsis.length>4000||runtimeSeconds!==null&&(!Number.isInteger(runtimeSeconds)||runtimeSeconds<30||runtimeSeconds>7200))return send(res,400,{error:'Enter a valid episode number, title, synopsis and runtime.'});
      const episode=await authSql`SELECT e.id FROM nexora_episodes e JOIN nexora_seasons s ON s.id=e.season_id WHERE e.id=${episodeId} AND s.id=${seasonId} AND s.series_id=${seriesId} LIMIT 1`;
      if(!episode.length)return send(res,404,{error:'Episode not found for this series and season.'});
      const duplicate=await authSql`SELECT id FROM nexora_episodes WHERE season_id=${seasonId} AND episode_number=${episodeNumber} AND id<>${episodeId} LIMIT 1`;
      if(duplicate.length)return send(res,409,{error:'That episode number already exists in this season.'});
      const rows=await authSql`UPDATE nexora_episodes SET episode_number=${episodeNumber},title=${title},synopsis=${synopsis},runtime_seconds=${runtimeSeconds} WHERE id=${episodeId} AND season_id=${seasonId} RETURNING id,season_id AS "seasonId",episode_number AS "episodeNumber",title,synopsis,runtime_seconds AS "runtimeSeconds"`;
      return send(res,200,{episode:rows[0]});
    }
  }
  if(route.startsWith('/api/admin/content/')&&route.endsWith('/seasons')&&req.method==='POST'){
    const access=await hasAdminRole(req,['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with a catalogue editor account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to edit series.'});
    const match=route.match(/^\/api\/admin\/content\/([a-z0-9-]{1,120})\/seasons$/);if(!match)return send(res,400,{error:'A valid series id is required.'});
    const seriesId=match[1],b=await bodyJson(req),seasonNumber=Number(b.seasonNumber),title=String(b.title||'').trim(),synopsis=String(b.synopsis||'').trim();
    if(!Number.isInteger(seasonNumber)||seasonNumber<1||seasonNumber>1000||title.length>180||synopsis.length>4000)return send(res,400,{error:'Enter a valid season number, title and synopsis.'});
    const series=await authSql`SELECT id FROM nexora_content WHERE id=${seriesId} AND content_type='series' LIMIT 1`;if(!series.length)return send(res,404,{error:'Series record not found.'});
    const duplicate=await authSql`SELECT id FROM nexora_seasons WHERE series_id=${seriesId} AND season_number=${seasonNumber} LIMIT 1`;if(duplicate.length)return send(res,409,{error:'That season number already exists for this series.'});
    const id=randomBytes(12).toString('hex'),rows=await authSql`INSERT INTO nexora_seasons(id,series_id,season_number,title,synopsis) VALUES(${id},${seriesId},${seasonNumber},${title||null},${synopsis}) RETURNING id,series_id AS "seriesId",season_number AS "seasonNumber",title,synopsis`;
    return send(res,201,{season:{...rows[0],episodes:[]}});
  }
  if(route.startsWith('/api/admin/content/')&&route.endsWith('/episodes')&&req.method==='POST'){
    const access=await hasAdminRole(req,['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with a catalogue editor account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to edit series.'});
    const match=route.match(/^\/api\/admin\/content\/([a-z0-9-]{1,120})\/seasons\/([a-f0-9]{24})\/episodes$/i);if(!match)return send(res,400,{error:'A valid series and season are required.'});
    const seriesId=match[1],seasonId=match[2],b=await bodyJson(req),episodeNumber=Number(b.episodeNumber),title=String(b.title||'').trim(),synopsis=String(b.synopsis||'').trim(),runtimeSeconds=b.runtimeSeconds==null||b.runtimeSeconds===''?null:Number(b.runtimeSeconds);
    if(!Number.isInteger(episodeNumber)||episodeNumber<1||episodeNumber>1000||title.length<1||title.length>180||synopsis.length>4000||runtimeSeconds!==null&&(!Number.isInteger(runtimeSeconds)||runtimeSeconds<30||runtimeSeconds>7200))return send(res,400,{error:'Enter a valid episode number, title, synopsis and runtime.'});
    const season=await authSql`SELECT id FROM nexora_seasons WHERE id=${seasonId} AND series_id=${seriesId} LIMIT 1`;if(!season.length)return send(res,404,{error:'Season not found for this series.'});
    const duplicate=await authSql`SELECT id FROM nexora_episodes WHERE season_id=${seasonId} AND episode_number=${episodeNumber} LIMIT 1`;if(duplicate.length)return send(res,409,{error:'That episode number already exists in this season.'});
    const id=randomBytes(12).toString('hex'),rows=await authSql`INSERT INTO nexora_episodes(id,season_id,episode_number,title,synopsis,runtime_seconds) VALUES(${id},${seasonId},${episodeNumber},${title},${synopsis},${runtimeSeconds}) RETURNING id,season_id AS "seasonId",episode_number AS "episodeNumber",title,synopsis,runtime_seconds AS "runtimeSeconds"`;
    return send(res,201,{episode:rows[0]});
  }
  if(route.startsWith('/api/admin/content/')&&route.endsWith('/rights-history')&&req.method==='GET'){
    const access=await hasAdminRole(req,['admin','rights_manager']);if(!access.user)return send(res,401,{error:'Sign in with a rights manager account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to licensing records.'});
    const contentId=route.split('/')[4],rightId=url.searchParams.get('rightId')?.trim()||null;
    if(!/^[a-z0-9-]{1,120}$/.test(contentId)||rightId&&!/^[a-z0-9-]{1,24}$/i.test(rightId))return send(res,400,{error:'A valid content id and licence id are required.'});
    const rows=await authSql`SELECT a.id,a.right_id AS "rightId",a.changed_by AS "changedBy",a.previous_status AS "previousStatus",a.new_status AS "newStatus",a.note,a.created_at AS "createdAt" FROM nexora_rights_audit a JOIN nexora_content_rights r ON r.id=a.right_id WHERE r.content_id=${contentId} AND (${rightId||null}::char(24) IS NULL OR a.right_id=${rightId||null}) ORDER BY a.created_at DESC LIMIT 200`;
    return send(res,200,{history:rows});
  }
  if(route.startsWith('/api/admin/content/')&&route.endsWith('/rights')&&req.method==='POST'){
    const access=await hasAdminRole(req,['admin','rights_manager']);if(!access.user)return send(res,401,{error:'Sign in with a rights manager account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to licensing records.'});const id=route.split('/')[4],b=await bodyJson(req),territory=String(b.territory||'').trim().toUpperCase(),reference=String(b.licenseReference||'').trim(),starts=new Date(b.startsAt),expires=b.expiresAt?new Date(b.expiresAt):null;if(!territory.match(/^[A-Z]{2}$/)||reference.length<1||reference.length>180||Number.isNaN(starts.getTime())||expires&&Number.isNaN(expires.getTime())||expires&&expires<=starts)return send(res,400,{error:'Enter a valid two-letter territory, agreement reference and licence dates.'});const exists=await authSql`SELECT id FROM nexora_content WHERE id=${id} LIMIT 1`;if(!exists.length)return send(res,404,{error:'Content record not found.'});const rid=randomBytes(12).toString('hex');const rows=await authSql`INSERT INTO nexora_content_rights(id,content_id,territory,license_reference,starts_at,expires_at,svod_allowed,avod_allowed,status) VALUES(${rid},${id},${territory},${reference},${starts.toISOString()},${expires?.toISOString()||null},${Boolean(b.svodAllowed)},${Boolean(b.avodAllowed)},'pending') RETURNING id,content_id AS "contentId",territory,status`;return send(res,201,{rights:rows[0]});
  }
  if(route.startsWith('/api/admin/content/')&&route.endsWith('/rights-review')&&req.method==='POST'){
    const access=await hasAdminRole(req,['admin','rights_manager']);if(!access.user)return send(res,401,{error:'Sign in with a rights manager account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to licensing records.'});
    const contentId=route.split('/')[4],b=await bodyJson(req),rightId=String(b.rightId||'').trim(),status=String(b.status||'');
    if(!/^[a-z0-9-]{1,24}$/i.test(rightId)||!['active','revoked'].includes(status))return send(res,400,{error:'Choose a valid licence record and review action.'});
    const rows=await authSql`SELECT id,status,starts_at AS "startsAt",expires_at AS "expiresAt",svod_allowed AS "svodAllowed",avod_allowed AS "avodAllowed" FROM nexora_content_rights WHERE id=${rightId} AND content_id=${contentId} LIMIT 1`;
    const right=rows[0];if(!right)return send(res,404,{error:'Licence record not found.'});
    if(status==='active'&&(new Date(right.startsAt)>new Date()||right.expiresAt&&new Date(right.expiresAt)<=new Date()||!right.svodAllowed&&!right.avodAllowed))return send(res,409,{error:'Only current rights with SVOD or AVOD permission can be activated.'});
    if(status==='active'&&right.status!=='pending')return send(res,409,{error:'Only pending licence records can be activated.'});
    if(status==='revoked'&&right.status!=='active')return send(res,409,{error:'Only active rights can be revoked.'});
    const note=String(b.note||'').trim();if(note.length>500)return send(res,400,{error:'Review notes must be 500 characters or fewer.'});
    const previousStatus=status==='active'?'pending':'active';
    const updated=await authSql`WITH target AS (SELECT id,status FROM nexora_content_rights WHERE id=${rightId} AND content_id=${contentId} FOR UPDATE), changed AS (UPDATE nexora_content_rights r SET status=${status} FROM target t WHERE r.id=t.id AND t.status=${previousStatus} RETURNING r.id,r.status,t.status AS previous_status), audited AS (INSERT INTO nexora_rights_audit(id,right_id,changed_by,previous_status,new_status,note) SELECT ${randomBytes(12).toString('hex')},id,${access.user.id},previous_status,status,${note} FROM changed RETURNING right_id,created_at) SELECT changed.id,changed.status,changed.previous_status AS "previousStatus",audited.created_at AS "reviewedAt" FROM changed JOIN audited ON audited.right_id=changed.id`;
    if(!updated.length)return send(res,409,{error:'This licence was changed by another review. Refresh the rights record and try again.'});
    return send(res,200,{rights:updated[0]});
  }
  if(route.startsWith('/api/admin/content/')&&route.endsWith('/publish')&&req.method==='POST'){
    const access=await hasAdminRole(req,['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with an administrator account.'});if(!access.allowed)return send(res,403,{error:'You do not have publishing access.'});const id=route.split('/')[4];const ready=await authSql`SELECT EXISTS(SELECT 1 FROM nexora_content_rights r WHERE r.content_id=${id} AND r.status='active' AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW()) AND (r.svod_allowed OR r.avod_allowed)) AS rights_ok, EXISTS(SELECT 1 FROM nexora_playback_assets a WHERE a.content_id=${id} AND a.asset_type IN ('hls','dash','mp4') AND a.status='ready') AS asset_ok`;if(!ready[0]?.rights_ok||!ready[0]?.asset_ok)return send(res,409,{error:'Publishing requires current territory rights and a ready playback asset.'});const rows=await authSql`UPDATE nexora_content SET status='published',updated_at=NOW() WHERE id=${id} RETURNING id,title,status`;return send(res,rows.length?200:404,rows[0]||{error:'Content record not found.'});
  }
  if(req.method==='GET'&&route==='/api/health')return send(res,200,{ok:true,name:'Nexora API',movies:movieSeed.length});
  if(req.method==='GET'&&route.startsWith('/api/content/')&&route.endsWith('/playback')){
    const id=route.split('/')[3],country=String(req.headers['x-vercel-ip-country']||'NG').trim().toUpperCase();if(!/^[A-Z]{2}$/.test(country))return send(res,400,{error:'Territory could not be determined.'});if(!authSql)return send(res,503,{error:'Playback rights are not configured.'});
    const rows=await authSql`SELECT c.id,c.title,r.territory,r.license_reference AS "licenseReference",a.storage_key AS url,a.mime_type AS "mimeType",a.duration_seconds AS "durationSeconds" FROM nexora_content c JOIN nexora_content_rights r ON r.content_id=c.id JOIN nexora_playback_assets a ON a.content_id=c.id WHERE c.id=${id} AND c.status='published' AND r.territory=${country} AND r.status='active' AND r.demo_allowed=TRUE AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW()) AND a.status='ready' AND a.asset_type IN ('webm','mp4') AND a.storage_key LIKE 'https://download.blender.org/%' ORDER BY CASE WHEN a.asset_type='webm' THEN 0 ELSE 1 END`;
    if(!rows.length)return send(res,403,{error:'This title is not available for playback in your territory.'});return send(res,200,{content:{id:rows[0].id,title:rows[0].title,territory:rows[0].territory,licenseReference:rows[0].licenseReference},assets:rows.map(({url,mimeType,durationSeconds})=>({url,mimeType,durationSeconds}))});
  }
  if(req.method==='GET'&&route==='/api/movies'){
    const q=(url.searchParams.get('q')||'').toLowerCase(),genre=url.searchParams.get('genre'),type=url.searchParams.get('type'),platform=url.searchParams.get('platform'),year=url.searchParams.get('year'),language=url.searchParams.get('language'),countryFilter=url.searchParams.get('country'),sort=url.searchParams.get('sort');
    const territory=String(req.headers['x-vercel-ip-country']||'NG').trim().toUpperCase();
    let databaseMovies=[],activityScores=new Map();
    if(authSql){
      try{
        const rows=await authSql`SELECT c.id,c.title,c.release_year AS year,c.content_type,c.synopsis AS description,c.original_language,c.production_country,c.created_at AS "createdAt",COALESCE(g.name,'Drama') AS genre,p.storage_key AS poster FROM nexora_content c LEFT JOIN LATERAL (SELECT string_agg(ng.name,', ' ORDER BY ng.name) AS name FROM nexora_content_genres cg JOIN nexora_genres ng ON ng.id=cg.genre_id WHERE cg.content_id=c.id) g ON TRUE LEFT JOIN LATERAL (SELECT storage_key FROM nexora_playback_assets WHERE content_id=c.id AND asset_type='poster' AND status='ready' ORDER BY created_at DESC LIMIT 1) p ON TRUE WHERE c.status='published' AND EXISTS (SELECT 1 FROM nexora_content_rights r WHERE r.content_id=c.id AND r.territory=${country} AND r.status='active' AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW()) AND (r.svod_allowed OR r.avod_allowed)) ORDER BY c.updated_at DESC LIMIT 200`;
        databaseMovies=rows.map(row=>({id:row.id,title:row.title,year:row.year||'New',rating:'0.0',genre:row.genre,type:row.content_type==='series'?'TV Show':'Movie',platform:'',poster:row.poster||'',art:'linear-gradient(145deg,#67547f,#203b50)',description:row.description||'',originalLanguage:row.original_language||'',country:row.production_country||'',createdAt:row.createdAt||null}));
      }catch(err){console.error('Nexora catalogue query failed:',err)}
      try{
        const activity=await authSql`SELECT h.content_id AS id,
          COUNT(DISTINCT h.user_id)::int AS "popularityScore",
          COUNT(DISTINCT h.user_id) FILTER (WHERE h.updated_at>=NOW()-INTERVAL '14 days')::int AS "trendScore"
          FROM nexora_watch_history h
          JOIN nexora_content c ON c.id=h.content_id AND c.status='published'
          WHERE h.position_seconds>0
            AND EXISTS (
              SELECT 1 FROM nexora_content_rights r
              WHERE r.content_id=c.id AND r.territory=${territory} AND r.status='active'
                AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW())
                AND (r.svod_allowed OR r.avod_allowed)
            )
          GROUP BY h.content_id`;
        activityScores=new Map(activity.map(row=>[row.id,{
          popularityScore:Number(row.popularityScore)||0,
          trendScore:Number(row.trendScore)||0
        }]));
      }catch(err){console.error('Nexora catalogue activity query failed:',err)}
    }
    const extra=databaseMovies.filter(row=>!movieSeed.some(seed=>seed.id===row.id));
    const ranked=extra.map(movie=>({...movie,...(activityScores.get(movie.id)||{})}));
    const movies=filterCatalogue([...movieSeed,...ranked],{q,genre,type,platform,year,language,country:countryFilter,sort});
    return send(res,200,{movies});
  }
  if(req.method==='GET'&&route==='/api/home-sections'){
    if(!authSql)return send(res,200,{order:homepageSectionKeys});
    await ensureHomepageSchema();
    const rows=await authSql`SELECT section_key FROM nexora_homepage_sections ORDER BY position,section_key`;
    const configured=rows.map(row=>row.section_key);
    return send(res,200,{order:[...configured,...homepageSectionKeys.filter(key=>!configured.includes(key))]});
  }
  if(req.method==='POST'&&route==='/api/admin/home-sections'){
    if(!authSql)return send(res,503,{error:'Persistent homepage settings are not configured.'});
    const access=await hasAdminRole(req,['admin','catalog_editor']);if(!access.user)return send(res,401,{error:'Sign in with a catalogue editor account.'});if(!access.allowed)return send(res,403,{error:'You do not have access to manage homepage sections.'});
    const b=await bodyJson(req),order=b.order;
    if(!isValidHomeSectionOrder(order,homepageSectionKeys))return send(res,400,{error:'Submit each available homepage section exactly once.'});
    await ensureHomepageSchema();
    for(let index=0;index<order.length;index++)await authSql`INSERT INTO nexora_homepage_sections(section_key,position,updated_by,updated_at) VALUES(${order[index]},${index+1},${access.user.id},NOW()) ON CONFLICT(section_key) DO UPDATE SET position=EXCLUDED.position,updated_by=EXCLUDED.updated_by,updated_at=NOW()`;
    return send(res,200,{order});
  }
  if(req.method==='GET'&&route.startsWith('/api/movies/')){
    const id=route.slice(12),movie=movieSeed.find(m=>m.id===id||slug(m.title)===id);
    if(movie){if(movie.type!=='TV Show')return send(res,200,movie);const storedGuide=await readSeriesGuide(movie.id);return send(res,200,{...movie,seasons:storedGuide.length?storedGuide:(movie.seasons||[])});}
    if(authSql){
      try{
        const country=String(req.headers['x-vercel-ip-country']||'NG').trim().toUpperCase();
        const rows=await authSql`SELECT c.id,c.title,c.release_year AS year,c.content_type,c.synopsis AS description,c.original_language AS "originalLanguage",c.production_country AS country,c.runtime_seconds AS "runtimeSeconds",c.age_rating AS "ageRating",c.director,c.cast_names AS "castNames",c.backdrop_url AS "backdropUrl",c.trailer_video_id AS "trailerVideoId",COALESCE(g.name,'Drama') AS genre,p.storage_key AS poster FROM nexora_content c LEFT JOIN LATERAL (SELECT string_agg(ng.name,', ' ORDER BY ng.name) AS name FROM nexora_content_genres cg JOIN nexora_genres ng ON ng.id=cg.genre_id WHERE cg.content_id=c.id) g ON TRUE LEFT JOIN LATERAL (SELECT storage_key FROM nexora_playback_assets WHERE content_id=c.id AND asset_type='poster' AND status='ready' ORDER BY created_at DESC LIMIT 1) p ON TRUE WHERE c.id=${id} AND c.status='published' AND EXISTS (SELECT 1 FROM nexora_content_rights r WHERE r.content_id=c.id AND r.territory=${country} AND r.status='active' AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW()) AND (r.svod_allowed OR r.avod_allowed)) LIMIT 1`;
        if(rows.length){const row=rows[0],type=row.content_type==='series'?'TV Show':'Movie';return send(res,200,{id:row.id,title:row.title,year:row.year||'New',rating:'0.0',genre:row.genre,type,platform:'',poster:row.poster||'',art:'linear-gradient(145deg,#67547f,#203b50)',description:row.description||'',originalLanguage:row.originalLanguage||'',country:row.country||'',runtimeSeconds:row.runtimeSeconds||null,ageRating:row.ageRating||'',director:row.director||'',castNames:row.castNames||'',backdropUrl:row.backdropUrl||'',trailerVideoId:row.trailerVideoId||'',seasons:type==='TV Show'?await readSeriesGuide(row.id):[]})}
      }catch(err){console.error('Nexora catalogue detail query failed:',err)}
    }
    return send(res,404,{error:'Movie not found'});
  }
  if(req.method==='GET'&&route==='/api/testimonials')return send(res,200,{testimonials:[...testimonialSeed,...db.testimonials.filter(t=>t.status==='approved')]});
  if(req.method==='POST'&&route==='/api/testimonials'){
    const b=await bodyJson(req);if(!b.name||!b.quote)return send(res,400,{error:'Add your name and a short review.'});
    const item={id:randomBytes(8).toString('hex'),name:String(b.name).slice(0,60),role:String(b.role||'Nexora viewer').slice(0,60),quote:String(b.quote).slice(0,400),rating:Math.max(1,Math.min(5,Number(b.rating)||5)),initials:String(b.name).split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase(),color:'#7c3aed',status:'pending',createdAt:new Date().toISOString()};db.testimonials.push(item);await saveDb();return send(res,201,{message:'Thanks for sharing your Nexora story. Your review is awaiting approval.'});
  }
  if(req.method==='POST'&&route==='/api/newsletter'){
    const b=await bodyJson(req);if(!/^\S+@\S+\.\S+$/.test(b.email||''))return send(res,400,{error:'Enter a valid email address.'});
    if(!db.newsletter.some(x=>x.email===b.email.toLowerCase()))db.newsletter.push({email:b.email.toLowerCase(),createdAt:new Date().toISOString()});await saveDb();return send(res,201,{message:'You’re on the list. Watch your inbox for the next movie night pick.'});
  }
  if(route.startsWith('/api/auth/')){
    if(req.method==='GET'&&route==='/api/auth/me'){
      if(process.env.VERCEL&&!authSql)return send(res,503,{error:'Account storage is not configured.'});
      try{await ensureAuthSchema();return send(res,200,{user:safeUser(await currentUser(req))})}
      catch(err){console.error('Nexora auth database failure:',err);return send(res,503,{error:'Sign-in is temporarily unavailable. Please try again shortly.'})}
    }
    if(req.method==='POST'&&route==='/api/auth/forgot-password'){if(!authRateAllowed(req))return send(res,429,{error:'Too many requests. Try again in 15 minutes.'},{'retry-after':'900'});const b=await bodyJson(req),email=String(b.email||'').trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(email))return send(res,400,{error:'Enter a valid email address.'});return send(res,503,{error:'Password reset email is not configured yet. Contact support at hello@nexora.app.'});}

    if(req.method==='POST'&&(route==='/api/auth/register'||route==='/api/auth/login')){
      if(!authRateAllowed(req))return send(res,429,{error:'Too many sign-in attempts. Try again in 15 minutes.'},{'retry-after':'900'});
      const b=await bodyJson(req),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||''),registering=route.endsWith('/register');
      if(!/^\S+@\S+\.\S+$/.test(email))return send(res,400,{error:'Enter a valid email address.'});
      if(registering&&!String(b.name||'').trim())return send(res,400,{error:'Enter your name to create an account.'});
      if(registering&&(password.length<8||/^(.)\1+$/.test(password)||/^(password|qwerty|letmein|welcome|123456)/i.test(password)))return send(res,400,{error:'Choose a stronger password: use at least 8 characters and avoid common or repeated patterns.'});
      if(!registering&&!password)return send(res,400,{error:'Enter your password.'});
      if(process.env.VERCEL&&!authSql)return send(res,503,{error:'Account storage is not configured.'});
      try{
        await ensureAuthSchema();
        const rows=authSql?await authSql`SELECT id,name,email,salt,hash FROM nexora_users WHERE email=${email} LIMIT 1`:[db.users.find(u=>u.email===email)].filter(Boolean);
        let user=rows[0]||null;
        if(registering){
          if(user)return send(res,409,{error:'An account with this email already exists.'});
          const salt=randomBytes(16).toString('hex');
          user={id:randomBytes(12).toString('hex'),name:String(b.name||email.split('@')[0]).trim().slice(0,60),email,salt,hash:scryptSync(password,salt,64).toString('hex')};
          if(authSql)await authSql`INSERT INTO nexora_users (id,name,email,salt,hash) VALUES (${user.id},${user.name},${user.email},${user.salt},${user.hash})`;
          else{db.users.push(user);await saveDb()}
        }else{
          const expected=user?Buffer.from(user.hash,'hex'):Buffer.alloc(0);
          const actual=scryptSync(password,user?.salt||'nexora-login-check',64);
          const valid=expected.length===actual.length&&timingSafeEqual(expected,actual);
          if(!user||!valid)return send(res,401,{error:'That email and password combination was not found.'});
        }
        const token=randomBytes(32).toString('hex');
        if(authSql){
          await authSql`DELETE FROM nexora_sessions WHERE expires_at<=NOW()`;
          await authSql`INSERT INTO nexora_sessions (token_hash,user_id,expires_at) VALUES (${sessionHash(token)},${user.id},NOW()+INTERVAL '7 days')`;
        }else sessions.set(token,user);
        const flags=['HttpOnly','SameSite=Lax','Path=/','Max-Age=604800'];if(process.env.VERCEL)flags.push('Secure');
        return send(res,200,{user:safeUser(user)},{'set-cookie':`nexora_session=${token}; ${flags.join('; ')}`});
      }catch(err){
        if(registering&&err?.code==='23505')return send(res,409,{error:'An account with this email already exists.'});
        console.error('Nexora auth database failure:',err);
        return send(res,503,{error:'Sign-in is temporarily unavailable. Please try again shortly.'});
      }
    }
    if(req.method==='POST'&&route==='/api/auth/logout'){
      const token=(req.headers.cookie||'').match(/nexora_session=([^;]+)/)?.[1];
      const flags=['HttpOnly','SameSite=Lax','Path=/','Max-Age=0'];if(process.env.VERCEL)flags.push('Secure');
      try{
        if(token){if(authSql){await ensureAuthSchema();await authSql`DELETE FROM nexora_sessions WHERE token_hash=${sessionHash(token)}`}else sessions.delete(token)}
        return send(res,200,{ok:true},{'set-cookie':`nexora_session=; ${flags.join('; ')}`});
      }catch(err){console.error('Nexora session revoke failed:',err);return send(res,503,{error:'Could not end your session. Please try again.'},{'set-cookie':`nexora_session=; ${flags.join('; ')}`})}
    }
  }
  if(route==='/api/profiles'&&req.method==='GET'){
    const user=await currentUser(req);if(!user)return send(res,401,{error:'Sign in to manage profiles.'});if(!authSql)return send(res,503,{error:'Profile storage is not configured.'});await ensureAuthSchema();
    let profiles=await authSql`SELECT id,name,avatar_url AS "avatarUrl",is_kids AS "isKids" FROM nexora_profiles WHERE user_id=${user.id} ORDER BY created_at ASC`;
    if(!profiles.length){const id=randomBytes(12).toString('hex');await authSql`INSERT INTO nexora_profiles(id,user_id,name) VALUES(${id},${user.id},${user.name})`;profiles=await authSql`SELECT id,name,avatar_url AS "avatarUrl",is_kids AS "isKids" FROM nexora_profiles WHERE user_id=${user.id} ORDER BY created_at ASC`;}
    return send(res,200,{profiles});
  }
  if(route==='/api/profiles'&&req.method==='POST'){
    const user=await currentUser(req);if(!user)return send(res,401,{error:'Sign in to manage profiles.'});if(!authSql)return send(res,503,{error:'Profile storage is not configured.'});const b=await bodyJson(req),name=String(b.name||'').trim();if(!name||name.length>60)return send(res,400,{error:'Profile name must be between 1 and 60 characters.'});await ensureAuthSchema();const rows=await authSql`SELECT COUNT(*)::int AS count FROM nexora_profiles WHERE user_id=${user.id}`;if(rows[0].count>=5)return send(res,400,{error:'An account can have up to five profiles.'});const id=randomBytes(12).toString('hex');await authSql`INSERT INTO nexora_profiles(id,user_id,name,is_kids) VALUES(${id},${user.id},${name},${Boolean(b.isKids)})`;return send(res,201,{profile:{id,name,isKids:Boolean(b.isKids)}});
  }
  if(route==='/api/watchlist'&&req.method==='GET'){
    const user=await currentUser(req),key=user?.id||req.headers['x-demo-user']||'guest';if(user&&authSql){const rows=await authSql`SELECT content_id AS id FROM nexora_watchlists WHERE user_id=${user.id} ORDER BY created_at DESC`;return send(res,200,{ids:rows.map(row=>row.id)});}return send(res,200,{ids:db.watchlists[key]||[]});
  }
  if(route==='/api/watchlist'&&req.method==='POST'){
    const b=await bodyJson(req),id=String(b.id||''),user=await currentUser(req),key=user?.id||req.headers['x-demo-user']||'guest',movie=movieSeed.find(m=>m.id===id);
    if(!/^[a-z0-9-]{1,180}$/.test(id))return send(res,400,{error:'Invalid title.'});
    if(!movie&&authSql){
      const rows=await authSql`SELECT id FROM nexora_content WHERE id=${id} AND status='published' LIMIT 1`;
      if(!rows.length)return send(res,404,{error:'Movie not found.'});
      if(user){await authSql`INSERT INTO nexora_watchlists(user_id,content_id) VALUES(${user.id},${id}) ON CONFLICT(user_id,content_id) DO NOTHING`;const saved=await authSql`SELECT content_id AS id FROM nexora_watchlists WHERE user_id=${user.id} ORDER BY created_at DESC`;return send(res,200,{ids:saved.map(row=>row.id)})}
      db.watchlists[key]=[...new Set([...(db.watchlists[key]||[]),id])];await saveDb();return send(res,200,{ids:db.watchlists[key]});
    }
    if(!movie)return send(res,404,{error:'Movie not found.'});
    if(user&&authSql){await authSql`INSERT INTO nexora_content(id,content_type,title,synopsis,release_year,status) VALUES(${movie.id},${movie.type==='TV Show'?'series':'movie'},${movie.title},${movie.description},${movie.year},'draft') ON CONFLICT(id) DO NOTHING`;await authSql`INSERT INTO nexora_watchlists(user_id,content_id) VALUES(${user.id},${movie.id}) ON CONFLICT(user_id,content_id) DO NOTHING`;const rows=await authSql`SELECT content_id AS id FROM nexora_watchlists WHERE user_id=${user.id} ORDER BY created_at DESC`;return send(res,200,{ids:rows.map(row=>row.id)});}
    db.watchlists[key]=[...new Set([...(db.watchlists[key]||[]),movie.id])];await saveDb();return send(res,200,{ids:db.watchlists[key]});
  }
  if(route.startsWith('/api/watchlist/')&&req.method==='DELETE'){
    const id=route.split('/').pop(),user=await currentUser(req),key=user?.id||req.headers['x-demo-user']||'guest';if(user&&authSql){await authSql`DELETE FROM nexora_watchlists WHERE user_id=${user.id} AND content_id=${id}`;const rows=await authSql`SELECT content_id AS id FROM nexora_watchlists WHERE user_id=${user.id} ORDER BY created_at DESC`;return send(res,200,{ids:rows.map(row=>row.id)});}db.watchlists[key]=(db.watchlists[key]||[]).filter(x=>x!==id);await saveDb();return send(res,200,{ids:db.watchlists[key]});
  }
  if(route==='/api/watch-history'&&req.method==='GET'){
    const user=await currentUser(req);if(!user)return send(res,401,{error:'Sign in to view watch history.'});if(!authSql)return send(res,503,{error:'Watch history storage is not configured.'});const profileId=await activeProfileId(req,user);const rows=await authSql`SELECT content_id AS id,position_seconds AS "positionSeconds",duration_seconds AS "durationSeconds",completed,updated_at AS "updatedAt" FROM nexora_watch_history WHERE user_id=${user.id} AND profile_id=${profileId} ORDER BY updated_at DESC LIMIT 100`;return send(res,200,{history:rows});
  }
  if(route==='/api/watch-history'&&req.method==='POST'){
    const user=await currentUser(req);if(!user)return send(res,401,{error:'Sign in to save watch progress.'});if(!authSql)return send(res,503,{error:'Watch history storage is not configured.'});const b=await bodyJson(req),id=String(b.id||''),movie=movieSeed.find(m=>m.id===id),demo=id==='big-buck-bunny-demo',position=Number(b.positionSeconds),duration=b.durationSeconds==null?null:Number(b.durationSeconds);if(!/^[a-z0-9-]{1,180}$/.test(id)||!Number.isInteger(position)||position<0||position>86400||duration!==null&&(!Number.isInteger(duration)||duration<=0||duration>86400))return send(res,400,{error:'Invalid watch progress.'});
    if(movie)await authSql`INSERT INTO nexora_content(id,content_type,title,synopsis,release_year,status) VALUES(${movie.id},${movie.type==='TV Show'?'series':'movie'},${movie.title},${movie.description},${movie.year},'draft') ON CONFLICT(id) DO NOTHING`;
    if(demo){const country=String(req.headers['x-vercel-ip-country']||'NG').trim().toUpperCase();const allowed=await authSql`SELECT 1 FROM nexora_content c JOIN nexora_content_rights r ON r.content_id=c.id WHERE c.id=${id} AND c.status='published' AND r.territory=${country} AND r.status='active' AND r.demo_allowed=TRUE AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW()) LIMIT 1`;if(!allowed.length)return send(res,403,{error:'Playback rights are not active.'});}
    if(!movie&&!demo){const country=String(req.headers['x-vercel-ip-country']||'NG').trim().toUpperCase();const playable=await authSql`SELECT 1 FROM nexora_content c JOIN nexora_content_rights r ON r.content_id=c.id JOIN nexora_playback_assets a ON a.content_id=c.id WHERE c.id=${id} AND c.status='published' AND r.territory=${country} AND r.status='active' AND r.starts_at<=NOW() AND (r.expires_at IS NULL OR r.expires_at>NOW()) AND (r.svod_allowed OR r.avod_allowed) AND a.asset_type IN ('hls','dash','mp4') AND a.status='ready' LIMIT 1`;if(!playable.length)return send(res,403,{error:'Playback rights are not active for this title and territory.'});}
    const profileId=await activeProfileId(req,user);await authSql`INSERT INTO nexora_watch_history(user_id,profile_id,content_id,position_seconds,duration_seconds,completed) VALUES(${user.id},${profileId},${id},${position},${duration},${Boolean(b.completed)}) ON CONFLICT(user_id,profile_id,content_id) DO UPDATE SET position_seconds=EXCLUDED.position_seconds,duration_seconds=EXCLUDED.duration_seconds,completed=EXCLUDED.completed,updated_at=NOW()`;return send(res,200,{ok:true});
  }
  if(route.startsWith('/api/'))return send(res,404,{error:'API route not found.'});
  if(route==='/')route='/index.html';
  if(['/testimonials','/app','/app/','/app/discover','/app/trending','/app/top-rated','/app/genres','/app/platforms','/app/watchlist','/app/history','/app/account','/signin','/signup'].includes(route)||(route.startsWith('/app/movie/')||route.startsWith('/app/series/')))route='/index.html';
  if(!path.extname(route))route='/index.html';
  const file=path.resolve(root,'.'+route);if(!file.startsWith(root+path.sep)||!existsSync(file))return send(res,404,{error:'Not found'});
  res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-cache'});createReadStream(file).pipe(res);
}
await loadDb();
if (!process.env.VERCEL) {
  http.createServer((req,res)=>handler(req,res).catch(err=>{if([400,413].includes(err.statusCode))return send(res,err.statusCode,{error:err.message});console.error(err);send(res,500,{error:'Something went wrong. Please try again.'});})).listen(port,()=>console.log(`Nexora is ready at http://localhost:${port}`));
}

