const {app,BrowserWindow}=require('electron'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-settings-'));
process.env.TERMINAL_WORKBENCH_CONFIG_DIR=path.join(root,'config');app.setPath('userData',path.join(root,'user'));
require('../main');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await app.whenReady();const w=BrowserWindow.getAllWindows()[0],wc=w.webContents,js=code=>wc.executeJavaScript(code,true);
if(wc.isLoading())await new Promise(resolve=>wc.once('did-finish-load',resolve));
async function capture(id){await wait(220);if(process.env.TW_PREVIEW)fs.writeFileSync(path.join(process.env.TW_PREVIEW,id+'.png'),(await wc.capturePage()).toPNG())}
w.setContentSize(1120,720);await capture('main');
for(const height of [720,520]){
  w.setContentSize(1120,height);await wait(150);await js("document.querySelector('#settings-open').click();void 0");await capture('settings'+height);
  const p=await js(`(()=>{const d=document.querySelector('#settings-dialog'),b=d.querySelectorAll('.dialog-close-top'),r=b[0].getBoundingClientRect();return {count:b.length,x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),valid:[...d.querySelectorAll('.settings-section')].every(s=>parseFloat(getComputedStyle(s).paddingLeft)>=16&&s.scrollWidth<=s.clientWidth),overflow:d.scrollWidth>d.clientWidth}})()`);
  assert.equal(p.count,1);assert(p.valid&&!p.overflow);for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,button:'left',x:p.x,y:p.y,clickCount:1});await wait(140);assert(await js("!document.querySelector('#settings-dialog').open"));
}
w.setContentSize(1120,720);await js("document.querySelector('#plugins-open').click();void 0");await capture('plugins');console.log('PASS settings spacing and mouse close at 720 and 520');app.exit(0)
})().catch(e=>{console.error(e);app.exit(1)});
