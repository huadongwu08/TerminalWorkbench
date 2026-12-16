const fs=require('fs'),path=require('path'),crypto=require('crypto');
const SERVER='TW', LEGACY=['terminal-workbench','terminal_workbench'];
function clientPaths({home=process.env.USERPROFILE||require('os').homedir(),appData=process.env.APPDATA||path.join(home,'AppData','Roaming'),claudeConfigDir=process.env.CLAUDE_CONFIG_DIR||home}={}){
  return [
    {id:'codex',name:'Codex',format:'toml',file:path.join(home,'.codex','config.toml')},
    {id:'claude-code',name:'Claude Code',format:'claude-code',file:path.join(claudeConfigDir,'.claude.json')},
    {id:'claude',name:'Claude Desktop',format:'mcpServers',file:path.join(appData,'Claude','claude_desktop_config.json')},
    {id:'zcode',name:'ZCode',format:'zcode',file:path.join(home,'.zcode','cli','config.json')}
  ];
}
function serverDefinition(command,script){return {command,args:[script],env:{ELECTRON_RUN_AS_NODE:'1',__COMPAT_LAYER:'RUNASINVOKER'}}}
function tomlString(value){return JSON.stringify(String(value))}
function tomlBlock(server){return `[mcp_servers.${SERVER}]\ncommand = ${tomlString(server.command)}\nargs = [${server.args.map(tomlString).join(', ')}]\n\n[mcp_servers.${SERVER}.env]\n${Object.entries(server.env||{}).map(([key,value])=>`${key} = ${tomlString(value)}`).join('\n')}`}
function readClientConfig(client){return fs.existsSync(client.file)?fs.readFileSync(client.file,'utf8'):''}
function parseEntries(client,raw){
  const entries=new Map();
  if(client.format==='toml'){
    const sections=raw.split(/(?=^[ \t]*\[)/m);
    for(const section of sections){
      const header=section.match(/^\s*\[mcp_servers\.([\w-]+)(?:\.[^\]]+)?\]\s*(?:#.*)?$/m);
      if(!header)continue;
      const name=header[1];
      if(!entries.has(name))entries.set(name,{});
      for(const key of ['command','args']){
        if(!section.trimStart().startsWith('[mcp_servers.'+name+']'))continue;
        const value=section.match(new RegExp('^\\s*'+key+'\\s*=\\s*(.+)$','m'));
        if(value)try{entries.get(name)[key]=JSON.parse(value[1])}catch{}
      }
    }
    return {entries};
  }
  const data=JSON.parse(raw||'{}');
  function object(value){if(!value||typeof value!=='object'||Array.isArray(value))throw Error('配置格式无效：'+client.file);return value}
  const z=client.format==='zcode',parent=z?object(object(data).mcp??={}):object(data),key=z?'servers':'mcpServers';
  const servers=object(parent[key]??={});
  return {entries:new Map(Object.entries(servers)),data,servers,parent,key};
}
function isWorkbench(entry){return typeof entry?.command==='string'&&Array.isArray(entry.args)&&/[\\/]ai-mcp\.js$/i.test(entry.args[0])&&/(^|[\\/])(TerminalWorkbench|electron|node)(\.exe)?$/i.test(entry.command)}
function inspect(client,raw){
  const parsed=parseEntries(client,raw),{entries}=parsed;
  const names=[SERVER,...LEGACY].filter(name=>isWorkbench(entries.get(name)));
  const conflict=entries.has(SERVER)&&!names.includes(SERVER);
  return {...parsed,names,conflict,installed:names.length>0,legacy:names.some(n=>n!==SERVER)};
}
function removeTomlServer(text,names=[SERVER]){
  let skip=false;
  return text.split(/\r?\n/).filter(line=>{
    if(/^\s*\[/.test(line)){
      const match=line.match(/^\s*\[mcp_servers\.([\w-]+)(?:\.[^\]]+)?\]\s*(?:#.*)?$/);
      skip=!!match&&names.includes(match[1]);
    }
    return !skip;
  }).join('\n').trimEnd();
}
function writeJsonConfig(client,server,remove,info=inspect(client,readClientConfig(client))){
  const {names,servers,data,parent,key}=info;
  if(!remove&&info.conflict)throw Error('TW 名称已被其他服务使用，请先检查配置。');
  const previous=servers[names[0]];
  for(const name of names)delete servers[name];
  if(!remove)servers[SERVER]={...previous,...server,env:{...previous?.env,...server.env}};
  if(!Object.keys(servers).length)delete parent[key];
  if(client.format==='zcode'&&!Object.keys(parent).length)delete data.mcp;
  return JSON.stringify(data,null,2)+'\n';
}
function backupName(file){const date=new Date(),pad=n=>String(n).padStart(2,'0'),stamp=`${date.getFullYear()}${pad(date.getMonth()+1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${crypto.randomBytes(3).toString('hex')}`;return `${file}.terminal-workbench-${stamp}.bak`}
function writeSafely(file,content){fs.mkdirSync(path.dirname(file),{recursive:true});if(fs.existsSync(file))fs.copyFileSync(file,backupName(file),fs.constants.COPYFILE_EXCL);const temp=`${file}.${process.pid}.${Date.now()}.tmp`;try{fs.writeFileSync(temp,content,{encoding:'utf8',flag:'wx'});fs.renameSync(temp,file)}catch(e){try{fs.rmSync(temp,{force:true})}catch{}throw e}}
function status(options={},server){return clientPaths(options).map(client=>{
  const {installed,legacy,conflict}=inspect(client,readClientConfig(client));
  return {...client,installed,legacy,conflict,server:server||null};
})}
function updateClient(id,options,server,remove){
  const client=clientPaths(options).find(item=>item.id===id);
  if(!client)throw Error('Unsupported AI client');
  const old=readClientConfig(client),info=inspect(client,old);
  if(!remove && client.format==='toml' && /^\s*\[mcp_servers\.["']TW["']/m.test(old))throw Error('已有 TW 配置，请先检查。');
  if(remove&&!info.installed)return {...client,installed:false};
  if(!remove&&info.conflict)throw Error('TW 名称已被其他服务使用，请先检查配置。');
  let next;
  if(client.format==='toml'){
    const base=removeTomlServer(old,info.names);
    next=remove?(base?base+'\n':''):(base?base+'\n\n':'')+tomlBlock(server)+'\n';
  }else next=writeJsonConfig(client,server,remove,info);
  if(old!==next)writeSafely(client.file,next);
  return {...client,installed:!remove};
}
function install(id,options={},server=serverDefinition(process.execPath,path.join(__dirname,'ai-mcp.js'))){return updateClient(id,options,server,false)}
function uninstall(id,options={}){return updateClient(id,options,null,true)}
function exportJson(server){return JSON.stringify({mcpServers:{[SERVER]:server||serverDefinition(process.execPath,path.join(__dirname,'ai-mcp.js'))}},null,2)}
module.exports={SERVER,clientPaths,serverDefinition,status,install,uninstall,exportJson,removeTomlServer,writeJsonConfig};
