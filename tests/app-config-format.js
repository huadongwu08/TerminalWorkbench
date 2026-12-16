const assert=require('assert/strict');
const fs=require('fs');
const os=require('os');
const path=require('path');
const appConfig=require('../app-config');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-app-config-format-'));
try{
  const source=path.join(root,'source'),target=path.join(root,'target');
  const codexId='00000000-0000-4000-8000-000000000001',claudeId='00000000-0000-4000-8000-000000000002';
  fs.mkdirSync(source,{recursive:true});
  fs.writeFileSync(path.join(source,'sessions.json'),JSON.stringify([
    {id:'pretty-session',name:'\u8bbe\u5907\u4f1a\u8bdd',type:'ssh',host:'192.0.2.5',port:22,username:'admin',preInput:{enabled:false,name:'',steps:[]}},
    {id:codexId,name:'Codex local',type:'codex',agentSessionId:codexId,agentProfileId:'tw-0123456789abcdef0123456789abcdef'},
    {id:claudeId,name:'Claude local',type:'claude',agentSessionId:claudeId}
  ],null,2));
  fs.writeFileSync(path.join(source,'quick-inputs.json'),JSON.stringify([{id:'quick-1',name:'Root',steps:[{type:'text',value:'su'}]}],null,2));
  fs.writeFileSync(path.join(source,'tftp-transfer-config.json'),JSON.stringify({version:1,presets:[{name:'transfer',form:{direction:'send',kind:'file',server:'192.0.2.1',source:'a.bin',sources:'',folder:'/tmp',name:'',command:''}}],drafts:{}}));
  const archive=appConfig.createArchive(source);
  assert.equal(typeof archive.files['sessions.json'],'object');
  assert.deepEqual(archive.files['sessions.json'].map(session=>session.id),['pretty-session']);
  assert.equal(archive.files['tftp-transfer-config.json'].presets[0].name,'transfer');
  const serialized=JSON.stringify(archive,null,2);
  assert.match(serialized,/"sessions\.json": \[\r?\n\s+\{/);
  assert.doesNotMatch(serialized,/"sessions\.json": "\[/);
  const normalized=appConfig.validateArchive(archive);
  assert.ok(normalized['sessions.json'].includes('"name": "\u8bbe\u5907\u4f1a\u8bdd"'));
  const oldExport={...archive,files:{'sessions.json':JSON.stringify([
    ...archive.files['sessions.json'],
    {id:codexId,name:'Old Codex',type:'codex',agentSessionId:codexId},
    {id:claudeId,name:'Old Claude',type:'claude',agentSessionId:claudeId}
  ])}};
  const oldNormalized=appConfig.validateArchive(oldExport);
  assert.deepEqual(JSON.parse(oldNormalized['sessions.json']).map(session=>session.id),['pretty-session']);
  fs.mkdirSync(target,{recursive:true});
  fs.writeFileSync(path.join(target,'sessions.json'),JSON.stringify([
    {id:codexId,name:'Local Codex',type:'codex',agentSessionId:codexId},
    {id:claudeId,name:'Local Claude',type:'claude',agentSessionId:claudeId}
  ],null,2));
  appConfig.restoreArchive(target,archive);
  const restored=fs.readFileSync(path.join(target,'sessions.json'),'utf8');
  assert.match(restored,/\r?\n\s+"name":/);
  assert.deepEqual(JSON.parse(restored).map(session=>session.id),['pretty-session',codexId,claudeId]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(target,'tftp-transfer-config.json'),'utf8')).presets[0].form.source,'a.bin');
  console.log('PASS readable config export omits AI sessions, import preserves local AI sessions, and legacy archives remain accepted');
}finally{fs.rmSync(root,{recursive:true,force:true})}
