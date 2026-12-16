const assert=require('assert/strict');
const fs=require('fs');
const net=require('net');
const os=require('os');
const path=require('path');
const {app,BrowserWindow}=require('electron');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-session-login-'));
const config=path.join(root,'config');
const sessionId='login-test-session';
const sessionName='Login test device';
const aiNotes='Requires root access after login.';
let server,deviceSocket,bridgeConfig,openedConnectionId,received='';
process.env.TERMINAL_WORKBENCH_CONFIG_DIR=config;
app.setPath('userData',path.join(root,'userdata'));

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(predicate,timeout=8000){const end=Date.now()+timeout;while(Date.now()<end){const value=await predicate();if(value)return value;await delay(30)}throw Error('timed out waiting for test condition')}
function bridgeRequest(method,args={}){return new Promise((resolve,reject)=>{const socket=net.createConnection(bridgeConfig.pipe);let text='';const timer=setTimeout(()=>{socket.destroy();reject(Error('AI bridge request timed out'))},5000);socket.on('connect',()=>socket.write(JSON.stringify({id:1,token:bridgeConfig.token,method,args})+'\n'));socket.on('data',chunk=>{text+=chunk.toString();const end=text.indexOf('\n');if(end<0)return;clearTimeout(timer);socket.destroy();try{const result=JSON.parse(text.slice(0,end));result.error?reject(Error(result.error)):resolve(result.result)}catch(error){reject(error)}});socket.on('error',error=>{clearTimeout(timer);reject(error)})})}

(async()=>{
  try{
    server=net.createServer(socket=>{
      deviceSocket=socket;let input='';
      socket.on('data',chunk=>{const text=chunk.toString();received+=text;input+=text;for(;;){const end=input.indexOf('\r');if(end<0)return;const line=input.slice(0,end);input=input.slice(end+1).replace(/^\n/,'');if(line==='admin')socket.write('Password: ');else if(line==='test-password')socket.write('device# ')}});
      socket.write('login: ');
    });
    await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',error=>error?reject(error):resolve()));
    fs.mkdirSync(config,{recursive:true});
    fs.writeFileSync(path.join(config,'sessions.json'),JSON.stringify([
      {id:sessionId,name:sessionName,type:'telnet',host:'127.0.0.1',port:server.address().port},
      {id:'other-session',name:'Other device',type:'telnet',host:'127.0.0.1',port:server.address().port}
    ]));
    fs.writeFileSync(path.join(config,'pre-input.json'),JSON.stringify({enabled:true,name:'Legacy shared',delayEnabled:true,delayMs:10,steps:[{type:'text',value:'legacy'}]}));
    require('../main');
    await app.whenReady();
    const win=await waitFor(()=>BrowserWindow.getAllWindows()[0]);
    if(win.webContents.isLoading())await new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
    const evaluate=code=>win.webContents.executeJavaScript(code);
    const types=await evaluate("Array.from(document.querySelector('#type').options,o=>o.value)");
    assert.deepEqual(types,['ssh','telnet','serial','codex','claude']);
    assert.deepEqual(await evaluate("Array.from(document.querySelector('#session-filter').options,o=>o.value)"),['all',...types]);
    for(const filter of ['codex','claude','all']){
      await evaluate(`document.querySelector('#session-filter').value='${filter}';document.querySelector('#session-filter').dispatchEvent(new Event('change'));void 0`);
      const expected=filter==='all'?types:[filter];
      await waitFor(async()=>JSON.stringify(await evaluate("Array.from(document.querySelectorAll('#sessions .session-group'),g=>g.dataset.type)"))===JSON.stringify(expected));
    }
    console.log('PASS unique session types and Codex, Claude Code, all filter switching');
    const settingsWorks=await win.webContents.executeJavaScript("document.querySelector('#settings-open').click();const opened=document.querySelector('#settings-dialog').open;document.querySelector('#settings-dialog').close();opened");
    assert.equal(settingsWorks,true);
    console.log('PASS application settings button opens its attached dialog');
    const placement=await win.webContents.executeJavaScript("(async()=>{await editor({id:'placement-test',name:'Placement test',type:'telnet',host:'127.0.0.1',port:23});const row=document.querySelector('#editor #session-preinput'),value={inSession:!!row,inSettings:!!document.querySelector('#settings-dialog #pre-input-enabled'),compactLabel:row?.textContent.includes('预输入'),hasEnableCheckbox:!!row?.querySelector('#pre-input-enabled'),hasConfigButton:!!row?.querySelector('#pre-input-config-open'),heartbeatSingleRow:document.querySelectorAll('#heartbeat-settings .heartbeat-row').length===1};document.querySelector('#pre-input-config-open').click();value.configOpens=!!document.querySelector('#pre-input-dialog').open;document.querySelector('#pre-input-dialog').close();document.querySelector('#editor').close();return value})()");
    assert.deepEqual(placement,{inSession:true,inSettings:false,compactLabel:true,hasEnableCheckbox:true,hasConfigButton:true,heartbeatSingleRow:true,configOpens:true});
    console.log('PASS heartbeat and pre-input use compact session rows with a separate pre-input dialog');
    await waitFor(()=>fs.existsSync(path.join(config,'ai-bridge.json')));
    bridgeConfig=JSON.parse(fs.readFileSync(path.join(config,'ai-bridge.json'),'utf8'));
    await win.webContents.executeJavaScript(`api.call('save',{id:${JSON.stringify(sessionId)},name:${JSON.stringify(sessionName)},type:'telnet',host:'127.0.0.1',port:${server.address().port},username:'admin',password:'test-password',heartbeatEnabled:true,heartbeatIntervalSeconds:5,telnetHeartbeatEnter:true,aiNotes:${JSON.stringify(aiNotes)}})`);
    const uiSetup=await win.webContents.executeJavaScript("(async()=>{try{await api.call('quick-save',[{id:'root-shortcut',name:'Root shortcut',delayEnabled:true,delayMs:80,steps:[{type:'bytes',hex:'737520'},{type:'text',value:'test-root'},{type:'cr'}]}]);await refresh();const session=sessions.find(item=>item.id==='login-test-session');session.preInput={enabled:true,name:'Root access',sourceQuickInputId:'root-shortcut',delayEnabled:true,delayMs:80,steps:[{type:'bytes',hex:'737520'},{type:'text',value:'test-root'},{type:'cr'}]};await api.call('save',session);return 'ok'}catch(e){return e.stack||String(e)}})()");
    assert.equal(uiSetup,'ok',uiSetup);
    const storedSessions=JSON.parse(fs.readFileSync(path.join(config,'sessions.json'),'utf8'));
    const storedPreInput=storedSessions.find(session=>session.id===sessionId).preInput;
    assert.equal(storedPreInput.name,'Root access');
    assert.equal(storedPreInput.steps[0].type,'bytes');
    assert.equal(fs.existsSync(path.join(config,'pre-input.json')),false);
    assert.equal(storedSessions.find(session=>session.id==='other-session').preInput.name,'Legacy shared');
    assert.equal(fs.existsSync(path.join(config,'pre-input.legacy.json')),true);

    const sessions=await bridgeRequest('list_sessions');
    const listed=sessions.find(session=>session.id===sessionId);
    const expectedNotes=[{key:'\u5907\u6ce8',value:aiNotes}];
    assert.deepEqual(listed.aiNotes,expectedNotes);
    assert.equal(Object.hasOwn(listed,'loginCommands'),false);
    assert.equal(Object.hasOwn(listed,'loginCommandDelayMs'),false);
    assert.equal(Object.hasOwn(listed,'preInput'),false);
    assert.equal(Object.hasOwn(listed,'password'),false);

    const opened=await bridgeRequest('open_connection',{session_id:sessionId});
    openedConnectionId=opened.id;
    assert.deepEqual(opened.aiNotes,expectedNotes);
    await waitFor(()=>received.includes('su test-root\r'));
    assert.ok(received.indexOf('test-password\r\n')<received.indexOf('su test-root\r'));
    console.log('PASS legacy shared pre-input migrates to each saved session and can then be edited independently');
    console.log('PASS session-specific pre-input runs after Telnet authentication, including raw byte steps');
    await waitFor(()=>received.includes('su test-root\r\r\n'),12000);
    console.log('PASS configured Telnet idle heartbeat sends a blank Enter');
    const openState=JSON.parse(fs.readFileSync(path.join(config,'open-connections.json'),'utf8'));
    assert.ok(openState.includes(sessionId));
    console.log('PASS active sessions are persisted for next startup');
    console.log('PASS AI session notes are returned by list_sessions and open_connection');
    console.log('PASS AI session listing excludes login commands and passwords');
    await bridgeRequest('close_connection',{connection_id:openedConnectionId});openedConnectionId=null;
    const remaining=JSON.parse(fs.readFileSync(path.join(config,'open-connections.json'),'utf8'));

    assert.deepEqual(remaining,[]);
    console.log('PASS closing the last session clears its restore entry');
    app.exit(0);
  }catch(error){console.error(error);app.exit(1)}finally{
    deviceSocket?.destroy();server?.close();
    setTimeout(()=>{try{fs.rmSync(root,{recursive:true,force:true})}catch{}},300);
  }
})();
