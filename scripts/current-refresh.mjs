import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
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
  for(const x of r.matchResults??[]){const pair=[x.pointsTeam1,x.pointsTeam2];if(types.has(x.resultTypeID)||!valid(pair))throw Error('Invalid result '+id);types.set(x.resultTypeID,pair);}
  const penalties=types.get(5)??null, extra=types.get(4)??types.get(3)??null;
  const score=r.matchIsFinished?(extra??types.get(2)):null;
  if(r.matchIsFinished&&(!valid(score)|| (score[0]===score[1]&&!penalties)|| (penalties&&(score[0]!==score[1]||penalties[0]===penalties[1]))))throw Error('Ambiguous result '+id);
  if(p?.status==='completed'){if(JSON.stringify(p.score)!==JSON.stringify(score)||JSON.stringify(p.penalties??null)!==JSON.stringify(penalties))throw Error('Completed result conflict '+id);return p;}
  const decision=penalties??score;
  return {...p,id,round,date,time:r.matchDateTime.slice(11,16),home,away,score,penalties:r.matchIsFinished?penalties:null,halfTime:r.matchIsFinished?types.get(1)??null:null,regular:r.matchIsFinished&&!extra&&!penalties?score:null,extraTime:r.matchIsFinished&&extra?true:null,status:r.matchIsFinished?'completed':'scheduled',winner:decision&&r.matchIsFinished?(decision[0]>decision[1]?home:away):null,homeTier:p?.homeTier??null,awayTier:p?.awayTier??null,formalHome:p?.formalHome??null,venue:p?.venue??null};
 });
 if(previous.matches.some(m=>!seen.has(Number(m.id.slice(5)))))throw Error('Source omitted existing match');
 return {...previous,matches};
}
const esc=s=>String(s??'Unbekannt').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSeason(s,html){
 const rows=s.matches.map(m=>'<tr><td>'+esc(m.round)+'</td><td>'+esc(m.date)+' '+esc(m.time)+'</td><td>'+esc(m.home)+'</td><td>'+esc(m.away)+'</td><td>'+esc(m.score?m.score.join(':')+(m.penalties?' ('+m.penalties.join(':')+' i. E.)':m.extraTime?' n. V.':''):'Offen')+'</td></tr>').join('');
 return html.replace(/<tbody>[\s\S]*?<\/tbody>/,'<tbody>'+rows+'</tbody>').replace(/\d+ Ergebnisse · \d+ offene Spiele/,s.matches.filter(m=>m.status==='completed').length+' Ergebnisse · '+s.matches.filter(m=>m.status==='scheduled').length+' offene Spiele');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const dir='public/archiv-erweiterung/'+readdirSync('public/archiv-erweiterung').filter(s=>/^\d{4}-\d{2}$/.test(s)).sort().at(-1);
 const file=dir+'/matches.json', previous=JSON.parse(readFileSync(file,'utf8'));
 const now=new Date().toISOString();
 const response=await fetch(previous.source,{signal:AbortSignal.timeout(25000)});
 if(!response.ok)throw Error('Source HTTP '+response.status);
 const next=reconcile(previous,await response.json());
 const changed=JSON.stringify(previous.matches)!==JSON.stringify(next.matches);
 const statusFile='public/data/current-refresh.json';
 let status;try{status=JSON.parse(readFileSync(statusFile,'utf8'))}catch{status={}}
 const overdue=next.matches.filter(m=>m.status==='scheduled'&&Date.parse(m.date+'T'+m.time+':00+01:00')<Date.now()-6*3600000).length;
 writeFileSync(file,JSON.stringify(next,null,2)+'\n');
 writeFileSync(dir+'/index.html',renderSeason(next,readFileSync(dir+'/index.html','utf8')));
 writeFileSync(statusFile,JSON.stringify({season:next.season,lastSuccessfulCheck:now,lastDataChange:changed?now:status.lastDataChange??null,overdue,source:next.source},null,2)+'\n');
}
