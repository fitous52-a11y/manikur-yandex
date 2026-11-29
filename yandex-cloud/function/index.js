const crypto = require('node:crypto');
const { TypedData } = require('ydb-sdk');
const { getDriver } = require('./database');
const { promisify } = require('node:util');
const pbkdf2 = promisify(crypto.pbkdf2);
const quote = value => `'${String(value ?? '').replace(/'/g, "''")}'`;
const num = value => { const n=Number(value); if(!Number.isSafeInteger(n)||n<0) throw new Error('invalid numeric value'); return String(n); };
async function q(sql) {
  const d=await getDriver();
  return d.tableClient.withSession(async s => {
    const r=await s.executeQuery(sql);
    const rs=r.resultSets?.[0];
    return rs ? TypedData.createNativeObjects(rs) : [];
  });
}
const json=(code,data)=>({statusCode:code,headers:{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':process.env.ALLOWED_ORIGIN||'null','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'},body:JSON.stringify(data),isBase64Encoded:false});
const error=(status,code,message)=>json(status,{error:{code,message}});
const phoneNorm=x=>String(x||'').replace(/[^\d+]/g,'');
const validDate=x=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(x||'')))return false;const d=new Date(x+'T12:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===x;};
const validTime=x=>/^([01]\d|2[0-3]):[0-5]\d$/.test(String(x||''));
const minutes=x=>Number(x.slice(0,2))*60+Number(x.slice(3));
const validSettings=s=>s&&typeof s.masterName==='string'&&s.masterName.trim().length>0&&s.masterName.length<=100&&typeof s.masterTitle==='string'&&s.masterTitle.length<=160&&validTime(s.workStart)&&validTime(s.workEnd)&&minutes(s.workStart)<minutes(s.workEnd)&&Number.isInteger(Number(s.slotStepMin))&&Number(s.slotStepMin)>=5&&Number(s.slotStepMin)<=240&&Array.isArray(s.workDays)&&s.workDays.length>0&&s.workDays.every(d=>Number.isInteger(d)&&d>=0&&d<=6)&&new Set(s.workDays).size===s.workDays.length&&Number.isInteger(Number(s.bookingDaysAhead))&&Number(s.bookingDaysAhead)>=1&&Number(s.bookingDaysAhead)<=365;
const validService=s=>s&&typeof s.id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(s.id)&&typeof s.name==='string'&&s.name.trim().length>0&&s.name.length<=120&&Number.isInteger(Number(s.durationMin))&&Number(s.durationMin)>=5&&Number(s.durationMin)<=600&&Number.isInteger(Number(s.price))&&Number(s.price)>=0&&Number(s.price)<=1000000;
const withinBookingWindow=async date=>{const s=await settings();const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const today=`${p.year}-${p.month}-${p.day}`;const delta=(Date.parse(`${date}T00:00:00Z`)-Date.parse(`${today}T00:00:00Z`))/86400000;return Number.isInteger(delta)&&delta>=0&&delta<Number(s.booking_days_ahead);};
const mapA=x=>({id:x.id,date:x.date,time:x.time,durationMin:Number(x.duration_min),serviceId:x.service_id,serviceName:x.service_name,clientName:x.client_name,clientPhone:x.client_phone,note:x.note||'',status:x.status,createdAt:Number(x.created_at),blocked:Boolean(x.blocked)});
async function settings(){let [s]=await q('SELECT * FROM settings WHERE id="main";');if(!s)throw new Error('Database is not initialized');return s;}
async function pinHash(pin,salt){return (await pbkdf2(String(pin),salt,180000,32,'sha256')).toString('hex');}
async function authorized(pin){if(!/^\d{6,8}$/.test(String(pin||'')))return false;const s=await settings();const [salt,hash]=String(s.pin_hash).split(':');if(!salt||!/^[a-f0-9]{64}$/i.test(hash||''))return false;const actual=await pinHash(pin,salt);return crypto.timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(hash,'hex'));}
const failedMasterLogins=new Map();
const loginWindowMs=15*60*1000, maxLoginAttempts=5;
const sourceIp=event=>event.requestContext?.identity?.sourceIp||event.requestContext?.http?.sourceIp||event.requestContext?.sourceIp||'';
function loginBlocked(ip,now){const entry=failedMasterLogins.get(ip);if(!entry)return false;if(entry.blockedUntil>now)return true;if(now-entry.windowStartedAt>=loginWindowMs){failedMasterLogins.delete(ip);return false;}return entry.attempts>=maxLoginAttempts;}
function recordLoginFailure(ip,now){if(!ip)return;let entry=failedMasterLogins.get(ip);if(!entry||now-entry.windowStartedAt>=loginWindowMs)entry={windowStartedAt:now,attempts:0,blockedUntil:0};entry.attempts++;if(entry.attempts>=maxLoginAttempts)entry.blockedUntil=now+loginWindowMs;failedMasterLogins.set(ip,entry);if(failedMasterLogins.size>1000)for(const [key,value] of failedMasterLogins)if(now-value.windowStartedAt>=loginWindowMs)failedMasterLogins.delete(key);}
async function scheduleAllows(date,time,duration){
 const s=await settings();const day=new Date(`${date}T12:00:00Z`).getUTCDay();
 if(!JSON.parse(s.work_days).includes(day))return false;
 const start=Number(time.slice(0,2))*60+Number(time.slice(3));
 const open=Number(s.work_start.slice(0,2))*60+Number(s.work_start.slice(3)),close=Number(s.work_end.slice(0,2))*60+Number(s.work_end.slice(3));
 return start>=open&&start+duration<=close;
}
async function getService(id){return (await q(`SELECT * FROM services WHERE id=${quote(id)} AND active=true;`))[0];}
// Read conflicts and write the appointment in one serializable YDB transaction.
// A concurrent request that checked the same date range is forced to retry/fail
// by YDB's serializable conflict detection instead of double-booking the slot.
async function insertAppointmentSerializable(data){
 const d=await getDriver();
 if(!await scheduleAllows(data.date,data.time,Number(data.durationMin)))return {unavailable:true};
 const id=crypto.randomUUID(),created=Date.now();
 const conflictSql=`SELECT id,time,duration_min FROM appointments WHERE date=${quote(data.date)} AND status!="cancelled";`;
 return d.tableClient.withSession(async session=>{
  const first=await session.executeQuery(conflictSql,{}, {beginTx:{serializableReadWrite:{}},commitTx:false});
  const txId=first.txMeta?.id;
  if(!txId)throw new Error('YDB did not return transaction id');
  const rows=first.resultSets?.[0]?TypedData.createNativeObjects(first.resultSets[0]):[];
  const start=Number(data.time.slice(0,2))*60+Number(data.time.slice(3));
  const conflicts=rows.some(row=>{const occupied=Number(row.time.slice(0,2))*60+Number(row.time.slice(3));return start<occupied+Number(row.duration_min)&&occupied<start+Number(data.durationMin);});
  if(conflicts){await session.rollbackTransaction({txId});return null;}
  try{
   await session.executeQuery(`INSERT INTO appointments (id,date,time,duration_min,service_id,service_name,client_name,client_phone,phone_normalized,note,status,blocked,created_at) VALUES (${quote(id)},${quote(data.date)},${quote(data.time)},${num(data.durationMin)},${quote(data.serviceId)},${quote(data.serviceName)},${quote(data.clientName)},${quote(data.clientPhone)},${quote(phoneNorm(data.clientPhone))},${quote(data.note)},"confirmed",${data.blocked?'true':'false'},${num(created)});`,{}, {txId,commitTx:true});
   return {id,...data,status:'confirmed',createdAt:created};
  }catch(e){try{await session.rollbackTransaction({txId});}catch{} throw e;}
 });
}
async function updateAppointmentSerializable(id,patch){
 const d=await getDriver();
 return d.tableClient.withSession(async session=>{
  const first=await session.executeQuery(`SELECT * FROM appointments WHERE id=${quote(id)};`,{}, {beginTx:{serializableReadWrite:{}},commitTx:false});
  const txId=first.txMeta?.id;if(!txId)throw new Error('YDB did not return transaction id');
  const selected=first.resultSets?.[0]?TypedData.createNativeObjects(first.resultSets[0]):[];
  const old=selected[0];if(!old){await session.rollbackTransaction({txId});return {missing:true};}
  const newService=patch.serviceId?await getService(patch.serviceId):null;
  if(patch.serviceId&&!newService){await session.rollbackTransaction({txId});return {invalid:true};}
  const date=patch.date||old.date,time=patch.time||old.time,duration=Number(patch.durationMin||newService?.duration_min||old.duration_min);
  if(!validDate(date)||!validTime(time)||!Number.isInteger(duration)||duration<1){await session.rollbackTransaction({txId});return {invalid:true};}
  if(patch.status!==undefined&&!['confirmed','done','cancelled'].includes(patch.status)||patch.clientName!==undefined&&(typeof patch.clientName!=='string'||patch.clientName.length>120)||patch.clientPhone!==undefined&&(typeof patch.clientPhone!=='string'||patch.clientPhone.length>32)||patch.note!==undefined&&(typeof patch.note!=='string'||patch.note.length>1000)){await session.rollbackTransaction({txId});return {invalid:true};}
  const schedulingChanged=date!==old.date||time!==old.time||duration!==Number(old.duration_min);
  if(schedulingChanged){
   if(!await scheduleAllows(date,time,duration)){await session.rollbackTransaction({txId});return {unavailable:true};}
   const others=await session.executeQuery(`SELECT id,time,duration_min FROM appointments WHERE date=${quote(date)} AND status!="cancelled";`,{}, {txId,commitTx:false});
   const rows=others.resultSets?.[0]?TypedData.createNativeObjects(others.resultSets[0]):[];
   const start=minutes(time);
   if(rows.some(row=>row.id!==id&&start<minutes(row.time)+Number(row.duration_min)&&minutes(row.time)<start+duration)){await session.rollbackTransaction({txId});return {occupied:true};}
  }
  const phone=patch.clientPhone??old.client_phone;
  const serviceId=newService?.id??old.service_id,serviceName=newService?.name??old.service_name;
  await session.executeQuery(`UPDATE appointments SET date=${quote(date)},time=${quote(time)},duration_min=${num(duration)},service_id=${quote(serviceId)},service_name=${quote(serviceName)},client_name=${quote(patch.clientName??old.client_name)},client_phone=${quote(phone)},phone_normalized=${quote(phoneNorm(phone))},note=${quote(patch.note??old.note)},status=${quote(patch.status??old.status)},blocked=${patch.blocked===undefined?(old.blocked?'true':'false'):(patch.blocked?'true':'false')} WHERE id=${quote(id)};`,{}, {txId,commitTx:true});
  return {appointment:mapA({...old,date,time,duration_min:duration,service_id:serviceId,service_name:serviceName,client_name:patch.clientName??old.client_name,client_phone:phone,phone_normalized:phoneNorm(phone),note:patch.note??old.note,status:patch.status??old.status,blocked:patch.blocked===undefined?old.blocked:patch.blocked})};
 });
}
exports.handler=async event=>{
 const origin=event.headers?.Origin||event.headers?.origin;
 if(event.httpMethod==='OPTIONS') return json(200,{ok:true});
 if(process.env.ALLOWED_ORIGIN&&origin!==process.env.ALLOWED_ORIGIN)return error(403,'origin','Origin not allowed');
 try {
  const path=event.path||'/',method=event.httpMethod||'GET',body=event.body?JSON.parse(event.body):{},params=event.queryStringParameters||{};
  if(path==='/api/health'){await settings();return json(200,{ok:true,database:'connected'});}
  if(path==='/api/bootstrap'){
   const s=await settings(),services=await q('SELECT id,name,duration_min,price FROM services WHERE active=true ORDER BY name;');
   return json(200,{settings:{masterName:s.master_name,masterTitle:s.master_title,workStart:s.work_start,workEnd:s.work_end,slotStepMin:Number(s.slot_step_min),workDays:JSON.parse(s.work_days),bookingDaysAhead:Number(s.booking_days_ahead)},services:services.map(x=>({id:x.id,name:x.name,durationMin:Number(x.duration_min),price:Number(x.price)}))});
  }
  if(path==='/api/slots'){
   const s=await settings(),date=params.date,duration=Number(params.durationMin);if(!validDate(date)||!Number.isInteger(duration)||duration<5||duration>600)return error(400,'input','Invalid date or duration');
   if(!JSON.parse(s.work_days).includes(new Date(`${date}T12:00:00Z`).getUTCDay()))return json(200,{slots:[]});
   const appointments=await q(`SELECT time,duration_min FROM appointments WHERE date=${quote(date)} AND status!="cancelled";`);
   const start=Number(s.work_start.slice(0,2))*60+Number(s.work_start.slice(3)),end=Number(s.work_end.slice(0,2))*60+Number(s.work_end.slice(3)),step=Number(s.slot_step_min),slots=[];
   for(let m=start;m+duration<=end;m+=step){const time=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');const free=!appointments.some(a=>{const occupied=minutes(a.time);return m<occupied+Number(a.duration_min)&&occupied<m+duration;});slots.push({time,free});}
   return json(200,{slots});
  }
  if(path==='/api/appointments'&&method==='POST'){
   if(!validDate(body.date)||!validTime(body.time)||String(body.clientName||'').trim().length<2||String(body.clientName||'').trim().length>120||phoneNorm(body.clientPhone).replace(/\D/g,'').length<10||String(body.clientPhone||'').length>32||String(body.note||'').length>1000)return error(400,'input','Invalid booking details');if(!await withinBookingWindow(body.date))return error(400,'date','Date is outside the booking window');const s=await getService(body.serviceId);if(!s)return error(400,'service','Unknown service');
   const a=await insertAppointmentSerializable({date:body.date,time:body.time,durationMin:Number(s.duration_min),serviceId:s.id,serviceName:s.name,clientName:String(body.clientName||'').trim(),clientPhone:String(body.clientPhone||''),note:String(body.note||''),blocked:false});if(a?.unavailable)return error(400,'schedule','Outside working hours');if(!a)return error(409,'occupied','This time is already booked');return json(201,{appointment:a});
  }
  if(path==='/api/appointments/lookup'&&method==='POST'){const phone=phoneNorm(body.phone);if(phone.replace(/\D/g,'').length<10||phone.length>32)return error(400,'input','A valid phone number is required');const rows=await q(`SELECT * FROM appointments WHERE phone_normalized=${quote(phone)} AND status="confirmed" ORDER BY date,time;`);return json(200,{appointments:rows.map(mapA)});}
  if(path==='/api/appointments/cancel'&&method==='POST'){const phone=phoneNorm(body.phone);if(phone.replace(/\D/g,'').length<10||phone.length>32||typeof body.id!=='string'||body.id.length>80)return error(400,'input','A valid phone number and appointment id are required');await q(`UPDATE appointments SET status="cancelled" WHERE id=${quote(body.id)} AND phone_normalized=${quote(phone)} AND status="confirmed";`);return json(200,{ok:true});}
  if(path.startsWith('/api/master/')){
   const ip=sourceIp(event),now=Date.now();
   if(ip&&loginBlocked(ip,now))return error(429,'rate_limited','Too many failed PIN attempts. Try again in 15 minutes.');
   if(!await authorized(body.pin)){recordLoginFailure(ip,now);return error(401,'pin','Invalid PIN');}
   if(ip)failedMasterLogins.delete(ip);
   if(path.endsWith('/appointments/list')){const rows=await q(`SELECT * FROM appointments WHERE date >= ${quote(body.from)} AND date <= ${quote(body.to)} ORDER BY date,time;`);return json(200,{appointments:rows.map(mapA)});}
   if(path.endsWith('/appointments/create')){if(!validDate(body.date)||!validTime(body.time)||String(body.clientName||'—').length>120||String(body.clientPhone||'').length>32||String(body.note||'').length>1000)return error(400,'input','Invalid appointment details');const s=await getService(body.serviceId);if(!s)return error(400,'service','Unknown service');const dur=Number(s.duration_min);const a=await insertAppointmentSerializable({date:body.date,time:body.time,durationMin:dur,serviceId:s.id,serviceName:s.name,clientName:body.clientName||'—',clientPhone:body.clientPhone||'',note:body.note||'',blocked:!!body.blocked});if(a?.unavailable)return error(400,'schedule','Outside working hours');if(!a)return error(409,'occupied','This time is already booked');return json(201,{appointment:a});}
   if(path.endsWith('/appointments/delete')){await q(`DELETE FROM appointments WHERE id=${quote(body.id)};`);return json(200,{ok:true});}
   if(path.endsWith('/appointments/update')){const result=await updateAppointmentSerializable(body.id,body.patch||{});if(result.missing)return error(404,'missing','Appointment not found');if(result.invalid)return error(400,'input','Invalid appointment details');if(result.unavailable)return error(400,'schedule','Outside working hours');if(result.occupied)return error(409,'occupied','This time is already booked');return json(200,{appointment:result.appointment});}
   if(path.endsWith('/services/save')){const services=body.services;if(!Array.isArray(services)||services.length<1||services.length>100||!services.every(validService)||new Set(services.map(s=>s.id)).size!==services.length)return error(400,'services','Invalid service list');for(const s of services)await q(`UPSERT INTO services (id,name,duration_min,price,active) VALUES (${quote(s.id)},${quote(s.name.trim())},${num(s.durationMin)},${num(s.price)},true);`);const keep=new Set(services.map(s=>s.id));const current=await q('SELECT id FROM services WHERE active=true;');for(const s of current)if(!keep.has(s.id))await q(`UPDATE services SET active=false WHERE id=${quote(s.id)};`);const rows=await q('SELECT id,name,duration_min,price FROM services WHERE active=true ORDER BY name;');return json(200,{services:rows.map(x=>({id:x.id,name:x.name,durationMin:Number(x.duration_min),price:Number(x.price)}))});}
   if(path.endsWith('/settings/save')){const s=body.settings||{};if(!validSettings(s))return error(400,'settings','Invalid working settings');if(s.pin&&!/^\d{6,8}$/.test(s.pin))return error(400,'pin','PIN must be 6-8 digits');await q(`UPDATE settings SET master_name=${quote(s.masterName.trim())},master_title=${quote(s.masterTitle.trim())},work_start=${quote(s.workStart)},work_end=${quote(s.workEnd)},slot_step_min=${num(s.slotStepMin)},work_days=${quote(JSON.stringify(s.workDays))},booking_days_ahead=${num(s.bookingDaysAhead)} WHERE id="main";`);if(s.pin){const salt=crypto.randomBytes(16).toString('hex'),hash=await pinHash(s.pin,salt);await q(`UPDATE settings SET pin_hash=${quote(salt+':'+hash)} WHERE id="main";`);}return json(200,{ok:true});}
  }
  return error(404,'not_found','Not found');
 }catch(e){const detail=String(e?.message||'');console.error('booking-api failure',detail);if(/ABORTED|LOCKS_INVALIDATED|transaction.*conflict|concurrent/i.test(detail))return error(409,'occupied','This time was booked by another request');return error(500,'internal','Internal server error');}
};






