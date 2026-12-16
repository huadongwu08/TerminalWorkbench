const {app,BrowserWindow}=require('electron'),assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-delete-ui-')),config=path.join(root,'config');
process.env.CODEX_HOME=root;process.env.TERMINAL_WORKBENCH_CONFIG_DIR=config;app.setPath('userData',path.join(root,'user'));
const {openCodex}=require('../local-agent-sessions');require('../main');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let writer,other;
 try{
  await app.whenReady();const win=BrowserWindow.getAllWindows()[0];if(win.webContents.isLoading())await new Promise(r=>win.webContents.once('did-finish-load',r));
  const js=s=>win.webContents.executeJavaScript(s,true);
  const opts={cwd:root,onSessionId:()=>{}};
  writer=await openCodex({...opts,name:'temporary target'});other=await openCodex({...opts,name:'unrelated'});
  const target=writer.threadId,keep=other.threadId;
  for(const [id,agentSessionId] of [['target',target],['keep',keep],['missing',crypto.randomUUID()]])await js(`api.call('save',${JSON.stringify({type:'codex',id,name:id,agentSessionId})})`);
  await js('refresh()');assert(await js("sessions.some(x=>x.id==='target'&&x.agentSessionId==='"+target+"')"));
  const transcript=(await other.request('thread/read',{threadId:target})).thread.path;
  assert(fs.existsSync(transcript)&&fs.realpathSync.native(transcript).startsWith(fs.realpathSync.native(root)+path.sep));
  const release=delay(900).then(()=>writer.close());
  assert.equal(await js("api.call('delete','target')"),true);await release;
  assert(!fs.existsSync(transcript),'native transcript deleted');
  assert.equal((await other.request('thread/read',{threadId:keep})).thread.id,keep);
  console.log('PASS active writer released, target deleted, unrelated thread intact');
  async function until(expr){for(let i=0;i<150;i++){if(await js(expr))return;await delay(60)}throw Error(expr)}
  for(const action of ['cancel','ok']){
    await js(`(async()=>{await refresh();Array.from(document.querySelectorAll('#sessions .item')).find(x=>x.textContent==='missing').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));document.querySelector('#context-menu [data-action=delete]').click()})()`);
    await until("$('app-message-dialog').open");await js("$('app-message-ok').click();void 0");
    await until("$('app-message-dialog').open && $('app-message-ok').textContent==='仅从 TW 移除'");
    assert(await js("api.call('list').then(xs=>xs.some(x=>x.id==='missing'))"));
    await js(`$('app-message-${action}').click();void 0`);
    await delay(150);
    if(action==='cancel')assert(await js("api.call('list').then(xs=>xs.some(x=>x.id==='missing'))"));
  }
  assert.deepEqual(await js("api.call('list').then(xs=>xs.map(x=>x.id))"),['keep']);
  console.log('PASS missing native thread preserved until explicit local removal');
 }finally{await writer?.close();await other?.close()}
})().then(()=>app.exit(0),e=>{console.error(e);app.exit(1)});
