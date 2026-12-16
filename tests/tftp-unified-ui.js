const {app,BrowserWindow}=require('electron'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-unified-'));
process.env.TERMINAL_WORKBENCH_CONFIG_DIR=path.join(root,'config');app.setPath('userData',path.join(root,'user'));
const {TftpServer}=require('../tftp-server'),start=TftpServer.prototype.start;
TftpServer.prototype.start=function(directory){return start.call(this,directory,0)};
require('../main');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await app.whenReady();const w=BrowserWindow.getAllWindows()[0],wc=w.webContents,js=code=>wc.executeJavaScript(code,true);
if(wc.isLoading())await new Promise(resolve=>wc.once('did-finish-load',resolve));
async function capture(id){await wait(200);if(process.env.TW_PREVIEW)fs.writeFileSync(path.join(process.env.TW_PREVIEW,id+'.png'),(await wc.capturePage()).toPNG())}
for(const width of [800,1140,1300]){
 w.setContentSize(width,850);await wait(150);
 assert(await js(`(()=>{const t=document.querySelector('#tftp-transfer-open'),a=document.querySelector('#ai-connect'),m=document.querySelector('.header-meta');return t.nextElementSibling===a&&t.getBoundingClientRect().right<=a.getBoundingClientRect().left&&m.getBoundingClientRect().right<=t.getBoundingClientRect().left&&!document.querySelector('#firmware-plugin-card')})()`),'header '+width);
}
await capture('tftp-header');await js("$('tftp-transfer-open').onclick()");await capture('tftp-directory');
assert(await js("!$('firmware-page').hidden && $('tftp-transfer-send').disabled"));
await js("$('firmware-start').onclick()");assert(await js("$('firmware-start').hidden && !$('firmware-stop').hidden && $('firmware-choose').disabled"));
await js("$('tftp-transfer-close').click();tabs.set('demo',{id:'demo',sessionId:'demo',name:'Device',type:'ssh',status:'connected'});active='demo';$('tftp-transfer-open').onclick()");await capture('tftp-task');
assert(await js("!$('tftp-transfer-form').hidden && !$('tftp-transfer-send').disabled && !$('firmware-stop').hidden"));
await js("$('firmware-stop').onclick()");assert(await js("$('firmware-stop').hidden && !$('firmware-choose').disabled && $('tftp-transfer-send').disabled && $('tftp-transfer-prepare').disabled"));
w.setContentSize(800,600);await capture('tftp-compact');assert(await js("document.querySelector('.transfer-scroll').scrollWidth<=document.querySelector('.transfer-scroll').clientWidth"));
console.log('PASS header placement, offline server, start/stop, layout');app.exit(0)
})().catch(e=>{console.error(e);app.exit(1)});
