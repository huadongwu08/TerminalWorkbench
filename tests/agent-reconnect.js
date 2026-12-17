const {app,BrowserWindow}=require('electron');
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict'),net=require('net'),crypto=require('crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-agent-reconnect-'));
app.setPath('userData',path.join(root,'user'));process.env.CODEX_HOME=root;process.env.TERMINAL_WORKBENCH_CONFIG_DIR=path.join(root,'config');
const launches=[],threads=[];
require('../local-agent-sessions').openCodex=async({onSessionId})=>{const id=crypto.randomUUID();threads.push(id);await onSessionId(id);return {close:async()=>{}}};
require('node-pty').spawn=(exe,args)=>{launches.push(args.at(-1));return {onData(fn){setTimeout(()=>fn('READY'),25)},onExit(){},resize(){},write(){}}};
const server=net.createServer(socket=>socket.write('HELLO'));
require('../main');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));await app.whenReady();const wc=BrowserWindow.getAllWindows()[0].webContents;
 if(wc.isLoading())await new Promise(r=>wc.once('did-finish-load',r));const js=code=>wc.executeJavaScript(code,true);
 await js(`api.call('save',{id:'device',name:'device',type:'telnet',host:'127.0.0.1',port:'${server.address().port}'}).then(()=>refresh()).then(()=>openSession('device'))`);
 const id=await js('active');await delay(200);
 for(const provider of ['codex','claude']){
  const open=()=>js(`api.call('agent-open','${id}','${provider}')`);
  const agent=await open();await delay(100);
  assert.equal((await open()).id,agent.id);
  const before=launches.length;
  await js(`api.call('disconnect','${agent.id}',true)`);assert.equal((await open()).id,agent.id);
  assert.equal(launches.length,before+1);
  assert(launches.at(-1).includes(provider==='codex'?'resume '+threads[0]:'--resume '+agent.id));
  assert.equal(threads.length,1);
  await js(`api.call('disconnect','${agent.id}')`);
  console.log('PASS',provider,'agent resumes original conversation');
 }
 await js(`api.call('save',{id:'saved',name:'saved',type:'codex'}).then(()=>refresh()).then(()=>openSession('saved'))`);await delay(100);
 const savedId=await js('active');await js('disconnectTab(active)');await js("openSession('saved')");await delay(100);
 assert.equal(await js('active'),savedId);assert.equal(threads.length,2);assert(launches.at(-1).includes('resume '+threads[1]));
 console.log('PASS saved Codex reuses its tab and native conversation');app.exit(0);
})().catch(e=>{console.error(e);app.exit(1)});
