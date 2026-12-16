const {app,BrowserWindow}=require('electron');
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-pre-input-'));
process.env.TERMINAL_WORKBENCH_CONFIG_DIR=path.join(root,'config');
app.setPath('userData',path.join(root,'user'));
require('../main');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  await app.whenReady();
  const win=BrowserWindow.getAllWindows()[0],wc=win.webContents,js=code=>wc.executeJavaScript(code,true);
  if(wc.isLoading())await new Promise(resolve=>wc.once('did-finish-load',resolve));
  win.focus();wc.focus();
  async function click(selector){
    const point=await js(`(()=>{const el=document.querySelector('${selector}');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({...point,type,button:'left',clickCount:1});
    await wait(100);
  }
  async function type(text){
    for(const keyCode of text){for(const type of ['keyDown','char','keyUp'])wc.sendInputEvent({type,keyCode})}
    await wait(80);
  }
  await js('editor()');await wait(100);
  await click('#pre-input-config-open');await click('#pre-input-name');await type('demo');
  assert.equal(await js("$('pre-input-name').value"),'demo');
  await click('#pre-input-edit');await click('#quick-text');await type('abc');
  assert.deepEqual(await js("[$('quick-text').value,$('pre-input-name').value,document.activeElement.id]"),['abc','demo','quick-text']);
  await click('#quick-text-add');await click('#quick-wait-text');await type('ready');await click('#quick-wait-add');
  await click('#quick-steps input');await type('x');
  const value=await js("$('quick-steps').querySelector('input').value");assert.equal(value,'abcx');
  await click('#quick-save');await click('#pre-input-save');await click('#pre-input-config-open');await click('#pre-input-edit');
  assert.deepEqual(await js("[$('quick-name').value,...Array.from(document.querySelectorAll('#quick-steps input'),x=>x.value)]"),['demo','abcx','ready']);
  console.log('PASS nested pre-input name, text, wait, step editing and reopening');app.exit(0);
})().catch(e=>{console.error(e);app.exit(1)});
