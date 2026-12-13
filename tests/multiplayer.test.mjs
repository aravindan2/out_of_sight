import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pointInPolygon } from '../shared/polygon.mjs'

const project=resolve('.')
const storage=await mkdtemp(resolve(tmpdir(),'out-of-sight-test-'))
let child,port,viteChild,vitePort
async function freePort(){return await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p))})})}
async function boot(){
 port=port||await freePort()
  child=spawn(process.execPath,['server/index.mjs'],{cwd:project,stdio:'ignore',env:{...process.env,PORT:String(port),DATA_DIR:storage,ROUND_CAP_MS:'2600',HIDING_MS:'5000',CAPTURE_CODE_MS:'10000',CAPTURE_REQUEST_MS:'180',SIGNAL_JAM_MS:'800',QUESTION_COOLDOWN_MS:'20'}})
 const end=Date.now()+8000
 while(Date.now()<end){try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok)return}catch{}await new Promise(r=>setTimeout(r,40))}
 throw new Error('authoritative server did not start')
}
async function stop(){if(child&&!child.killed){const stopped=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');await stopped}}
async function startVite(){
 vitePort=await freePort()
 viteChild=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(vitePort)],{cwd:project,stdio:'ignore',env:{...process.env,API_PROXY_TARGET:`http://127.0.0.1:${port}`}})
 const end=Date.now()+10000
 while(Date.now()<end){try{if((await fetch(`http://127.0.0.1:${vitePort}/`)).ok)return}catch{}await new Promise(r=>setTimeout(r,50))}
 throw new Error('Vite dev server did not start')
}
async function stopVite(){if(viteChild&&!viteChild.killed){const stopped=new Promise(resolve=>viteChild.once('exit',resolve));viteChild.kill('SIGTERM');await stopped}}
const api=()=>`http://127.0.0.1:${port}/api`
const viteApi=()=>`http://127.0.0.1:${vitePort}/api`
async function request(path,body,token){
 const response=await fetch(api()+path,{method:body?'POST':'GET',headers:{...(body?{'content-type':'application/json'}:{}),...(token?{'x-player-id':token}:{})},body:body?JSON.stringify(body):undefined})
 return {status:response.status,data:await response.json()}
}
async function sessionRequest(path,body,token){
 const response=await fetch(api()+path,{method:body?'POST':'GET',headers:{...(body?{'content-type':'application/json'}:{}),...(token?{'x-session-token':token}:{})},body:body?JSON.stringify(body):undefined})
 return {status:response.status,data:await response.json()}
}
let commandCounter=0
async function command(code,token,type,payload={},id=`c${++commandCounter}`){return request(`/rooms/${code}/command`,{id,type,payload},token)}
async function createRoom(){
 const {data:room}=await request('/rooms',{name:'Seeker'})
 const {data:hider}=await request(`/rooms/${room.code}/join`,{name:'Hider'})
 const {data:secondSeeker}=await request(`/rooms/${room.code}/join`,{name:'Second seeker'})
 return {code:room.code,seeker:room.playerId,hider:hider.playerId,secondSeeker:secondSeeker.playerId}
}
async function lockTarget(game){
 assert.equal((await command(game.code,game.seeker,'start')).status,200)
 const secret=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 assert.equal(secret.target,undefined,'uncommitted target is not assigned/revealed')
 const station=secret.stations.find(s=>s.borough==='M')
 assert.ok(station)
 assert.equal((await command(game.code,game.hider,'lock',{station:station.id})).status,200)
 const seekerState=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.equal(seekerState.target,undefined,'seeker never receives hidden complex')
 return station
}
async function enterEndgame(game,station){
 assert.equal((await command(game.code,game.seeker,'checkin',{station:station.id})).status,200)
 const result=await command(game.code,game.seeker,'guess',{station:station.id})
 assert.equal(result.status,200)
 assert.equal(result.data.state.phase,'endgame')
}

test('host pause/resume preserves the round phase and blocks gameplay commands',async()=>{
 const game=await createRoom()
 assert.equal((await command(game.code,game.seeker,'start')).status,200)
 assert.equal((await command(game.code,game.seeker,'pause',{reason:'Safety break'})).status,200)
 const paused=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 assert.equal(paused.phase,'paused')
 assert.equal(paused.pausedPhase,'hiding')
 assert.equal(paused.pauseReason,'Safety break')
 assert.equal((await command(game.code,game.hider,'resume')).status,409,'only host can resume')
 assert.equal((await command(game.code,game.hider,'lock',{station:'invalid'})).status,409,'gameplay remains stopped')
 assert.equal((await command(game.code,game.seeker,'pause',{reason:'Again'})).status,409,'repeated pause is rejected')
 assert.equal((await command(game.code,game.seeker,'resume')).status,200)
 const resumed=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 assert.equal(resumed.phase,'hiding')
 assert.equal(resumed.paused,false)
})

before(async()=>{await boot();await startVite()})
after(async()=>{await stopVite();await stop();await rm(storage,{recursive:true,force:true})})

test('shared browser/server polygon preview includes edge and vertex points',()=>{
 const ring=[[-74,40],[-73,40],[-73,41],[-74,41]]
 assert.equal(pointInPolygon(-74,40.5,ring),true,'point on a vertical edge is inside')
 assert.equal(pointInPolygon(-73,41,ring),true,'polygon vertex is inside')
 assert.equal(pointInPolygon(-74.01,40.5,ring),false,'outside point remains outside')
})

test('Vite development proxy forwards room create and join POSTs to the local authority',async()=>{
 const created=await fetch(`${viteApi()}/rooms`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Proxy host'})})
 assert.equal(created.status,201)
 assert.match(created.headers.get('content-type')||'',/application\/json/)
 const room=await created.json()
 assert.match(room.code,/^[A-F0-9]{6}$/)
 assert.ok(room.playerId&&room.state?.me?.role==='seeker')
 const joined=await fetch(`${viteApi()}/rooms/${room.code}/join`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Proxy hider'})})
 assert.equal(joined.status,201)
 assert.equal((await joined.json()).state.me.role,'hider')
})

test('check-in is separate from three shared guesses; wrong guesses enforce server lockout atomically',async()=>{
 const game=await createRoom(),target=await lockTarget(game)
 const state=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 const wrong=state.stations.find(station=>station.id!==target.id)
 assert.ok(wrong)
 assert.equal((await command(game.code,game.seeker,'checkin',{station:wrong.id})).status,200)
 assert.equal((await request(`/rooms/${game.code}`,null,game.seeker)).data.state.guesses,3,'checking in does not spend a guess')
 const attempts=await Promise.all([
  command(game.code,game.seeker,'guess',{station:wrong.id},'guess-race-a'),
  command(game.code,game.seeker,'guess',{station:wrong.id},'guess-race-b'),
  command(game.code,game.seeker,'guess',{station:wrong.id},'guess-race-c')
 ])
 assert.equal(attempts.filter(result=>result.status===200).length,1,'only the first simultaneous wrong guess is accepted')
 assert.equal(attempts.filter(result=>result.status===409).length,2,'lockout rejects simultaneous follow-ups')
 const after=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.equal(after.guesses,2)
 assert.ok(after.lockUntil>Date.now())
 assert.equal(after.phase,'seeking')
})

test('complete virtual round: verified MTA locations, privacy, radar, card, expiring code, mutual score and reconnect persistence',async()=>{
 const game=await createRoom()
 const seekingCapMs=30_000
 const plan=await command(game.code,game.seeker,'configure-schedule',{
  roundsPerPlayer:1,headStartMs:5_000,seekingCapMs,transitionBufferMs:0,durationCeilingMs:120_000,
 })
 assert.equal(plan.status,200,plan.data.error)
 const station=await lockTarget(game)
  const official=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.equal(official.dataset.count,424)
 assert.equal(official.dataset.source.includes('5f5g-n3cz'),true)
  assert.ok(official.stations.every(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&s.borough!=='SI'))
  const startEvent=official.events.find(event=>event.type==='ROUND_STARTED')
  assert.equal(startEvent.snapshotVersion,official.dataset.version)
  assert.deepEqual(startEvent.snapshotRemaining,official.remaining)
  assert.ok(!Object.hasOwn(startEvent,'target'),'replay snapshot never contains the hider target')
  const bad=await command(game.code,game.seeker,'guess',{station:station.id})
  assert.equal(bad.status,409)
  assert.equal((await request(`/rooms/${game.code}`,null,game.seeker)).data.state.guesses,3,'invalid guess consumes no budget')
  const polygon=[[station.lon,station.lat-.002],[station.lon+.002,station.lat-.002],[station.lon+.002,station.lat+.002],[station.lon,station.lat+.002]]
  const invalidArea=await command(game.code,game.seeker,'lasso',{coordinates:[polygon[0],polygon[2],polygon[1],polygon[3]]})
  assert.equal(invalidArea.status,409,'server rejects malformed/self-crossing exclusion area')
   const manual=await command(game.code,game.seeker,'lasso',{coordinates:polygon})
  assert.equal(manual.status,200)
  assert.ok(manual.data.state.excluded.includes(station.id),'server derives station IDs from submitted polygon')
   assert.ok(manual.data.state.remaining.includes(station.id),'soft area exclusion never mutates hard-clue candidates')
   const lassoEvent=manual.data.state.events.at(-1)
   assert.ok(lassoEvent.snapshotExcluded.includes(station.id),'replay snapshot captures public manual exclusions')
   assert.ok(!Object.hasOwn(lassoEvent,'target'),'replay snapshot does not disclose the hider target')
  const undo=await command(game.code,game.seeker,'undo')
  assert.equal(undo.status,200)
  assert.ok(!undo.data.state.excluded.includes(station.id),'area exclusion can be undone')
  const missingCheckin=await command(game.code,game.seeker,'direction',{station:station.id,direction:'north'})
  assert.equal(missingCheckin.status,409)
  assert.equal((await request(`/rooms/${game.code}`,null,game.seeker)).data.state.questionCount,0,'invalid question consumes no budget')
  assert.equal((await command(game.code,game.seeker,'checkin',{station:station.id})).status,200)
  const badRoute=await command(game.code,game.seeker,'transit',{station:station.id,route:'ZZ'})
  assert.equal(badRoute.status,409)
  assert.equal((await request(`/rooms/${game.code}`,null,game.seeker)).data.state.questionCount,0,'invalid route consumes no budget')
  const direction=await command(game.code,game.seeker,'direction',{station:station.id,direction:'north'})
  assert.equal(direction.status,200)
  assert.match(direction.data.state.answer,/exact boundary as No/)
  assert.ok(direction.data.state.remaining.includes(station.id),'conservative direction filtering preserves overlapping 500m target zone')
  await new Promise(r=>setTimeout(r,25))
  const transitRoute=station.services[0]
  assert.ok(transitRoute)
  const transit=await command(game.code,game.seeker,'transit',{station:station.id,route:transitRoute})
  assert.equal(transit.status,200)
  assert.equal(transit.data.state.events.slice(-1)[0].yes,true)
  const hiderClues=(await request(`/rooms/${game.code}`,null,game.hider)).data.state.clues
  assert.equal(hiderClues.length,2)
  assert.ok(hiderClues.every(clue=>clue.answer&&clue.by),'hider gets server-computed clue history without answering')
  assert.ok(hiderClues.every(clue=>!Object.hasOwn(clue,'target')&&!Object.hasOwn(clue,'captureCode')),'shared clue feed contains no private target or capture secret')
  const falseAnswer=await command(game.code,game.hider,'answer',{yes:false})
  assert.equal(falseAnswer.status,400,'hider cannot submit a potentially false question answer')
  assert.equal((await request(`/rooms/${game.code}`,null,game.seeker)).data.state.questionCount,2)
  await new Promise(r=>setTimeout(r,25))
  const radar=await command(game.code,game.seeker,'radar',{station:station.id,km:.5})
 assert.equal(radar.status,200)
 assert.ok(radar.data.state.remaining.includes(station.id),'conservative 500m zone filter preserves true hiding complex')
 const hiderState=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 assert.ok(hiderState.hand.includes('Signal Jam'),'accepted radar atomically awards hider a card')
  const played=await command(game.code,game.hider,'play-card',{card:'Signal Jam'})
 assert.equal(played.status,200)
 assert.ok(played.data.state.radarBlockedUntil>Date.now(),'Signal Jam installs server-side block')
  const jammed=await command(game.code,game.seeker,'radar',{station:station.id,km:.5})
  assert.match(jammed.data.error,/Signal Jam/)
  const flood=[]
  for(let offset=0;offset<205;offset+=10){
   const batch=await Promise.all(Array.from({length:Math.min(10,205-offset)},(_,index)=>command(game.code,game.seeker,'checkin',{station:station.id},`history-${offset+index}`)))
   flood.push(...batch)
  }
  assert.ok(flood.every(result=>result.status===200))
  const stateAfterHistory=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
  assert.equal(stateAfterHistory.events.length,200)
  assert.equal(stateAfterHistory.questionCount,3,'question budget is independent of capped generic event log')
  assert.equal(stateAfterHistory.clues.length,3,'dedicated clue log survives generic event trimming')
  await new Promise(r=>setTimeout(r,825))
  for(let i=0;i<5;i++){
   const next=await command(game.code,game.seeker,'radar',{station:station.id,km:.5},`budget-${i}`)
    assert.equal(next.status,200,next.data.error)
   await new Promise(r=>setTimeout(r,25))
  }
  const overBudget=await command(game.code,game.seeker,'direction',{station:station.id,direction:'north'})
  assert.equal(overBudget.status,409,'question cap still applies after prior clue events leave the capped event log')
  const cappedHider=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
  assert.equal(cappedHider.questionCount,8)
  assert.equal(cappedHider.clues.length,8,'all authoritative clues remain in reconnect-safe dedicated history')
 await enterEndgame(game,station)
 let hider=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 assert.match(hider.captureCode,/^\d{6}$/)
 let seeker=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.equal(seeker.captureCode,undefined,'capture code is hider-only')
 const wrongCode=await command(game.code,game.seeker,'capture',{action:'request',code:'000000'})
 assert.equal(wrongCode.status,409)
 hider=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 const requestCapture=await command(game.code,game.seeker,'capture',{action:'request',code:hider.captureCode})
 assert.equal(requestCapture.status,200)
 assert.ok(requestCapture.data.state.captureRequest)
 await new Promise(r=>setTimeout(r,220))
 hider=(await request(`/rooms/${game.code}`,null,game.hider)).data.state
 assert.equal(hider.captureRequest,null,'unconfirmed capture challenge expires')
 assert.notEqual(hider.captureCode,undefined)
 const secondRequest=await command(game.code,game.seeker,'capture',{action:'request',code:hider.captureCode})
 assert.equal(secondRequest.status,200)
  const confirmed=await command(game.code,game.hider,'capture',{action:'confirm'},'same-confirm')
 assert.equal(confirmed.status,200)
 assert.equal(confirmed.data.state.phase,'complete')
 assert.ok(confirmed.data.state.score>=0&&confirmed.data.state.score<=seekingCapMs/1000,'score is measured server-side and capped')
 assert.equal(confirmed.data.state.resultSummary.guessesUsed,1)
 assert.deepEqual(confirmed.data.state.resultSummary.guessesByPlayer,{[game.seeker]:1})
 assert.equal(confirmed.data.state.events.slice(-1)[0].type,'CAPTURE_CONFIRMED')
  const seq=confirmed.data.state.seq
  const retry=await command(game.code,game.hider,'capture',{action:'confirm'},'same-confirm')
  assert.equal(retry.status,200,'retrying an acknowledged command returns its saved result')
  assert.equal(retry.data.duplicate,true)
  assert.equal(retry.data.state.seq,seq)
  const newCommand=await command(game.code,game.hider,'capture',{action:'confirm'},'new-confirm')
  assert.equal(newCommand.status,409,'new commands after completion are rejected')
  await stop();await boot()
 const recovered=await request(`/rooms/${game.code}`,null,game.seeker)
 assert.equal(recovered.data.state.seq,seq,'room snapshot and ordered event sequence survive service restart')
  assert.equal(recovered.data.state.target,station.id,'target is disclosed only after round completion')
  assert.equal(recovered.data.state.clues.length,8,'clue history survives reconnect after generic event log truncation')
  const persisted=await readFile(resolve(storage,'rooms.json'),'utf8')
  assert.equal(persisted.includes(game.seeker),true)
  assert.equal(persisted.includes('captureCode'),true,'private fields may exist in server-only durable storage')
  assert.equal(Object.hasOwn(recovered.data.state,'captureCode'),false,'public completed snapshot contains no capture credential')
})

test('hider dispute voids round without awarding survival; unresolved endgame deadline also voids',async()=>{
 const disputed=await createRoom(),target=await lockTarget(disputed)
 await enterEndgame(disputed,target)
 const hs=(await request(`/rooms/${disputed.code}`,null,disputed.hider)).data.state
 assert.equal((await command(disputed.code,disputed.seeker,'capture',{action:'request',code:hs.captureCode})).status,200)
 const voided=await command(disputed.code,disputed.hider,'capture',{action:'dispute'})
 assert.equal(voided.data.state.phase,'void')
 assert.equal(voided.data.state.score,null)
 assert.equal(voided.data.state.voidReason,'Capture disputed by hider')
 const timed=await createRoom(),timeTarget=await lockTarget(timed)
 await enterEndgame(timed,timeTarget)
 await new Promise(r=>setTimeout(r,2700))
 const expired=(await request(`/rooms/${timed.code}`,null,timed.seeker)).data.state
 assert.equal(expired.phase,'void')
 assert.equal(expired.score,null)
 assert.match(expired.voidReason,/deadline/)
})

test('area undo is per-seeker; old local lasso records migrate with inferred ownership',async()=>{
 const game=await createRoom(),station=await lockTarget(game)
 const other=gameStateStation(await request(`/rooms/${game.code}`,null,game.seeker),station)
 const second=(await request(`/rooms/${game.code}`,null,game.secondSeeker)).data.state.stations.find(s=>s.borough==='Q')
 assert.ok(second)
 const square=s=>[[s.lon-.001,s.lat-.001],[s.lon+.001,s.lat-.001],[s.lon+.001,s.lat+.001],[s.lon-.001,s.lat+.001]]
 await command(game.code,game.seeker,'lasso',{coordinates:square(station)})
 await command(game.code,game.secondSeeker,'lasso',{coordinates:square(second)})
 await command(game.code,game.seeker,'lasso',{coordinates:square(other)})
 let snapshot=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.equal(snapshot.manualExclusions.filter(area=>area.byId===game.seeker).length,2)
 assert.ok(snapshot.excluded.includes(second.id))
 await command(game.code,game.seeker,'undo')
 snapshot=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.ok(snapshot.excluded.includes(station.id),'undo removes this seeker’s latest lasso')
 assert.ok(snapshot.excluded.includes(second.id),'undo does not remove another seeker’s lasso')
 await command(game.code,game.seeker,'undo')
 snapshot=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.ok(!snapshot.excluded.includes(station.id))
 assert.ok(snapshot.excluded.includes(second.id))
 assert.equal((await command(game.code,game.seeker,'undo')).status,409,'a seeker with no owned lasso cannot undo another player’s area')
 await command(game.code,game.secondSeeker,'undo')
 snapshot=(await request(`/rooms/${game.code}`,null,game.secondSeeker)).data.state
 assert.ok(!snapshot.excluded.includes(second.id))

 const dbPath=resolve(storage,'rooms.json')
 const database=JSON.parse(await readFile(dbPath,'utf8')),legacy=database[game.code]
 legacy.manualExclusions=[]
 legacy.legacyExcluded=[station.id,second.id]
 legacy.excluded=[[station.id],[second.id]]
 legacy.ownershipMigrationV1=false
 legacy.events=[
  {seq:1,type:'LASSO',by:'Seeker',stations:[station.id]},
  {seq:2,type:'LASSO',by:'Second seeker',stations:[second.id]},
 ]
 legacy.seq=2
 await writeFile(dbPath,JSON.stringify(database))
 await stop();await boot()
 snapshot=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.ok(snapshot.excluded.includes(station.id)&&snapshot.excluded.includes(second.id),'legacy exclusions remain visible after migration')
 assert.equal(snapshot.manualExclusions.find(area=>area.stationIds.includes(station.id)).byId,game.seeker)
 assert.equal(snapshot.manualExclusions.find(area=>area.stationIds.includes(second.id)).byId,game.secondSeeker)
 await command(game.code,game.seeker,'undo')
 snapshot=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.ok(!snapshot.excluded.includes(station.id)&&snapshot.excluded.includes(second.id),'legacy undo is restored only to its original owner')
})

function gameStateStation(response,exclude){
 const state=response.data.state
 return state.stations.find(station=>station.borough==='Bk'&&station.id!==exclude.id)||state.stations.find(station=>station.id!==exclude.id)
}

test('room lobby enforces four-player capacity and prevents late joins',async()=>{
 const owner=(await sessionRequest('/session',{name:'Host'})).data.session
 const created=await sessionRequest('/rooms',{name:'Host'},owner.token)
 assert.equal(created.status,201)
 const code=created.data.code
 for(const name of ['Guest two','Guest three','Guest four']){
  const guest=(await sessionRequest('/session',{name})).data.session
  assert.equal((await sessionRequest(`/rooms/${code}/join`,{name},guest.token)).status,201)
 }
 const extra=(await sessionRequest('/session',{name:'Guest five'})).data.session
 assert.equal((await sessionRequest(`/rooms/${code}/join`,{name:'Guest five'},extra.token)).status,409)
 assert.match((await sessionRequest(`/rooms/${code}/join`,{name:'Guest five'},extra.token)).data.error,/full/i)
 assert.equal((await command(code,owner.id,'start')).status,200)
 const late=(await sessionRequest('/session',{name:'Late'})).data.session
 assert.equal((await sessionRequest(`/rooms/${code}/join`,{name:'Late'},late.token)).status,409)
})

test('malformed commands and oversized bodies are rejected without changing room state',async()=>{
 const game=await createRoom(),before=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 for(const body of [
  {id:'bad-payload',type:'checkin',payload:[]},
  {id:'bad-field',type:'checkin',payload:{station:before.stations[0].id,extra:true}},
  {id:'bad-shape',type:'lasso',payload:{coordinates:[[1,2],[3,4],['x',6]]}},
  {id:'bad-command',type:'drop-database',payload:{}},
 ]){
  const result=await request(`/rooms/${game.code}/command`,body,game.seeker)
  assert.equal(result.status,400)
 }
 const oversized=await fetch(`${api()}/rooms/${game.code}/command`,{method:'POST',headers:{'content-type':'application/json','x-player-id':game.seeker},body:JSON.stringify({id:'large',type:'lasso',payload:{coordinates:Array(20000).fill([1,2])}})})
 assert.equal(oversized.status,413)
 const after=(await request(`/rooms/${game.code}`,null,game.seeker)).data.state
 assert.equal(after.seq,before.seq)
 assert.equal(after.guesses,before.guesses)
 assert.equal(after.questionCount,before.questionCount)
})

test('join bursts are throttled with retry guidance; existing members can reconnect during cooldown',async()=>{
 const host=(await sessionRequest('/session',{name:'Throttle host'})).data.session
 const created=await sessionRequest('/rooms',{name:'Throttle host'},host.token),code=created.data.code
 const members=[host]
 for(const name of ['Throttle two','Throttle three','Throttle four']){
  const session=(await sessionRequest('/session',{name})).data.session
  members.push(session)
  assert.equal((await sessionRequest(`/rooms/${code}/join`,{name},session.token)).status,201)
 }
 let limited
 for(let index=0;index<9;index++){
  const guest=(await sessionRequest('/session',{name:`Burst ${index}`})).data.session
  limited=await sessionRequest(`/rooms/${code}/join`,{name:`Burst ${index}`},guest.token)
 }
 assert.equal(limited.status,429)
 assert.ok(Number(limited.data.error.match(/\d+/)?.[0])>0)
 const reconnect=await sessionRequest(`/rooms/${code}/join`,{name:'Throttle two'},members[1].token)
 assert.equal(reconnect.status,200)
 assert.equal(reconnect.data.state.me.id,members[1].id)
 assert.equal(Object.hasOwn(limited.data,'state'),false,'join throttle response contains no private room state')
})

test('guided practice uses authoritative commands and remains unranked and absent from room membership',async()=>{
 const guest=(await sessionRequest('/session',{name:'Practice learner'})).data.session
 const created=await sessionRequest('/practice',{},guest.token)
 assert.equal(created.status,201)
 const {code,scenario}=created.data
 let state=created.data.state
 assert.equal(state.practice,true)
 assert.equal(state.me.role,'seeker')
 assert.equal(state.standings.length,0)
 assert.equal((await sessionRequest('/home/rooms',null,guest.token)).data.rooms.some(room=>room.code===code),false)
 const invalid=await sessionRequest(`/rooms/${code}/command`,{id:'bad-practice-radar',type:'radar',payload:{station:scenario.reference,km:99}},guest.token)
 assert.equal(invalid.status,409,'practice commands retain normal server validation')
 assert.equal((await sessionRequest(`/rooms/${code}/command`,{id:'practice-checkin',type:'checkin',payload:{station:scenario.reference}},guest.token)).status,200)
 const radar=await sessionRequest(`/rooms/${code}/command`,{id:'practice-radar',type:'radar',payload:{station:scenario.reference,km:2}},guest.token)
 assert.equal(radar.status,200)
 assert.equal(radar.data.state.clues.length,1)
 const target=state.stations.find(station=>station.id===scenario.target)
 const polygon=[[target.lon-.002,target.lat-.002],[target.lon+.002,target.lat-.002],[target.lon+.002,target.lat+.002],[target.lon-.002,target.lat+.002]]
 assert.equal((await sessionRequest(`/rooms/${code}/command`,{id:'practice-lasso',type:'lasso',payload:{coordinates:polygon}},guest.token)).status,200)
 assert.equal((await sessionRequest(`/rooms/${code}/command`,{id:'practice-undo',type:'undo'},guest.token)).status,200)
 await sessionRequest(`/rooms/${code}/command`,{id:'practice-target-checkin',type:'checkin',payload:{station:target.id}},guest.token)
 const guess=await sessionRequest(`/rooms/${code}/command`,{id:'practice-guess',type:'guess',payload:{station:target.id}},guest.token)
 assert.equal(guess.data.state.phase,'endgame')
 const capture=await sessionRequest('/practice/capture',{code},guest.token)
 assert.equal(capture.status,200)
 assert.equal(capture.data.state.phase,'complete')
 assert.deepEqual(capture.data.state.standings,[])
 assert.equal(capture.data.state.roundsCompleted,0)
})

test('durable guest sessions, lobby presence, rotating hider turns, round results and standings',async()=>{
 const hostSession=await sessionRequest('/session',{name:'Host Guest'})
 assert.equal(hostSession.status,200)
 assert.ok(hostSession.data.session.token)
 const created=await sessionRequest('/rooms',{name:'Host Guest'},hostSession.data.session.token)
 assert.equal(created.status,201)
 const host=created.data.state.me.id
 assert.equal((await sessionRequest(`/rooms/${created.data.code}/command`,{id:'too-early',type:'start'},hostSession.data.session.token)).status,409,'host cannot start a one-player lobby')
 const guestTwo=await sessionRequest('/session',{name:'Guest Two'})
 const joinedTwo=await sessionRequest(`/rooms/${created.data.code}/join`,{name:'Guest Two'},guestTwo.data.session.token)
 const guestThree=await sessionRequest('/session',{name:'Guest Three'})
 await sessionRequest(`/rooms/${created.data.code}/join`,{name:'Guest Three'},guestThree.data.session.token)
 assert.equal((await sessionRequest(`/rooms/${created.data.code}/command`,{id:'not-host',type:'start'},guestTwo.data.session.token)).status,409,'only the host can start')
 assert.equal((await sessionRequest(`/rooms/${created.data.code}/command`,{id:'early',type:'start'},hostSession.data.session.token)).status,200)
 let game=(await sessionRequest(`/rooms/${created.data.code}`,null,hostSession.data.session.token)).data.state
 assert.equal(game.phase,'hiding')
 assert.equal(game.roundsPlanned,3)
 assert.equal(game.me.isHost,true)
 const currentHider=game.players.find(player=>player.role==='hider')
 const hideStation=game.stations.find(station=>station.borough==='M')
 await sessionRequest(`/rooms/${created.data.code}/command`,{id:'hide',type:'lock',payload:{station:hideStation.id}},guestTwo.data.session.token)
 game=(await sessionRequest(`/rooms/${created.data.code}`,null,hostSession.data.session.token)).data.state
 assert.equal(game.phase,'seeking')
 const seeker=game.players.find(player=>player.id!==currentHider.id)
 const route=hideStation.services[0]
 const transit=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'clue',type:'transit',payload:{station:hideStation.id,route}},hostSession.data.session.token)
 assert.equal(transit.status,200)
 const checked=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'checkin',type:'checkin',payload:{station:hideStation.id}},hostSession.data.session.token)
 assert.equal(checked.status,200)
 const guessed=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'guess',type:'guess',payload:{station:hideStation.id}},hostSession.data.session.token)
 assert.equal(guessed.data.state.phase,'endgame')
 const secret=(await sessionRequest(`/rooms/${created.data.code}`,null,guestTwo.data.session.token)).data.state
 const capture=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'capture-request',type:'capture',payload:{action:'request',code:secret.captureCode}},hostSession.data.session.token)
 assert.equal(capture.status,200)
 const confirmed=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'capture-confirm',type:'capture',payload:{action:'confirm'}},guestTwo.data.session.token)
 game=confirmed.data.state
 assert.equal(game.phase,'complete')
 assert.equal(game.resultSummary.target,hideStation.id)
 assert.equal(game.resultSummary.clues.length,1)
 assert.equal(game.resultSummary.clues[0].answer.includes(route),true)
 assert.equal(game.captureCode,undefined,'completed result contains no capture secret')
 assert.equal(game.standings.find(row=>row.playerId===currentHider.id).rounds,1)
 assert.equal(game.roundsCompleted,1)
 assert.equal((await sessionRequest(`/rooms/${created.data.code}/command`,{id:'next',type:'next-round'},hostSession.data.session.token)).status,200)
 game=(await sessionRequest(`/rooms/${created.data.code}`,null,hostSession.data.session.token)).data.state
 assert.equal(game.phase,'hiding')
 assert.equal(game.roundNumber,2)
 assert.equal(game.players.find(player=>player.id===guestThree.data.session.id).role,'hider')
 assert.equal(game.players.find(player=>player.id===host).role,'seeker')
  assert.equal(game.target,undefined)
  assert.equal(game.clues.length,0)
  const roundTwoHider=guestThree.data.session.id
  const roundTwoTarget=game.stations.find(station=>station.borough==='M')
  await sessionRequest(`/rooms/${created.data.code}/command`,{id:'hide-two',type:'lock',payload:{station:roundTwoTarget.id}},guestThree.data.session.token)
  await new Promise(resolve=>setTimeout(resolve,2700))
  game=(await sessionRequest(`/rooms/${created.data.code}`,null,hostSession.data.session.token)).data.state
  assert.equal(game.phase,'complete','round result is available after the seeking deadline')
  assert.equal(game.resultSummary.hiderId,roundTwoHider)
  assert.equal((await sessionRequest(`/rooms/${created.data.code}/command`,{id:'next-three',type:'next-round'},hostSession.data.session.token)).status,200)
  game=(await sessionRequest(`/rooms/${created.data.code}`,null,hostSession.data.session.token)).data.state
  const roundThreeTarget=game.stations.find(station=>station.borough==='M')
  await sessionRequest(`/rooms/${created.data.code}/command`,{id:'hide-three',type:'lock',payload:{station:roundThreeTarget.id}},hostSession.data.session.token)
  await new Promise(resolve=>setTimeout(resolve,2700))
  game=(await sessionRequest(`/rooms/${created.data.code}`,null,hostSession.data.session.token)).data.state
  assert.equal(game.sessionComplete,true)
  assert.equal(game.roundsCompleted,3)
  assert.equal((await sessionRequest(`/rooms/${created.data.code}/command`,{id:'guest-rematch',type:'rematch'},guestTwo.data.session.token)).status,409,'rematch is host-only')
  const rematch=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'rematch',type:'rematch'},hostSession.data.session.token)
  assert.equal(rematch.status,200)
  assert.equal(rematch.data.state.code,created.data.code,'rematch keeps the room code')
  assert.equal(rematch.data.state.roundNumber,1)
  assert.equal(rematch.data.state.roundsCompleted,0)
  assert.equal(rematch.data.state.phase,'hiding')
  assert.equal(rematch.data.state.clues.length,0)
  const duplicate=await sessionRequest(`/rooms/${created.data.code}/command`,{id:'rematch',type:'rematch'},hostSession.data.session.token)
  assert.equal(duplicate.status,200)
  assert.equal(duplicate.data.state.roundNumber,1,'duplicate rematch command does not advance or reset twice')
  const home=await sessionRequest('/home/rooms',null,hostSession.data.session.token)
 assert.equal(home.data.rooms[0].code,created.data.code)
 await stop();await boot()
 const restored=await sessionRequest('/home/rooms',null,hostSession.data.session.token)
 assert.equal(restored.status,200)
 assert.equal(restored.data.rooms[0].phase,'hiding','server-issued guest session survives server restart')
 })

test('Home preserves membership; explicit hider leave voids the turn and host transfer is deterministic across races and restart',async()=>{
 const host=(await sessionRequest('/session',{name:'Host'})).data.session
 const guest=(await sessionRequest('/session',{name:'Guest'})).data.session
 const third=(await sessionRequest('/session',{name:'Third'})).data.session
 const created=await sessionRequest('/rooms',{name:'Host'},host.token),code=created.data.code
 await sessionRequest(`/rooms/${code}/join`,{name:'Guest'},guest.token)
 await sessionRequest(`/rooms/${code}/join`,{name:'Third'},third.token)
 assert.equal((await sessionRequest('/home/rooms',null,host.token)).data.rooms.length,1,'Home keeps the durable room membership')
 await sessionRequest(`/rooms/${code}/command`,{id:'start-recovery',type:'start'},host.token)
 const hiding=(await sessionRequest(`/rooms/${code}`,null,guest.token)).data.state
 const target=hiding.stations.find(station=>station.borough==='M')
 await sessionRequest(`/rooms/${code}/command`,{id:'lock-recovery',type:'lock',payload:{station:target.id}},guest.token)
 const refreshed=(await sessionRequest(`/rooms/${code}`,null,third.token)).data.state
 assert.equal(refreshed.phase,'seeking','refresh restores the current turn rather than reshuffling it')
 assert.equal(refreshed.roundNumber,1)
 const snapshot=JSON.parse(await readFile(resolve(storage,'rooms.json'),'utf8'))
 snapshot[code].players.find(player=>player.id===host.id).lastSeenAt=Date.now()-11000
 await writeFile(resolve(storage,'rooms.json'),JSON.stringify(snapshot))
 await stop();await boot()
 const simultaneous=await Promise.all([
  sessionRequest(`/rooms/${code}`,null,guest.token),
  sessionRequest(`/rooms/${code}`,null,third.token),
 ])
 const hosts=simultaneous.map(result=>result.data.state.players.filter(player=>player.host).map(player=>player.id)).flat()
 assert.deepEqual([...new Set(hosts)],[guest.id],'oldest active roster member deterministically inherits host exactly once')
 const afterRestart=await sessionRequest(`/rooms/${code}`,null,guest.token)
 assert.equal(afterRestart.data.state.players.filter(player=>player.host).length,1)
 assert.equal(afterRestart.data.state.players.find(player=>player.id===guest.id).host,true)
 const left=await sessionRequest(`/rooms/${code}/command`,{id:'leave-active-hider',type:'leave'},guest.token)
 assert.equal(left.data.state.phase,'void')
 assert.equal(left.data.state.voidReason,'Active hider explicitly left the room')
 assert.equal(left.data.state.roundsCompleted,0,'abandoned turn is unranked and does not advance rotation')
 assert.equal((await sessionRequest(`/rooms/${code}`,null,guest.token)).status,410,'a departed player cannot silently rejoin')
 assert.equal((await sessionRequest('/home/rooms',null,guest.token)).data.rooms.some(room=>room.code===code),false,'an explicit leaver is not automatically offered the room again')
 const remaining=(await sessionRequest(`/rooms/${code}`,null,third.token)).data.state
 assert.equal(remaining.players.find(player=>player.id===guest.id).departed,true)
 })

test('independent spectator invite stays read-only and exposes only an allowlisted projection through every phase and reconnect',async()=>{
 const host=(await sessionRequest('/session',{name:'Host'})).data.session
 const hider=(await sessionRequest('/session',{name:'Hider'})).data.session
 const created=await sessionRequest('/rooms',{name:'Host'},host.token),code=created.data.code
 await sessionRequest(`/rooms/${code}/join`,{name:'Hider'},hider.token)
 const invitation=await sessionRequest(`/rooms/${code}/spectator-invite`,{},host.token)
 assert.equal(invitation.status,201)
 const invite=invitation.data.invite
 assert.match(invite,new RegExp(`^${code}\\.`))
 assert.equal((await sessionRequest(`/rooms/${code}/spectator-invite`,{},hider.token)).status,403,'only host issues observer links')
 const spectator=async()=>fetch(api()+`/spectators/${invite}`).then(async r=>({status:r.status,data:await r.json()}))
 const checkSafe=state=>{
  assert.equal(state.role,'spectator')
  assert.equal(state.readOnly,true)
  for(const key of ['target','hand','captureCode','captureRequest','answer','checkins','players','me','hiderId','standings','roundHistory'])assert.equal(Object.hasOwn(state.state,key),false,`spectator projection must omit ${key}`)
  assert.equal(Object.hasOwn(state.state,'results'),['complete','void'].includes(state.state.phase))
 }
 let observed=await spectator()
 assert.equal(observed.status,200);checkSafe(observed.data)
 assert.equal(observed.data.state.phase,'lobby')
 assert.equal((await sessionRequest(`/spectators/${invite}`,{id:'cmd',type:'start'},host.token)).status,403)
 await sessionRequest(`/rooms/${code}/command`,{id:'start-spec',type:'start'},host.token)
 observed=await spectator();checkSafe(observed.data);assert.equal(observed.data.state.phase,'hiding')
 const hiddenStation=observed.data.state.stations.find(s=>s.name.includes('Grand Central'))||observed.data.state.stations[0]
 await sessionRequest(`/rooms/${code}/command`,{id:'lock-spec',type:'lock',payload:{station:hiddenStation.id}},hider.token)
 observed=await spectator();checkSafe(observed.data);assert.equal(observed.data.state.phase,'seeking')
 assert.equal(Object.hasOwn(observed.data.state,'target'),false,'live target marker is never included')
 const seekerState=(await sessionRequest(`/rooms/${code}`,null,host.token)).data.state
 await sessionRequest(`/rooms/${code}/command`,{id:'clue-spec',type:'transit',payload:{station:hiddenStation.id,route:hiddenStation.services[0]}},host.token)
 observed=await spectator();checkSafe(observed.data);assert.equal(observed.data.state.clues.length,1)
 await sessionRequest(`/rooms/${code}/command`,{id:'check-spec',type:'checkin',payload:{station:hiddenStation.id}},host.token)
 await sessionRequest(`/rooms/${code}/command`,{id:'guess-spec',type:'guess',payload:{station:hiddenStation.id}},host.token)
 observed=await spectator();checkSafe(observed.data);assert.equal(observed.data.state.phase,'endgame')
 assert.equal(Object.hasOwn(observed.data.state,'target'),false,'endgame station marker remains private to spectators')
 await stop();await boot()
 observed=await spectator();checkSafe(observed.data);assert.equal(observed.data.state.phase,'endgame','observer link survives service restart')
 const hiderState=(await sessionRequest(`/rooms/${code}`,null,hider.token)).data.state
 await sessionRequest(`/rooms/${code}/command`,{id:'request-spec',type:'capture',payload:{action:'request',code:hiderState.captureCode}},host.token)
 await sessionRequest(`/rooms/${code}/command`,{id:'confirm-spec',type:'capture',payload:{action:'confirm'}},hider.token)
 observed=await spectator();checkSafe(observed.data);assert.equal(observed.data.state.phase,'complete')
 assert.equal(observed.data.state.results.target,hiddenStation.id,'target becomes public only in completed results')
 const roster=(await sessionRequest(`/rooms/${code}`,null,host.token)).data.state
 assert.equal(roster.players.length,2,'spectator is not in active roster')
 assert.equal(roster.roundsPlanned,2,'spectator does not affect rotation')
 assert.equal((await spectator()).status,200,'spectator link may be independently reused')
  assert.equal((await fetch(api()+`/spectators/${code}.invalid`)).status,403)
  })

test('host schedule validates through command guards, persists, restores, and drives equal turns',async()=>{
 const host=(await sessionRequest('/session',{name:'Schedule host'})).data.session
 const created=await sessionRequest('/rooms',{name:host.name},host.token),code=created.data.code
 const accounts=[host]
 for(let i=1;i<4;i++){
  const account=(await sessionRequest('/session',{name:`Schedule guest ${i}`})).data.session
  accounts.push(account)
  assert.equal((await sessionRequest(`/rooms/${code}/join`,{name:account.name},account.token)).status,201)
 }
 const schedule={roundsPerPlayer:2,headStartMs:0,seekingCapMs:2600,transitionBufferMs:0,durationCeilingMs:30000}
 const malformed=await sessionRequest(`/rooms/${code}/command`,{id:'schedule-malformed',type:'configure-schedule',payload:{...schedule,unexpected:true}},host.token)
 assert.equal(malformed.status,400,'command guards reject unknown schedule payload fields')
 const invalid=await sessionRequest(`/rooms/${code}/command`,{id:'schedule-invalid',type:'configure-schedule',payload:{...schedule,durationCeilingMs:1000}},host.token)
 assert.equal(invalid.status,409,'host cannot save a plan above the duration ceiling')
 assert.equal((await sessionRequest(`/rooms/${code}/command`,{id:'schedule-nonhost',type:'configure-schedule',payload:schedule},accounts[1].token)).status,409,'only host can change lobby plan')
 const saved=await sessionRequest(`/rooms/${code}/command`,{id:'schedule-save',type:'configure-schedule',payload:schedule},host.token)
 assert.equal(saved.status,200)
 assert.equal(saved.data.state.maximumDurationMs,20800)
 assert.deepEqual(saved.data.state.schedule,schedule)
 const persisted=JSON.parse(await readFile(resolve(storage,'rooms.json'),'utf8'))
 assert.deepEqual(persisted[code].schedule,schedule)
 const started=await sessionRequest(`/rooms/${code}/command`,{id:'schedule-start',type:'start'},host.token)
 assert.equal(started.status,200)
 assert.equal(started.data.state.roundsPlanned,8)
 const roster=accounts.map(account=>account.id)
 const firstHider=started.data.state.hiderId
 const pivot=roster.indexOf(firstHider)
 const rotation=[...roster.slice(pivot),...roster.slice(0,pivot)]
 const expected=Array.from({length:8},(_,i)=>rotation[i%4])
 await stop();await boot()
 let state=(await sessionRequest(`/rooms/${code}`,null,host.token)).data.state
 assert.deepEqual(state.schedule,schedule,'schedule survives service restart')
 assert.equal(state.roundsPlanned,8)
 for(let turn=0;turn<8;turn++){
  assert.equal(state.hiderId,expected[turn],`turn ${turn+1} follows equal rotation`)
  await new Promise(resolve=>setTimeout(resolve,2))
  state=(await sessionRequest(`/rooms/${code}`,null,host.token)).data.state
  assert.equal(state.phase,'complete')
  if(turn<7){
   assert.equal((await sessionRequest(`/rooms/${code}/command`,{id:`schedule-next-${turn}`,type:'next-round'},host.token)).status,200)
   state=(await sessionRequest(`/rooms/${code}`,null,host.token)).data.state
  }
 }
 assert.equal(state.sessionComplete,true)
 assert.equal(state.roundsCompleted,8)

 const second=await sessionRequest('/rooms',{name:host.name},host.token),secondCode=second.data.code
 assert.equal((await sessionRequest(`/rooms/${secondCode}/join`,{name:accounts[1].name},accounts[1].token)).status,201)
 const buffered={roundsPerPlayer:1,headStartMs:0,seekingCapMs:2600,transitionBufferMs:250,durationCeilingMs:10000}
 assert.equal((await sessionRequest(`/rooms/${secondCode}/command`,{id:'buffer-configure',type:'configure-schedule',payload:buffered},host.token)).status,200)
 assert.equal((await sessionRequest(`/rooms/${secondCode}/command`,{id:'buffer-start',type:'start'},host.token)).status,200)
 await new Promise(resolve=>setTimeout(resolve,2))
 state=(await sessionRequest(`/rooms/${secondCode}`,null,host.token)).data.state
 assert.equal(state.phase,'complete')
 const tooSoon=await sessionRequest(`/rooms/${secondCode}/command`,{id:'buffer-too-soon',type:'next-round'},host.token)
 assert.equal(tooSoon.status,409)
 assert.match(tooSoon.data.error,/Transition buffer/)
 await new Promise(resolve=>setTimeout(resolve,270))
 assert.equal((await sessionRequest(`/rooms/${secondCode}/command`,{id:'buffer-ready',type:'next-round'},host.token)).status,200)
})
