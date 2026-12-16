const assert=require('assert/strict');
const fs=require('fs');
const net=require('net');
const os=require('os');
const path=require('path');
const {app,BrowserWindow}=require('electron');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-restore-open-'));
const config=path.join(root,'config');
const sessionId='restore-session';
const session={id:sessionId,name:'Restore test',type:'telnet',host:'127.0.0.1',port:0,heartbeatEnabled:false};
let server,accepted=0;
process.env.TERMINAL_WORKBENCH_CONFIG_DIR=config;
app.setPath('userData',path.join(root,'userdata'));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(predicate,timeout=8000){const end=Date.now()+timeout;while(Date.now()<end){const value=await predicate();if(value)return value;await delay(30)}throw Error('timed out waiting for restored session')}

(async()=>{try{
  fs.mkdirSync(config,{recursive:true});
  server=net.createServer(socket=>{accepted++;socket.write('device# ')});
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',error=>error?reject(error):resolve()));
  session.port=server.address().port;
  fs.writeFileSync(path.join(config,'sessions.json'),JSON.stringify([session],null,2));
  fs.writeFileSync(path.join(config,'open-connections.json'),JSON.stringify([sessionId,sessionId]));
  require('../main');
  await app.whenReady();
  const win=await waitFor(()=>BrowserWindow.getAllWindows()[0]);
  if(win.webContents.isLoading())await new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
  await waitFor(async()=>await win.webContents.executeJavaScript("tabs.size===2&&Array.from(tabs.values()).every(tab=>tab.status==='connected')"));
  assert.equal(accepted,2);
  const tab=await win.webContents.executeJavaScript("({name:tabs.get(active).name,type:tabs.get(active).type})");
  assert.deepEqual(tab,{name:'Restore test',type:'telnet'});
  console.log('PASS app startup restores every open tab, including multiple tabs for one saved session');
  app.exit(0);
}catch(error){console.error(error);app.exit(1)}finally{server?.close();setTimeout(()=>{try{fs.rmSync(root,{recursive:true,force:true})}catch{}},500)}})();
