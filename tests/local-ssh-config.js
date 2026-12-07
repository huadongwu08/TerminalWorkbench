const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const {configureLocalSshPort}=require('../local-ssh');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-local-ssh-'));
let runnerCalls=0;
const result=configureLocalSshPort(2323,{
  publicKey:'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA test',
  targetUser:'test-user',
  targetProfile:'C:\\Users\\test-user',
  platform:'win32',
  tempDirectory:root,
  scriptPath:path.join(root,'configure-local-sshd.ps1'),
  runner(file,args,options){
    runnerCalls++;
    assert.strictEqual(file,'powershell.exe');
    assert(args.includes('-EncodedCommand'));
    assert.strictEqual(options.windowsHide,true);
    const elevated=Buffer.from(args[args.indexOf('-EncodedCommand')+1],'base64').toString('utf16le');
    assert(elevated.includes('$port=2323'));
    assert(elevated.includes('$targetUser='));
    assert(elevated.includes('PublicKeyBase64'));
    const resultPath=elevated.match(/\$resultPath='([^']+)'/)[1];
    fs.writeFileSync(resultPath,JSON.stringify({ok:true,message:'Local SSH listening port set to 2323',backupPath:'sshd_config.bak'}));
  }
});
assert.strictEqual(result.message,'Local SSH listening port set to 2323');
assert.strictEqual(result.backupPath,'sshd_config.bak');
assert.strictEqual(runnerCalls,1);
assert.throws(()=>configureLocalSshPort(0,{platform:'win32',runner(){throw Error('must not run')}}),/1 to 65535/);
assert.throws(()=>configureLocalSshPort(2323,{platform:'linux',runner(){throw Error('must not run')}}),/Windows OpenSSH Server/);
fs.rmSync(root,{recursive:true,force:true});
console.log('LOCAL SSH CONFIG TESTS PASSED');
