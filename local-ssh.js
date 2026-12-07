const fs=require('fs');
const os=require('os');
const path=require('path');
const crypto=require('crypto');
const {execFileSync}=require('child_process');

function validPort(value){return Number.isInteger(value)&&value>=1&&value<=65535}
function psQuote(value){return "'"+String(value).replace(/'/g,"''")+"'"}

function configureLocalSshPort(port,{publicKey,targetUser=os.userInfo().username,targetProfile=os.homedir(),platform=process.platform,runner=execFileSync,scriptPath=path.join(__dirname,'configure-local-sshd.ps1'),tempDirectory=os.tmpdir()}={}){
  if(!validPort(port))throw Error('Local SSH port must be an integer from 1 to 65535');
  if(platform!=='win32')throw Error('Automatic local SSH listener configuration requires Windows OpenSSH Server');
  if(typeof publicKey!=='string'||!/^ssh-ed25519\s+[A-Za-z0-9+/=]+(?:\s+.*)?$/.test(publicKey.trim()))throw Error('A valid Ed25519 public key is required for passwordless local SSH login');
  const publicKeyBase64=Buffer.from(publicKey.trim(),'utf8').toString('base64');
  const resultPath=path.join(tempDirectory,'terminal-workbench-sshd-'+crypto.randomBytes(8).toString('hex')+'.json');
  const elevated=[
    "$scriptPath="+psQuote(scriptPath),
    "$resultPath="+psQuote(resultPath),
    "$port="+port,
    "$publicKeyBase64='"+publicKeyBase64+"'",
    "$targetUser="+psQuote(targetUser),
    "$targetProfile="+psQuote(targetProfile),
    'try {',
    "$argsLine='-NoProfile -ExecutionPolicy Bypass -File '+[char]34+$scriptPath+[char]34+' -Port '+$port+' -ResultFile '+[char]34+$resultPath+[char]34+' -PublicKeyBase64 '+$publicKeyBase64+' -TargetUser '+[char]34+$targetUser+[char]34+' -TargetProfile '+[char]34+$targetProfile+[char]34",
    "$child=Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argsLine -Wait -PassThru -ErrorAction Stop",
    'exit $child.ExitCode',
    '} catch {',
    '$value=@{ok=$false;message=$_.Exception.Message;backupPath=$null}|ConvertTo-Json -Compress',
    '[System.IO.File]::WriteAllText($resultPath,$value,([System.Text.UTF8Encoding]::new($false)))',
    'exit 1',
    '}'
  ].join(String.fromCharCode(10));
  const encoded=Buffer.from(elevated,'utf16le').toString('base64');
  let runError,result;
  try{
    try{runner('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand',encoded],{windowsHide:true,timeout:90000,stdio:'pipe'})}catch(error){runError=error}
    try{result=JSON.parse(fs.readFileSync(resultPath,'utf8'))}catch{}
    if(result?.ok)return result;
    if(result?.message)throw Error(result.message);
    const detail=runError?.stderr?.toString().trim()||runError?.message;
    throw Error(detail?'Unable to configure local SSH: '+detail:'Unable to configure local SSH. Check administrator permission and confirm Windows OpenSSH Server is installed.');
  }finally{try{fs.rmSync(resultPath,{force:true})}catch{}}
}

module.exports={configureLocalSshPort,validPort};
