const fs=require('fs'),path=require('path'),crypto=require('crypto');
const SERVER='terminal-workbench';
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
function removeTomlServer(text){const lines=String(text||'').split(/\r?\n/),kept=[];let skipping=false;for(const line of lines){const header=line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);if(header)skipping=header[1]===`mcp_servers.${SERVER}`||header[1].startsWith(`mcp_servers.${SERVER}.`);if(!skipping)kept.push(line)}return kept.join('\n').replace(/\n{3,}$/,'\n\n').trimEnd()}
function loadJson(file){if(!fs.existsSync(file))return {};const parsed=JSON.parse(fs.readFileSync(file,'utf8'));if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('配置文件顶层必须是 JSON 对象：'+file);return parsed}
function writeJsonConfig(client,server,remove){const data=loadJson(client.file);if(client.format==='mcpServers'||client.format==='claude-code'){if(!data.mcpServers||typeof data.mcpServers!=='object'||Array.isArray(data.mcpServers))data.mcpServers={};if(remove)delete data.mcpServers[SERVER];else data.mcpServers[SERVER]=server;if(!Object.keys(data.mcpServers).length)delete data.mcpServers}
  else{if(!data.mcp||typeof data.mcp!=='object'||Array.isArray(data.mcp))data.mcp={};if(!data.mcp.servers||typeof data.mcp.servers!=='object'||Array.isArray(data.mcp.servers))data.mcp.servers={};if(remove)delete data.mcp.servers[SERVER];else data.mcp.servers[SERVER]=server;if(!Object.keys(data.mcp.servers).length)delete data.mcp.servers;if(!Object.keys(data.mcp).length)delete data.mcp}
  return JSON.stringify(data,null,2)+'\n';
}
function readClientConfig(client){if(!fs.existsSync(client.file))return '';return fs.readFileSync(client.file,'utf8')}
function installed(client){if(!fs.existsSync(client.file))return false;const raw=readClientConfig(client);if(client.format==='toml')return raw.split(/\r?\n/).some(line=>line.trim()===`[mcp_servers.${SERVER}]`);const data=JSON.parse(raw);return client.format==='mcpServers'||client.format==='claude-code'?!!data?.mcpServers?.[SERVER]:!!data?.mcp?.servers?.[SERVER]}
function backupName(file){const date=new Date(),pad=n=>String(n).padStart(2,'0'),stamp=`${date.getFullYear()}${pad(date.getMonth()+1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${crypto.randomBytes(3).toString('hex')}`;return `${file}.terminal-workbench-${stamp}.bak`}
function writeSafely(file,content){fs.mkdirSync(path.dirname(file),{recursive:true});if(fs.existsSync(file))fs.copyFileSync(file,backupName(file),fs.constants.COPYFILE_EXCL);const temp=`${file}.${process.pid}.${Date.now()}.tmp`;try{fs.writeFileSync(temp,content,{encoding:'utf8',flag:'wx'});fs.renameSync(temp,file)}catch(e){try{fs.rmSync(temp,{force:true})}catch{}throw e}}
function status(options={},server){return clientPaths(options).map(client=>({...client,installed:installed(client),server:server||null}))}
function install(id,options={},server){const client=clientPaths(options).find(item=>item.id===id);if(!client)throw Error('Unsupported AI client');server=server||serverDefinition(process.execPath,path.join(__dirname,'ai-mcp.js'));if(client.format==='toml'){const old=readClientConfig(client),base=removeTomlServer(old),next=(base?base+'\n\n':'')+tomlBlock(server)+'\n';if(old!==next)writeSafely(client.file,next)}else{const next=writeJsonConfig(client,server,false);if(readClientConfig(client)!==next)writeSafely(client.file,next)}return {...client,installed:true}}
function uninstall(id,options={}){const client=clientPaths(options).find(item=>item.id===id);if(!client)throw Error('Unsupported AI client');if(!installed(client))return {...client,installed:false};if(client.format==='toml'){const next=removeTomlServer(readClientConfig(client));writeSafely(client.file,next?next+'\n':'')}else writeSafely(client.file,writeJsonConfig(client,null,true));return {...client,installed:false}}
function exportJson(server){return JSON.stringify({mcpServers:{[SERVER]:server||serverDefinition(process.execPath,path.join(__dirname,'ai-mcp.js'))}},null,2)}
module.exports={SERVER,clientPaths,serverDefinition,status,install,uninstall,exportJson,removeTomlServer,writeJsonConfig};
