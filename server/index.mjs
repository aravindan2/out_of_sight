import { createServer } from 'node:http'
import { randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const dataDir = resolve(process.env.DATA_DIR||'data')
const dbFile = resolve(dataDir, 'rooms.json')
const {manifest:dataset,stations} = JSON.parse(await readFile(resolve('public/data/stations.json'),'utf8'))
const HIDE_RADIUS_M=500,GUESS_LOCK_MS=15000,QUESTION_COOLDOWN_MS=Number(process.env.QUESTION_COOLDOWN_MS||5000),CAPTURE_CODE_MS=Number(process.env.CAPTURE_CODE_MS||60000),CAPTURE_REQUEST_MS=Number(process.env.CAPTURE_REQUEST_MS||30000),ROUND_CAP_MS=Number(process.env.ROUND_CAP_MS||120000),HIDING_MS=Number(process.env.HIDING_MS||15000),SIGNAL_JAM_MS=Number(process.env.SIGNAL_JAM_MS||60000)
const distanceMeters=(a,b)=>{
 const rad=n=>n*Math.PI/180,R=6371008.8,dLat=rad(a.lat-b.lat),dLon=rad(a.lon-b.lon)
 const h=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2
 return 2*R*Math.asin(Math.min(1,Math.sqrt(h)))
}
const stationFor=id=>stations.find(s=>s.id===String(id))
const pointInPolygon=(lon,lat,ring)=>{
 let inside=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [xi,yi]=ring[i],[xj,yj]=ring[j]
  const cross=(lon-xi)*(yj-yi)-(lat-yi)*(xj-xi)
  if(Math.abs(cross)<1e-10&&lon>=Math.min(xi,xj)-1e-10&&lon<=Math.max(xi,xj)+1e-10&&lat>=Math.min(yi,yj)-1e-10&&lat<=Math.max(yi,yj)+1e-10)return true
  if((yi>lat)!==(yj>lat)&&lon<(xj-xi)*(lat-yi)/(yj-yi)+xi)inside=!inside
 }
 return inside
}
const orientation=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const onSegment=(a,b,p)=>p[0]>=Math.min(a[0],b[0])-1e-10&&p[0]<=Math.max(a[0],b[0])+1e-10&&p[1]>=Math.min(a[1],b[1])-1e-10&&p[1]<=Math.max(a[1],b[1])+1e-10
const segmentsIntersect=(a,b,c,d)=>{
 const o1=orientation(a,b,c),o2=orientation(a,b,d),o3=orientation(c,d,a),o4=orientation(c,d,b),eps=1e-12
 return (o1*o2< -eps&&o3*o4< -eps)||(Math.abs(o1)<eps&&onSegment(a,b,c))||(Math.abs(o2)<eps&&onSegment(a,b,d))||(Math.abs(o3)<eps&&onSegment(c,d,a))||(Math.abs(o4)<eps&&onSegment(c,d,b))
}
function validateLasso(input){
 if(!Array.isArray(input)||input.length<3||input.length>80)return null
 let ring=input.map(point=>Array.isArray(point)&&point.length===2?point.map(Number):[])
 if(ring.some(([lon,lat])=>!Number.isFinite(lon)||!Number.isFinite(lat)||lon< -74.2||lon> -73.6||lat<40.4||lat>41.0))return null
 if(ring.length>3&&ring[0][0]===ring.at(-1)[0]&&ring[0][1]===ring.at(-1)[1])ring=ring.slice(0,-1)
 if(ring.length<3||ring.some((point,i)=>point[0]===ring[(i+1)%ring.length][0]&&point[1]===ring[(i+1)%ring.length][1]))return null
 let area=0
 for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];area+=a[0]*b[1]-b[0]*a[1]}
 if(Math.abs(area)<1e-9)return null
 for(let i=0;i<ring.length;i++)for(let j=i+1;j<ring.length;j++){
  if(j===i||j===(i+1)%ring.length||i===(j+1)%ring.length)continue
  if(segmentsIntersect(ring[i],ring[(i+1)%ring.length],ring[j],ring[(j+1)%ring.length]))return null
 }
 return ring
}
const publicStations=stations.map(s=>({id:s.id,name:s.displayName||s.name,lat:s.lat,lon:s.lon,borough:s.borough,services:s.services}))
let rooms = {}
try { rooms = JSON.parse(await readFile(dbFile, 'utf8')) } catch {}
for(const room of Object.values(rooms)){
 room.manualExclusions=room.manualExclusions||[]
 room.legacyExcluded=[...new Set([...(room.legacyExcluded||[]),...(room.excluded||[]).flat()])]
 room.clues=room.clues||room.events?.filter(event=>['RADAR','DIRECTION','TRANSIT'].includes(event.type))||[]
 room.questionCount=room.questionCount??room.clues.length
 room.lastQuestionAt=room.lastQuestionAt??room.lastRadarAt??0
}
let serial = Promise.resolve()
const persist = () => serial = serial.then(async()=>{await mkdir(dataDir,{recursive:true});await writeFile(dbFile,JSON.stringify(rooms,null,2))})
const json=(res,status,obj)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':'*'});res.end(JSON.stringify(obj))}
const publicView=(room,pid)=>{
 const me=room.players.find(p=>p.id===pid)
 if(!me)return null
 const excluded=[...new Set([...(room.legacyExcluded||[]),...(room.manualExclusions||[]).flatMap(x=>x.stationIds)])]
 return {code:room.code,phase:room.phase,mode:'virtual demo · official station complexes',dataset,players:room.players.map(p=>({id:p.id,name:p.name,role:p.role,connected:true})),me:{id:me.id,name:me.name,role:me.role},stations:publicStations,remaining:room.remaining,excluded,manualExclusions:room.manualExclusions||[],events:room.events,clues:room.clues||[],questionCount:room.questionCount||0,seq:room.seq,deadline:room.deadline,guesses:room.guesses,lockUntil:room.lockUntil,radarBlockedUntil:room.radarBlockedUntil,questionCooldownUntil:(room.lastQuestionAt||0)+QUESTION_COOLDOWN_MS,checkins:room.checkins,answer:room.answer,hand:me.role==='hider'?room.hand:undefined,target:(me.role==='hider'||room.phase==='endgame'||room.phase==='complete')&&room.target?room.target:undefined,captureCode:me.role==='hider'?room.captureCode:undefined,captureCodeExpiresAt:room.captureCodeExpiresAt,captureRequest:room.captureRequest,score:room.score,result:room.result,voidReason:room.voidReason}
}
function advanceDeadlines(room,now=Date.now()){
 const emit=(type,extra={})=>{room.seq++;room.events.push({seq:room.seq,type,at:new Date(now).toISOString(),by:'System',...extra})}
 if(room.phase==='hiding'&&room.deadline<=now){room.phase='complete';room.score=0;room.result='forfeit';emit('HIDER_FORFEIT',{score:0});return true}
 if(room.phase==='seeking'&&room.deadline<=now){room.phase='complete';room.score=ROUND_CAP_MS/1000;room.result='survived';emit('ROUND_CAP_REACHED',{score:room.score});return true}
 if(room.phase==='endgame'&&room.deadline<=now){room.phase='void';room.score=null;room.voidReason='Endgame unresolved at round deadline';room.captureRequest=null;room.captureCode=null;emit('ROUND_VOID',{reason:room.voidReason});return true}
 if(room.phase==='endgame'&&room.captureRequest&&room.captureRequest.expiresAt<=now){room.captureRequest=null;room.captureCode=String(randomInt(100000,999999));room.captureCodeExpiresAt=now+CAPTURE_CODE_MS;room.captureAttempts=0;emit('CAPTURE_REQUEST_EXPIRED',{captureCodeExpiresAt:room.captureCodeExpiresAt});return true}
 if(room.phase==='endgame'&&!room.captureRequest&&room.captureCodeExpiresAt&&room.captureCodeExpiresAt<=now){room.captureCode=String(randomInt(100000,999999));room.captureCodeExpiresAt=now+CAPTURE_CODE_MS;room.captureAttempts=0;emit('CAPTURE_CODE_ROTATED',{captureCodeExpiresAt:room.captureCodeExpiresAt});return true}
 return false
}
const server=createServer(async(req,res)=>{
 if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-player-id','access-control-allow-methods':'GET,POST,OPTIONS'});return res.end()}
 let body={};try{if(req.method==='POST'){body=await new Promise((ok,bad)=>{let s='';req.on('data',x=>s+=x);req.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch{bad()}})})}}catch{return json(res,400,{error:'Invalid JSON'})}
 const url=new URL(req.url,'http://localhost')
 if(url.pathname==='/api/health')return json(res,200,{ok:true,rooms:Object.keys(rooms).length})
 if(url.pathname==='/api/rooms'&&req.method==='POST'){
  const playerId=randomUUID(),code=randomBytes(4).toString('hex').slice(0,6).toUpperCase()
  rooms[code]={code,phase:'lobby',players:[{id:playerId,name:String(body.name||'Host').slice(0,24),role:'seeker'}],target:null,remaining:stations.map(s=>s.id),manualExclusions:[],events:[],clues:[],questionCount:0,seq:0,commands:{},guesses:3,lockUntil:0,radarBlockedUntil:0,checkins:{},deadline:null,answer:null,hand:[],score:null,captureCode:null,captureCodeExpiresAt:null,captureRequest:null,voidReason:null,lastQuestionAt:0}
  rooms[code].host=playerId;await persist();return json(res,201,{code,playerId,state:publicView(rooms[code],playerId)})
 }
 const match=url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)(?:\/(join|command))?$/)
 if(!match)return json(res,404,{error:'Not found'})
 const [,code,action]=match,room=rooms[code]
 if(!room)return json(res,404,{error:'Room not found'})
 if(action==='join'&&req.method==='POST'){
  if(room.phase!=='lobby')return json(res,409,{error:'Round already started'})
  if(room.players.length>=8)return json(res,409,{error:'Room full'})
   const playerId=randomUUID();room.players.push({id:playerId,name:String(body.name||'Player').slice(0,24),role:room.players.some(p=>p.role==='hider')?'seeker':'hider'})
  await persist();return json(res,201,{code,playerId,state:publicView(room,playerId)})
 }
 const pid=req.headers['x-player-id']
 if(!pid||!room.players.some(p=>p.id===pid))return json(res,403,{error:'Room membership required'})
 const changed=advanceDeadlines(room)
 if(changed)await persist()
 if(action==='command'&&req.method==='POST'){
  const {id,type,payload={}}=body
  if(!id||typeof id!=='string'||id.length>100)return json(res,400,{error:'Command id required'})
  const commandKey=`${pid}:${id}`
  if(room.commands[commandKey])return json(res,200,{...room.commands[commandKey],duplicate:true})
  const player=room.players.find(p=>p.id===pid),now=Date.now()
  const fail=(message)=>json(res,409,{error:message,seq:room.seq})
   const event=(eventType,extra={})=>{room.seq++;const e={seq:room.seq,type:eventType,at:new Date().toISOString(),by:player.name,...extra};room.events.push(e);if(room.events.length>200)room.events.shift();return e}
  if(type==='start'){
   if(pid!==room.host||room.phase!=='lobby'||room.players.length<2)return fail('Host must start a room with at least two players')
   room.target=null;room.phase='hiding';room.deadline=now+HIDING_MS;event('ROUND_STARTED',{deadline:room.deadline})
  } else if(type==='lock'){
    if(player.role!=='hider'||room.phase!=='hiding'||now>room.deadline||!stations.some(s=>s.id===payload.station))return fail('Invalid or late hide selection')
   room.target=payload.station;room.phase='seeking';room.seekingStartedAt=now;room.deadline=now+ROUND_CAP_MS;room.remaining=stations.map(s=>s.id);event('HIDER_LOCKED');event('SEEKING_STARTED',{deadline:room.deadline})
   } else if(type==='radar'||type==='direction'||type==='transit'){
    if(player.role!=='seeker'||room.phase!=='seeking')return fail('Questions are only available to seekers during seeking')
    if((room.questionCount||0)>=8)return fail('Question limit reached')
    if(now<room.radarBlockedUntil)return fail('Signal Jam is blocking questions')
    if(now-room.lastQuestionAt<QUESTION_COOLDOWN_MS)return fail(`Questions are on the shared ${QUESTION_COOLDOWN_MS/1000}-second cooldown`)
    const ref=stations.find(s=>s.id===String(payload.station)),target=stationFor(room.target)
    if(!ref||!target)return fail('Select a valid reference station')
    if(type!=='transit'&&room.checkins[player.id]!==ref.id)return fail('Check in at this reference station before asking Radar or Direction')
    let yes,answer,eventType,details={}
    if(type==='radar'){
     const km=Number(payload.km)
     if(![.5,1,2,5].includes(km))return fail('Choose one of the preset radar ranges')
     const radius=km*1000,distance=distanceMeters(ref,target);yes=distance<=radius
     room.remaining=room.remaining.filter(id=>{const s=stationFor(id),d=distanceMeters(ref,s);return yes?d<=radius+HIDE_RADIUS_M+0.05:d+HIDE_RADIUS_M>radius-0.05})
     answer=`${yes?'Yes':'No'} — ${distance<1000?`${Math.round(distance)} m`:`${(distance/1000).toFixed(1)} km`} from ${ref.display_name||ref.stop_name}.`
     eventType='RADAR';details={radiusMeters:radius,km}
    }else if(type==='direction'){
     const direction=String(payload.direction||'')
     if(!['north','south','east','west'].includes(direction))return fail('Choose north, south, east, or west')
     const delta=direction==='north'?target.lat-ref.lat:direction==='south'?ref.lat-target.lat:direction==='east'?target.lon-ref.lon:ref.lon-target.lon
     yes=delta>0
     const latRadius=(HIDE_RADIUS_M+2)/111320
     room.remaining=room.remaining.filter(id=>{const s=stationFor(id),lonRadius=(HIDE_RADIUS_M+2)/(111320*Math.cos((s.lat+latRadius)*Math.PI/180));if(direction==='north')return yes?s.lat+latRadius>=ref.lat:s.lat-latRadius<=ref.lat;if(direction==='south')return yes?s.lat-latRadius<=ref.lat:s.lat+latRadius>=ref.lat;if(direction==='east')return yes?s.lon+lonRadius>=ref.lon:s.lon-lonRadius<=ref.lon;return yes?s.lon-lonRadius<=ref.lon:s.lon+lonRadius>=ref.lon})
     answer=`${yes?'Yes':'No'} — the hider is ${yes?'to the ':'not to the '}${direction} of ${ref.display_name||ref.stop_name}. The server treats an exact boundary as No.`
     eventType='DIRECTION';details={direction}
    }else{
     const route=String(payload.route||'')
     if(!/^[A-Z0-9]{1,2}$/.test(route)||!new Set(stations.flatMap(s=>s.services)).has(route))return fail('Choose a valid MTA service')
     yes=target.services.includes(route);room.remaining=room.remaining.filter(id=>stationFor(id).services.includes(route)===yes)
     answer=`${yes?'Yes':'No'} — ${target.display_name||target.stop_name} ${yes?'serves':'does not serve'} ${route}.`
     eventType='TRANSIT';details={route}
    }
    room.answer=answer;room.lastQuestionAt=now
    if(room.hand.length<3)room.hand.push('Signal Jam')
    const clue=event(eventType,{family:type,referenceStation:ref.id,answer,yes,candidateCount:room.remaining.length,...details})
    room.clues=room.clues||[];room.clues.push(clue);room.questionCount=(room.questionCount||0)+1
   } else if(type==='lasso'){
    if(player.role!=='seeker'||room.phase!=='seeking')return fail('Area deductions are only available to seekers during seeking')
    const coordinates=validateLasso(payload.coordinates)
    if(!coordinates)return fail('Draw a valid, non-self-intersecting polygon inside the NYC station area (at least three vertices)')
    const stationIds=stations.filter(s=>pointInPolygon(s.lon,s.lat,coordinates)).map(s=>s.id)
    room.manualExclusions=room.manualExclusions||[]
    const alreadyExcluded=new Set(room.manualExclusions.flatMap(area=>area.stationIds))
    room.manualExclusions.push({coordinates,stationIds,by:player.name})
    event('LASSO',{coordinates,stations:stationIds,candidateCount:stationIds.filter(id=>room.remaining.includes(id)&&!alreadyExcluded.has(id)).length})
  } else if(type==='undo'){
    if(player.role!=='seeker'||!room.manualExclusions?.length)return fail('Nothing to undo')
    const undone=room.manualExclusions.pop();event('UNDO',{stations:undone.stationIds})
  } else if(type==='checkin'){
   if(player.role!=='seeker'||room.phase!=='seeking'||!stations.some(s=>s.id===payload.station))return fail('Invalid check-in')
   room.checkins[pid]=payload.station;event('CHECK_IN',{station:payload.station})
  } else if(type==='guess'){
   if(player.role!=='seeker'||room.phase!=='seeking'||!room.checkins[pid]||room.checkins[pid]!==payload.station||room.guesses<=0||now<room.lockUntil)return fail('Check in at that station first; guess may be locked')
   room.guesses--;if(payload.station===room.target){room.phase='endgame';room.captureCode=String(randomInt(100000,999999));room.captureCodeExpiresAt=now+CAPTURE_CODE_MS;room.captureRequest=null;room.captureAttempts=0;event('ENDGAME_STARTED',{captureCodeExpiresAt:room.captureCodeExpiresAt})}else{room.lockUntil=now+GUESS_LOCK_MS;event('WRONG_GUESS',{guesses:room.guesses,lockUntil:room.lockUntil})}
  } else if(type==='play-card'){
   if(player.role!=='hider'||room.phase!=='seeking'||!room.hand.includes(payload.card))return fail('Card not in your hand')
    room.hand.splice(room.hand.indexOf(payload.card),1);room.radarBlockedUntil=now+SIGNAL_JAM_MS;event('CARD_PLAYED',{card:payload.card,radarBlockedUntil:room.radarBlockedUntil})
  } else if(type==='capture'){
   if(room.phase!=='endgame')return fail('Not in endgame')
   if(now>room.deadline){room.phase='void';room.score=null;room.voidReason='Capture unresolved at round deadline';event('ROUND_VOID',{reason:room.voidReason})}
   else if(payload.action==='request'&&player.role==='seeker'){
    const input=String(payload.code||''),actual=String(room.captureCode||'')
    if(now>room.captureCodeExpiresAt||input.length!==actual.length||!timingSafeEqual(Buffer.from(input),Buffer.from(actual))){
     room.captureAttempts=(room.captureAttempts||0)+1
     if(room.captureAttempts>=5){room.captureCode=String(randomInt(100000,999999));room.captureCodeExpiresAt=now+CAPTURE_CODE_MS;room.captureAttempts=0;event('CAPTURE_CODE_ROTATED',{captureCodeExpiresAt:room.captureCodeExpiresAt})}
      await persist();return fail('Capture code is incorrect or expired')
    }
    room.captureRequest={by:pid,requestedAt:now,expiresAt:Math.min(now+CAPTURE_REQUEST_MS,room.deadline)};event('CAPTURE_REQUESTED',{expiresAt:room.captureRequest.expiresAt})
   } else if(payload.action==='confirm'&&player.role==='hider'&&room.captureRequest&&now<=room.captureRequest.expiresAt){
    room.phase='complete';room.result='captured';room.score=Math.min(ROUND_CAP_MS/1000,Math.max(0,Math.floor((now-room.seekingStartedAt)/1000)));room.captureCode=null;room.captureRequest=null;event('CAPTURE_CONFIRMED',{score:room.score})
   } else if(payload.action==='dispute'&&player.role==='hider'&&room.captureRequest){
    room.phase='void';room.result='void';room.score=null;room.voidReason='Capture disputed by hider';room.captureCode=null;room.captureRequest=null;event('ROUND_VOID',{reason:room.voidReason})
   } else return fail('No live capture request or role not permitted')
  } else return json(res,400,{error:'Unknown command'})
  const result={seq:room.seq};room.commands[commandKey]=result;await persist();return json(res,200,{...result,state:publicView(room,pid)})
 }
  if(req.method==='GET')return json(res,200,{state:publicView(room,pid)})
 return json(res,404,{error:'Not found'})
})
const port=Number(process.env.PORT||8787)
server.listen(port,'0.0.0.0',()=>console.log(`Out of Sight local authority listening on :${port}`))
