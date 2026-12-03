import test from 'node:test';import assert from 'node:assert/strict';import {reconcile,seasonFor} from '../scripts/current-refresh.mjs';
const p={matches:[{id:'oldb-1',home:'A',away:'B',round:'Finale',status:'scheduled'}]};
const r={matchID:1,team1:{teamName:'A'},team2:{teamName:'B'},group:{groupName:'Finale'},matchDateTime:'2027-05-01T18:00:00',matchIsFinished:true,matchResults:[{resultTypeID:2,resultTypeKind:'After90Minutes',pointsTeam1:2,pointsTeam2:1}]};
test('finished match becomes a win',()=>assert.equal(reconcile(p,[r]).matches[0].winner,'A'));
test('reject missing and duplicate records',()=>{assert.throws(()=>reconcile(p,[]));assert.throws(()=>reconcile(p,[r,r]));});
test('reject regressed or conflicting result',()=>{const done=reconcile(p,[r]);assert.throws(()=>reconcile(done,[{...r,matchIsFinished:false}]));assert.throws(()=>reconcile(done,[{...r,matchResults:[{resultTypeID:2,resultTypeKind:'After90Minutes',pointsTeam1:3,pointsTeam2:1}]}]));});
test('semantic types override numeric IDs',()=>{const x=reconcile(p,[{...r,matchResults:[{resultTypeID:3,resultTypeKind:'After90Minutes',pointsTeam1:1,pointsTeam2:1},{resultTypeID:2,resultTypeKind:'AfterExtraTime',pointsTeam1:2,pointsTeam2:1}]}]).matches[0];assert.deepEqual(x.score,[2,1]);assert.deepEqual(x.regular,[1,1]);assert.equal(x.extraTime,true);});
test('unknown numeric result cannot become a final score',()=>assert.throws(()=>reconcile(p,[{...r,matchResults:[{resultTypeID:3,resultTypeKind:'Unknown',pointsTeam1:3,pointsTeam2:1}]}])));
test('season rollover uses German calendar',()=>{assert.equal(seasonFor(new Date('2027-06-30T21:59:00Z')).season,'2026-27');assert.equal(seasonFor(new Date('2027-06-30T22:00:00Z')).season,'2027-28');});
