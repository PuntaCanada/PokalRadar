import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export function reconcile(previous, rows) {
 if(!Array.isArray(rows)||!rows.length||rows.length>63) throw Error('Invalid source size');
 const seen=new Set(), old=new Map(previous.matches.map(m=>[m.id,m]));
 const valid=s=>Array.isArray(s)&&s.length===2&&s.every(n=>Number.isSafeInteger(n)&&n>=0);
 const matches=rows.map(r=>{
  if(!Number.isSafeInteger(r.matchID)||seen.has(r.matchID)) throw Error('Invalid or duplicate ID');
  seen.add(r.matchID);
  const id='oldb-'+r.matchID, p=old.get(id), home=r.team1?.teamName?.trim(), away=r.team2?.teamName?.trim(), date=r.matchDateTime?.slice(0,10), round=r.group?.groupName;
  if(!home||!away||home===away||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!round||typeof r.matchIsFinished!=='boolean') throw Error('Invalid fixture '+id);
  if(p&&(p.home!==home||p.away!==away||p.round!==round)) throw Error('Fixture identity changed '+id);
  if(p?.status==='completed'&&!r.matchIsFinished) throw Error('Result regressed '+id);
  // Preserve reviewed completed results; any disagreement requires manual review.
  const types=new Map();
  const kind=x=>{
   if(['HalfTime','After90Minutes','AfterExtraTime','AfterPenalties'].includes(x.resultTypeKind))return x.resultTypeKind;
   const name=String(x.resultName??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
   if(/elfmeter/.test(name))return 'AfterPenalties';
   if(/verlangerung|verlaengerung/.test(name))return 'AfterExtraTime';
   if(/90 minuten|regulare spielzeit/.test(name))return 'After90Minutes';
   if(/halbzeit/.test(name))return 'HalfTime';
   return null;
  };
  for(const x of r.matchResults??[]){const pair=[x.pointsTeam1,x.pointsTeam2];if(!valid(pair))throw Error('Invalid result '+id);const k=kind(x);if(!k)continue;if(types.has(k))throw Error('Duplicate result kind '+id);types.set(k,pair);}
  if(p?.status==='completed'&&r.matchIsFinished&&!types.has('After90Minutes')&&!types.has('AfterExtraTime')&&!types.has('AfterPenalties'))throw Error('Unclassified completed result '+id);
  const penalties=types.get('AfterPenalties')??null, extra=types.get('AfterExtraTime')??null;
  const score=r.matchIsFinished?(extra??types.get('After90Minutes')):null;
  if(r.matchIsFinished&&(!valid(score)|| (score[0]===score[1]&&!penalties)|| (penalties&&(score[0]!==score[1]||penalties[0]===penalties[1]))))throw Error('Ambiguous result '+id);
  if(p?.status==='completed'){if(JSON.stringify(p.score)!==JSON.stringify(score)||JSON.stringify(p.penalties??null)!==JSON.stringify(penalties))throw Error('Completed result conflict '+id);return p;}
  const decision=penalties??score;
  return {...p,id,round,date,time:r.matchDateTime.slice(11,16),home,away,score,penalties:r.matchIsFinished?penalties:null,halfTime:r.matchIsFinished?types.get('HalfTime')??null:null,regular:r.matchIsFinished?types.get('After90Minutes')??null:null,extraTime:r.matchIsFinished&&extra?true:null,status:r.matchIsFinished?'completed':'scheduled',winner:decision&&r.matchIsFinished?(decision[0]>decision[1]?home:away):null,homeTier:p?.homeTier??null,awayTier:p?.awayTier??null,formalHome:p?.formalHome??null,venue:p?.venue??null};
 });
 if(previous.matches.some(m=>!seen.has(Number(m.id.slice(5)))))throw Error('Source omitted existing match');
 return {...previous,matches};
}
const esc=s=>String(s??'Unbekannt').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSeason(s,html){
 const rows=s.matches.map(m=>'<tr><td>'+esc(m.round)+'</td><td>'+esc(m.date)+' '+esc(m.time)+'</td><td>'+esc(m.home)+'</td><td>'+esc(m.away)+'</td><td>'+esc(m.score?m.score.join(':')+(m.penalties?' ('+m.penalties.join(':')+' i. E.)':m.extraTime?' n. V.':''):'Offen')+'</td></tr>').join('');
 return html.replace(/<tbody>[\s\S]*?<\/tbody>/,'<tbody>'+rows+'</tbody>').replace(/\d+ Ergebnisse · \d+ offene Spiele/,s.matches.filter(m=>m.status==='completed').length+' Ergebnisse · '+s.matches.filter(m=>m.status==='scheduled').length+' offene Spiele');
}
export function seasonFor(date){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',year:'numeric',month:'numeric'}).formatToParts(date);
 const y=Number(parts.find(p=>p.type==='year').value),m=Number(parts.find(p=>p.type==='month').value);
 const year=y-(m<7?1:0);return {year,season:year+'-'+String(year+1).slice(2)};
}
export async function fetchCurrent(previous,status,target,request,warn=()=>{}) {
 const base='https://api.openligadb.de/';
 const season=String(target.year);
 const sourceFor=code=>base+'getmatchdata/'+code+'/'+season;
 const codeValid=code=>typeof code==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(code);
 const oldCode=previous.source?.match(/^https:\/\/api\.openligadb\.de\/getmatchdata\/([a-zA-Z0-9_-]+)\/\d{4}$/)?.[1];
 let code=oldCode||'dfb';
 const download=async candidate=>{
  const source=sourceFor(candidate), rows=await request(source);
  if(!Array.isArray(rows)||rows.some(r=>typeof r.matchDateTime!=='string'||seasonFor(new Date(r.matchDateTime.slice(0,10)+'T12:00:00Z')).year!==target.year))throw Error('Source season mismatch '+source);
  return {...reconcile(previous,rows),source};
 };
 let revisions=null;
 try{
  const groups=await request(base+'getavailablegroups/'+code+'/'+season);
  if(!Array.isArray(groups)||!groups.length)throw Error('No source groups');
  const next={};
  for(const g of groups){
   if(!Number.isSafeInteger(g.groupOrderID)||Object.hasOwn(next,g.groupOrderID))throw Error('Invalid group');
   const revision=await request(base+'getlastchangedate/'+code+'/'+season+'/'+g.groupOrderID);
   if(typeof revision!=='string'||!Number.isFinite(Date.parse(revision)))throw Error('Invalid revision');
   next[g.groupOrderID]=revision;
  }
  revisions=Object.fromEntries(Object.entries(next).sort(([a],[b])=>Number(a)-Number(b)));
 }catch(error){warn('Revision check unavailable: '+error.message);}
 if(revisions&&status.season===target.season&&status.state==='ok'&&previous.matches.length&&status.source===sourceFor(code)&&JSON.stringify(status.revisions)===JSON.stringify(revisions))return {next:previous,revisions};
 try{return {next:await download(code),revisions};}
 catch(error){
  if(error.status!==404)throw error;
  warn('Match endpoint unavailable: '+error.message);
  const leagues=await request(base+'getavailableleagues');
  if(!Array.isArray(leagues))throw Error('Invalid league list');
  const codes=[...new Set(leagues.filter(l=>String(l.leagueSeason)===season&&codeValid(l.leagueShortcut)&&/^dfb[ -]?pokal(?:\s+\d{4}(?:\s*[/–-]\s*\d{2,4})?)?$/i.test(String(l.leagueName??'').trim())).map(l=>l.leagueShortcut))];
  if(codes.length!==1||codes[0]===code)throw Error('No unique alternate DFB-Pokal source for '+season+'; '+error.message);
  return {next:await download(codes[0]),revisions:null};
 }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const base='public/archiv-erweiterung', statusFile='public/data/current-refresh.json',now=new Date(),target=seasonFor(now);
 let status;try{status=JSON.parse(readFileSync(statusFile,'utf8'))}catch{status={}}
 const dir=base+'/'+target.season,file=dir+'/matches.json',source='https://api.openligadb.de/getmatchdata/dfb/'+target.year;
 try{
  const previous=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{season:target.season,source,license:'ODbL-1.0',matches:[]};
  const headers={'User-Agent':'PokalRadar/1.0 (+https://github.com/PuntaCanada/PokalRadar/issues)'};
  const request=async url=>{
   try{
    const response=await fetch(url,{headers,signal:AbortSignal.timeout(25000)});
    if(!response.ok){const error=Error('Source HTTP '+response.status+' '+url);error.status=response.status;throw error;}
    return await response.json();
   }catch(error){if(error.status)throw error;throw Error('Source request failed '+url+': '+error.message);}
  };
  const {next,revisions}=await fetchCurrent(previous,status,target,request,message=>console.warn(message));
  const changed=JSON.stringify(previous.matches)!==JSON.stringify(next.matches);
  const localToday=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(now);
  const overdue=next.matches.filter(m=>m.status==='scheduled'&&m.date<localToday).length;
  const template=existsSync(dir+'/index.html')?readFileSync(dir+'/index.html','utf8'):readFileSync(base+'/'+readdirSync(base).filter(s=>/^\d{4}-\d{2}$/.test(s)).sort().at(-1)+'/index.html','utf8').replace(/Pokal \d{4}-\d{2}/g,'Pokal '+target.season).replace(/archiv-erweiterung\/\d{4}-\d{2}\//g,'archiv-erweiterung/'+target.season+'/').replace(/getmatchdata\/dfb\/\d{4}/g,'getmatchdata/dfb/'+target.year);
  mkdirSync(dir,{recursive:true});
  writeFileSync(file,JSON.stringify(next,null,2)+'\n');
  writeFileSync(dir+'/index.html',renderSeason(next,template.replace(/https:\/\/api\.openligadb\.de\/getmatchdata\/[a-zA-Z0-9_-]+\/\d{4}/g,next.source)));
  if(!previous.matches.length){
   const index=base+'/index.html',html=readFileSync(index,'utf8');
   if(!html.includes('/'+target.season+'/'))writeFileSync(index,html.replace('</ul>','<li><a href="/archiv-erweiterung/'+target.season+'/">'+target.season+'</a> – laufende Saison</li></ul>'));
  }
  writeFileSync(statusFile,JSON.stringify({season:next.season,lastAttempt:now.toISOString(),lastSuccessfulCheck:now.toISOString(),lastDataChange:changed?now.toISOString():status.lastDataChange??null,overdue,source:next.source,revisions,state:'ok'},null,2)+'\n');
 }catch(error){
  console.error('Refresh rejected:',error.message);
  writeFileSync(statusFile,JSON.stringify({...status,lastAttempt:now.toISOString(),state:'error',attemptedSeason:target.season,error:String(error.message).slice(0,500)},null,2)+'\n');
 }
}
