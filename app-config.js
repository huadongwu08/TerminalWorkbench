const fs=require('fs');
const path=require('path');

const FILES=['sessions.json','quick-inputs.json','pre-input.json','hosts.json','reverse-tunnel.json','tftp-server.json','tftp-transfer-config.json'];
const EXPORT_FILES=FILES.filter(name=>!['pre-input.json','hosts.json'].includes(name));
const MAX_ARCHIVE_BYTES=10*1024*1024;

function parseFile(name,contents){
  let value;
  try{value=JSON.parse(contents)}catch{throw new Error(`${name} 不是有效的 JSON 配置`)}
  if(name==='sessions.json'){
    if(!Array.isArray(value))throw new Error('会话配置格式无效');
    for(const session of value){
      if(!session||typeof session!=='object'||Array.isArray(session)||typeof session.id!=='string'||!session.id||typeof session.name!=='string'||!['ssh','telnet','serial','codex','claude'].includes(session.type))throw new Error('会话配置包含无效项目');
      if(session.agentSessionId&&!/^[0-9a-f-]{36}$/i.test(session.agentSessionId))throw new Error('AI 会话 ID 格式无效');
      if(session.agentProfileId&&!/^tw-[0-9a-f]{32}$/i.test(session.agentProfileId))throw new Error('Codex 配置 ID 格式无效');
    }
  }
  if(name==='quick-inputs.json'&&!Array.isArray(value))throw new Error('快捷输入配置格式无效');
  if(name==='pre-input.json'&&(!value||typeof value!=='object'||Array.isArray(value)||typeof value.enabled!=='boolean'||typeof value.name!=='string'||!Array.isArray(value.steps)))throw new Error('Pre-input configuration format is invalid');
  if(['hosts.json','reverse-tunnel.json','tftp-server.json','tftp-transfer-config.json'].includes(name)&&(!value||typeof value!=='object'||Array.isArray(value)))throw new Error(`${name} 配置格式无效`);
  if(name==='tftp-transfer-config.json')require('./tftp-transfer-config').normalize(value);
  return value;
}

function createArchive(configDirectory){
  const files={};
  for(const name of EXPORT_FILES){
    const target=path.join(configDirectory,name);
    if(!fs.existsSync(target))continue;
    const contents=fs.readFileSync(target,'utf8');
    const value=parseFile(name,contents);
    if(name==='reverse-tunnel.json')delete value.encryptedPassword;
    files[name]=name==='sessions.json'?value.filter(session=>!['codex','claude'].includes(session.type)):value;
  }
  const archive={format:'terminal-workbench-config',version:1,exportedAt:new Date().toISOString(),files};
  if(Buffer.byteLength(JSON.stringify(archive),'utf8')>MAX_ARCHIVE_BYTES)throw new Error('应用配置超过 10 MB，无法导出');
  return archive;
}

function validateArchive(archive){
  if(!archive||archive.format!=='terminal-workbench-config'||archive.version!==1||!archive.files||typeof archive.files!=='object'||Array.isArray(archive.files))throw new Error('不是受支持的 Terminal Workbench 配置文件');
  const entries=Object.entries(archive.files);
  if(!entries.length)throw new Error('配置文件中没有可导入的应用配置');
  const staged={};
  for(const [name,contents] of entries){
    if(!FILES.includes(name)||(!contents||typeof contents!=='object')&&typeof contents!=='string')throw new Error('配置文件包含不受支持的项目');
    const source=typeof contents==='string'?contents:JSON.stringify(contents);
    if(Buffer.byteLength(source,'utf8')>MAX_ARCHIVE_BYTES)throw new Error('应用配置文件过大');
    const parsed=parseFile(name,source);
    if(name==='hosts.json')continue;
    const value=name==='sessions.json'?parsed.filter(session=>!['codex','claude'].includes(session.type)):parsed;
    staged[name]=JSON.stringify(value,null,2);
  }
  if(!Object.keys(staged).length)throw new Error('配置文件中没有可导入的应用配置');
  return staged;
}

function restoreArchive(configDirectory,archive){
  const staged=validateArchive(archive);
  fs.mkdirSync(configDirectory,{recursive:true});
  const stagingDirectory=fs.mkdtempSync(path.join(configDirectory,'.tw-config-import-'));
  const originals=new Map();
  try{
    for(const [name,contents] of Object.entries(staged))fs.writeFileSync(path.join(stagingDirectory,name),contents,'utf8');
    const sessionsTarget=path.join(configDirectory,'sessions.json'),sessionsStaged=path.join(stagingDirectory,'sessions.json');
    if(fs.existsSync(sessionsTarget)&&fs.existsSync(sessionsStaged)){
      const localSessions=JSON.parse(fs.readFileSync(sessionsTarget,'utf8'));
      const incomingSessions=JSON.parse(fs.readFileSync(sessionsStaged,'utf8')).filter(session=>!['codex','claude'].includes(session.type));
      const localAiSessions=localSessions.filter(session=>['codex','claude'].includes(session.type));
      const incomingIds=new Set(incomingSessions.map(session=>session.id));
      const preserved=localAiSessions.filter(session=>!incomingIds.has(session.id));
      fs.writeFileSync(sessionsStaged,JSON.stringify([...incomingSessions,...preserved],null,2),'utf8');
    }
    for(const name of Object.keys(staged)){
      const target=path.join(configDirectory,name);
      if(fs.existsSync(target)){
        const old=JSON.parse(fs.readFileSync(target,'utf8'));
        if(name==='reverse-tunnel.json'&&old?.encryptedPassword){
          const incoming=JSON.parse(fs.readFileSync(path.join(stagingDirectory,name),'utf8'));
          incoming.encryptedPassword=old.encryptedPassword;
          fs.writeFileSync(path.join(stagingDirectory,name),JSON.stringify(incoming,null,2),'utf8');
        }
        const backup=path.join(stagingDirectory,`${name}.previous`);
        fs.copyFileSync(target,backup);
        originals.set(name,backup);
      }
    }
    try{
      for(const name of Object.keys(staged))fs.copyFileSync(path.join(stagingDirectory,name),path.join(configDirectory,name));
    }catch(error){
      for(const name of Object.keys(staged)){
        const target=path.join(configDirectory,name),backup=originals.get(name);
        if(backup)fs.copyFileSync(backup,target);else try{fs.unlinkSync(target)}catch{}
      }
      throw error;
    }
    return Object.keys(staged);
  }finally{fs.rmSync(stagingDirectory,{recursive:true,force:true})}
}

module.exports={FILES,createArchive,validateArchive,restoreArchive};
