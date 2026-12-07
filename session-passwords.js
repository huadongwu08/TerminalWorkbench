const fs=require('fs'),path=require('path'),crypto=require('crypto');
function migrateSessionPasswords(file,decrypt){
  let text;try{text=fs.readFileSync(file,'utf8')}catch(e){if(e.code==='ENOENT')return {migrated:0,failed:[]};throw e}
  const sessions=JSON.parse(text);if(!Array.isArray(sessions))throw Error('会话配置格式不正确');let changed=false,migrated=0;const failed=[];
  for(const s of sessions){if(!s||typeof s!=='object')continue;if(s.secret){try{const password=decrypt(Buffer.from(s.secret,'base64'));if(typeof password!=='string')throw Error('invalid password');s.password=password;delete s.secret;delete s.passwordEncrypted;migrated++;changed=true}catch{failed.push({id:String(s.id||''),name:String(s.name||'未命名会话')})}}else if('passwordEncrypted' in s){delete s.passwordEncrypted;changed=true}}
  if(changed){const temp=path.join(path.dirname(file),'.sessions-migration-'+crypto.randomBytes(8).toString('hex')+'.tmp');try{fs.writeFileSync(temp,JSON.stringify(sessions,null,2),{encoding:'utf8',flag:'wx',mode:0o600});fs.renameSync(temp,file)}finally{try{fs.unlinkSync(temp)}catch(e){if(e.code!=='ENOENT')throw e}}}
  return {migrated,failed};
}
module.exports={migrateSessionPasswords};
