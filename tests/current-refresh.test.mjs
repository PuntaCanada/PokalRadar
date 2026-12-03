import test from 'node:test';import assert from 'node:assert/strict';import {reconcile} from '../scripts/current-refresh.mjs';
const p={matches:[{id:'oldb-1',home:'A',away:'B',round:'Finale',status:'scheduled'}]};
const r={matchID:1,team1:{teamName:'A'},team2:{teamName:'B'},group:{groupName:'Finale'},matchDateTime:'2027-05-01T18:00:00',matchIsFinished:true,matchResults:[{resultTypeID:2,pointsTeam1:2,pointsTeam2:1}]};
test('finished match becomes a win',()=>assert.equal(reconcile(p,[r]).matches[0].winner,'A'));
test('reject missing and duplicate records',()=>{assert.throws(()=>reconcile(p,[]));assert.throws(()=>reconcile(p,[r,r]));});
test('reject regressed or conflicting result',()=>{const done=reconcile(p,[r]);assert.throws(()=>reconcile(done,[{...r,matchIsFinished:false}]));assert.throws(()=>reconcile(done,[{...r,matchResults:[{resultTypeID:2,pointsTeam1:3,pointsTeam2:1}]}]));});
