// Run once from a trusted machine after applying migrations: node seed.js
// Required environment: ENDPOINT, DATABASE, INITIAL_MASTER_PIN.
// For a local run also set YDB_SERVICE_ACCOUNT_KEY_FILE_CREDENTIALS to a private key file path.
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const pbkdf2=promisify(crypto.pbkdf2);
const {Driver,getCredentialsFromEnv}=require('ydb-sdk');
const quote=s=>`'${String(s).replace(/'/g,"''")}'`;
async function main(){
 const pin=process.env.INITIAL_MASTER_PIN;
 if(!/^\d{6,8}$/.test(pin||''))throw new Error('Set INITIAL_MASTER_PIN to 6-8 digits');
 const salt=crypto.randomBytes(16).toString('hex');
 const hash=(await pbkdf2(pin,salt,180000,32,'sha256')).toString('hex');
 if(!process.env.ENDPOINT||!process.env.DATABASE)throw new Error('Set ENDPOINT and DATABASE');
 const d=new Driver({endpoint:process.env.ENDPOINT,database:process.env.DATABASE,authService:getCredentialsFromEnv()});
 try{if(!(await d.ready(10000)))throw new Error('YDB connection failed');await d.tableClient.withSession(s=>s.executeQuery(`UPSERT INTO settings (id,master_name,master_title,pin_hash,work_start,work_end,slot_step_min,work_days,booking_days_ahead) VALUES ("main",'Мастер','Мастер маникюра',${quote(salt+':'+hash)},"09:00","20:00",30,'[1,2,3,4,5,6]',30);`));
 for(const x of [['classic','Маникюр без покрытия',60,1500],['coat','Маникюр с покрытием',90,2500],['removal','Снятие + маникюр + покрытие',120,3000],['pedi','Педикюр',90,2000]])await d.tableClient.withSession(s=>s.executeQuery(`UPSERT INTO services (id,name,duration_min,price,active) VALUES (${quote(x[0])},${quote(x[1])},${x[2]},${x[3]},true);`));
 console.log('Seed complete. Keep the PIN private.');}finally{await d.destroy()}}
main().catch(e=>{console.error(e.message);process.exitCode=1});
