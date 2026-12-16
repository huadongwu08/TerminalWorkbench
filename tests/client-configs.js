const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const config=require('../ai-client-config');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-ai-clients-'));
const opts={home:path.join(root,'home'),appData:path.join(root,'roaming'),claudeConfigDir:path.join(root,'home')};
const server=config.serverDefinition('C:\\Program Files\\TerminalWorkbench\\TerminalWorkbench.exe','C:\\Program Files\\TerminalWorkbench\\resources\\app\\ai-mcp.js');
try{
  let clients=config.clientPaths(opts);
  let codex=clients.find(x=>x.id==='codex'),claude=clients.find(x=>x.id==='claude'),claudeCode=clients.find(x=>x.id==='claude-code'),zcode=clients.find(x=>x.id==='zcode');
  fs.mkdirSync(path.dirname(codex.file),{recursive:true});fs.writeFileSync(codex.file,'model = "keep"\n\n[mcp_servers.other]\ncommand = "other"\n');
  fs.mkdirSync(path.dirname(claude.file),{recursive:true});fs.writeFileSync(claude.file,JSON.stringify({theme:'dark',mcpServers:{other:{command:'other',args:[]}}},null,2));
  fs.mkdirSync(path.dirname(claudeCode.file),{recursive:true});fs.writeFileSync(claudeCode.file,JSON.stringify({numStartups:3,projects:{'C:\\work':{hasTrustDialogAccepted:true}},mcpServers:{other:{command:'other',args:[]}}},null,2));
  fs.mkdirSync(path.dirname(zcode.file),{recursive:true});fs.writeFileSync(zcode.file,JSON.stringify({theme:'dark',mcp:{servers:{other:{command:'other',args:[]}}}},null,2));
  for(const id of ['codex','claude-code','claude','zcode'])config.install(id,opts,server);
  assert(config.status(opts).every(x=>x.installed),'all supported clients report installed');
  const codexText=fs.readFileSync(codex.file,'utf8');assert(codexText.includes('model = "keep"')&&codexText.includes('[mcp_servers.other]')&&codexText.includes('[mcp_servers.TW]'),'Codex settings preserved and MCP added');
  assert(fs.readdirSync(path.dirname(codex.file)).some(n=>n.endsWith('.bak')),'existing user config backed up');
  assert(JSON.parse(fs.readFileSync(claude.file,'utf8')).mcpServers.other,'Claude unrelated MCP preserved');
  const claudeCodeData=JSON.parse(fs.readFileSync(claudeCode.file,'utf8'));assert(claudeCodeData.mcpServers.other&&claudeCodeData.projects['C:\\work'].hasTrustDialogAccepted,'Claude Code account and project state preserved');
  assert(JSON.parse(fs.readFileSync(zcode.file,'utf8')).mcp.servers.other,'ZCode unrelated MCP preserved');
  for(const id of ['codex','claude-code','claude','zcode'])config.install(id,opts,server);
  assert((fs.readFileSync(codex.file,'utf8').match(/\[mcp_servers\.TW\]/g)||[]).length===1,'install is idempotent');
  for(const client of clients){
    const before=fs.readFileSync(client.file,'utf8');
    const legacy=before.replaceAll('mcp_servers.TW','mcp_servers.terminal-workbench').replaceAll('"TW":','"terminal-workbench":');
    fs.writeFileSync(client.file,legacy);
    assert(config.status(opts).find(c=>c.id===client.id).legacy);
    config.install(client.id,opts,server);
    assert.strictEqual(fs.readFileSync(client.file,'utf8'),before,'legacy migration '+client.id);
    const conflict=before.replaceAll('ai-mcp.js','another-service.js');
    fs.writeFileSync(client.file,conflict);
    assert.throws(()=>config.install(client.id,opts,server),/TW/);
    config.uninstall(client.id,opts);
    assert.strictEqual(fs.readFileSync(client.file,'utf8'),conflict,'foreign TW unchanged');
    fs.writeFileSync(client.file,before);
  }
  for(const id of ['codex','claude-code','claude','zcode'])config.uninstall(id,opts);
  assert(config.status(opts).every(x=>!x.installed),'all supported clients report removed');
  assert(fs.readFileSync(codex.file,'utf8').includes('[mcp_servers.other]')&&fs.readFileSync(codex.file,'utf8').includes('model = "keep"'),'Codex unrelated settings preserved on removal');
  assert(JSON.parse(fs.readFileSync(claude.file,'utf8')).mcpServers.other,'Claude unrelated MCP preserved on removal');
  const claudeCodeAfter=JSON.parse(fs.readFileSync(claudeCode.file,'utf8'));assert(claudeCodeAfter.mcpServers.other&&claudeCodeAfter.projects['C:\\work'].hasTrustDialogAccepted,'Claude Code state preserved on removal');
  assert(JSON.parse(fs.readFileSync(zcode.file,'utf8')).mcp.servers.other,'ZCode unrelated MCP preserved on removal');
  fs.rmSync(root,{recursive:true,force:true});console.log('AI CLIENT CONFIG TESTS PASSED');
}catch(e){fs.rmSync(root,{recursive:true,force:true});throw e}
