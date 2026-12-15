import test from 'node:test';import assert from 'node:assert/strict';import {reconcile,seasonFor,fetchCurrent} from '../scripts/current-refresh.mjs';
const p={matches:[{id:'oldb-1',home:'A',away:'B',round:'Finale',status:'scheduled'}]};
const r={matchID:1,team1:{teamName:'A'},team2:{teamName:'B'},group:{groupName:'Finale'},matchDateTime:'2027-05-01T18:00:00',matchIsFinished:true,matchResults:[{resultTypeID:2,resultTypeKind:'After90Minutes',pointsTeam1:2,pointsTeam2:1}]};
test('finished match becomes a win',()=>assert.equal(reconcile(p,[r]).matches[0].winner,'A'));
test('reject missing and duplicate records',()=>{assert.throws(()=>reconcile(p,[]));assert.throws(()=>reconcile(p,[r,r]));});
test('reject regressed or conflicting result',()=>{const done=reconcile(p,[r]);assert.throws(()=>reconcile(done,[{...r,matchIsFinished:false}]));assert.throws(()=>reconcile(done,[{...r,matchResults:[{resultTypeID:2,resultTypeKind:'After90Minutes',pointsTeam1:3,pointsTeam2:1}]}]));});
test('semantic types override numeric IDs',()=>{const x=reconcile(p,[{...r,matchResults:[{resultTypeID:3,resultTypeKind:'After90Minutes',pointsTeam1:1,pointsTeam2:1},{resultTypeID:2,resultTypeKind:'AfterExtraTime',pointsTeam1:2,pointsTeam2:1}]}]).matches[0];assert.deepEqual(x.score,[2,1]);assert.deepEqual(x.regular,[1,1]);assert.equal(x.extraTime,true);});
test('unknown numeric result cannot become a final score',()=>assert.throws(()=>reconcile(p,[{...r,matchResults:[{resultTypeID:3,resultTypeKind:'Unknown',pointsTeam1:3,pointsTeam2:1}]}])));
test('season rollover uses German calendar',()=>{assert.equal(seasonFor(new Date('2027-06-30T21:59:00Z')).season,'2026-27');assert.equal(seasonFor(new Date('2027-06-30T22:00:00Z')).season,'2027-28');});

const target={year:2026,season:'2026-27'};
const source='https://api.openligadb.de/getmatchdata/dfb/2026';
const previous={...p,season:target.season,source};
const notFound=url=>Object.assign(Error('Source HTTP 404 '+url),{status:404});
test('revision 404 falls back to full season',async()=>{
 const calls=[];const result=await fetchCurrent(previous,{},target,async url=>{calls.push(url);if(url.includes('getavailablegroups'))throw notFound(url);return [r];});
 assert.equal(result.next.matches[0].winner,'A');assert.equal(result.revisions,null);assert.equal(calls[1],source);
});
test('match 404 discovers unique season-specific DFB cup',async()=>{
 const result=await fetchCurrent(previous,{},target,async url=>{
 if(url.includes('getavailablegroups')||url===source)throw notFound(url);
 if(url.endsWith('getavailableleagues'))return [{leagueName:'DFB-Pokal',leagueSeason:'2025',leagueShortcut:'wrong'},{leagueName:'DFB-Pokal',leagueSeason:'2026',leagueShortcut:'dfbp26'},{leagueName:'DFB-Pokal Frauen',leagueSeason:'2026',leagueShortcut:'women'}];
 assert.ok(url.endsWith('/dfbp26/2026'));return [r];});
 assert.ok(result.next.source.endsWith('/dfbp26/2026'));
});
test('ambiguous league discovery rejects without replacing data',async()=>assert.rejects(fetchCurrent(previous,{},target,async url=>{if(url.endsWith('getavailableleagues'))return ['a','b'].map(leagueShortcut=>({leagueName:'DFB-Pokal',leagueSeason:'2026',leagueShortcut}));throw notFound(url);}),/No unique/));
test('fallback still rejects conflicting results',async()=>assert.rejects(fetchCurrent(reconcile(previous,[r]),{},target,async url=>{if(url.includes('getavailablegroups'))throw notFound(url);return [{...r,matchResults:[{resultTypeKind:'After90Minutes',pointsTeam1:3,pointsTeam2:1}]}];}),/Completed result conflict/));
test('wrong season rejected even on valid HTTP response',async()=>assert.rejects(fetchCurrent(previous,{},target,async url=>{if(url.includes('getavailablegroups'))throw notFound(url);return [{...r,matchDateTime:'2025-05-01T18:00:00'}];}),/season mismatch/));
test('revision endpoint 404 falls back without discovery',async()=>{const result=await fetchCurrent(previous,{},target,async url=>{if(url.includes('getavailablegroups'))return [{groupOrderID:1}];if(url.includes('getlastchangedate'))throw notFound(url);assert.equal(url,source);return [r];});assert.equal(result.next.matches[0].winner,'A');});
