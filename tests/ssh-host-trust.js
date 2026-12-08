const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const {createHostTrust}=require('../ssh-host-trust');

(async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-host-trust-'));
  const hostsPath=path.join(root,'config','hosts.json');
  fs.mkdirSync(path.dirname(hostsPath),{recursive:true});
  fs.writeFileSync(hostsPath,JSON.stringify({'router.example:22':'old-fingerprint'}));
  let response=1,options=null,rejected=0;
  const trust=createHostTrust({hostsPath,getWindow:()=>null,onReject:()=>rejected++,dialog:{async showMessageBox(_window,value){options=value;return {response}}}});
  const session={host:'router.example',port:22};

  assert.strictEqual(await trust(session,'old-fingerprint'),true,'known host key should not prompt again');
  assert.strictEqual(options,null);
  assert.strictEqual(await trust(session,'new-device-fingerprint'),true,'accepted replacement device should be trusted');
  assert.match(options.buttons[1],/更新主机密钥/);
  assert.match(options.detail,/old-fingerprint/);
  assert.match(options.detail,/new-device-fingerprint/);
  assert.match(options.detail,/账号密码/);
  assert.strictEqual(JSON.parse(fs.readFileSync(hostsPath,'utf8'))['router.example:22'],'new-device-fingerprint');

  response=0;
  assert.strictEqual(await trust(session,'another-fingerprint'),false,'rejected replacement key should not connect');
  assert.strictEqual(rejected,1);
  assert.strictEqual(JSON.parse(fs.readFileSync(hostsPath,'utf8'))['router.example:22'],'new-device-fingerprint','rejection must preserve the trusted fingerprint');
  fs.rmSync(root,{recursive:true,force:true});
  console.log('SSH HOST TRUST TESTS PASSED');
})().catch(error=>{console.error(error.stack);process.exitCode=1});
