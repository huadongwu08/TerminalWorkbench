const {Client}=require('ssh2');

const KEY_FILE='~/.ssh/terminal-workbench-tunnel';
const CREATE_KEY_COMMAND=[
  'set -eu',
  'umask 077',
  'mkdir -p "$HOME/.ssh"',
  'chmod 700 "$HOME/.ssh"',
  'if [ ! -s "$HOME/.ssh/terminal-workbench-tunnel" ] || [ ! -s "$HOME/.ssh/terminal-workbench-tunnel.pub" ]; then',
  '  ssh-keygen -q -t ed25519 -N "" -C terminal-workbench-local-tunnel -f "$HOME/.ssh/terminal-workbench-tunnel"',
  'fi',
  'chmod 600 "$HOME/.ssh/terminal-workbench-tunnel"',
  'chmod 644 "$HOME/.ssh/terminal-workbench-tunnel.pub"',
  'cat "$HOME/.ssh/terminal-workbench-tunnel.pub"'
].join('\n');

function createRemoteTunnelKey({ssh,verifyHostKey,ClientClass=Client,setTimer=setTimeout,clearTimer=clearTimeout,timeout=30000}={}){
  if(!ssh||!ssh.host||!ssh.username)throw Error('Remote SSH host and username are required');
  return new Promise((resolve,reject)=>{
    const client=new ClientClass();let settled=false,stderr='',timer;
    const finish=(error,key)=>{if(settled)return;settled=true;if(timer)clearTimer(timer);try{client.end()}catch{}error?reject(error):resolve(key)};
    timer=setTimer(()=>finish(Error('Timed out while preparing the remote SSH key')),timeout);
    client.on('ready',()=>{
      try{client.exec(CREATE_KEY_COMMAND,(error,stream)=>{
        if(error){finish(error);return}
        let output='';
        stream.on('data',data=>output+=data.toString());
        stream.stderr.on('data',data=>stderr+=data.toString());
        stream.once('close',code=>{
          if(code!==0){finish(Error(stderr.trim()||'Remote ssh-keygen failed with exit code '+code));return}
          const key=output.trim().split(/\r?\n/).find(line=>/^ssh-ed25519\s+[A-Za-z0-9+/=]+(?:\s+.*)?$/.test(line));
          if(!key){finish(Error('Remote ssh-keygen did not return an Ed25519 public key'));return}
          finish(null,key);
        });
      })}catch(error){finish(error)}
    });
    client.on('keyboard-interactive',(_name,_instructions,_lang,prompts,complete)=>{
      const password=typeof ssh.password==='string'?ssh.password:'';
      complete(password&&Array.isArray(prompts)?prompts.map(()=>password):[]);
    });
    client.on('error',error=>finish(error));
    client.on('close',()=>{if(!settled)finish(Error(stderr.trim()||'Remote SSH connection closed before key setup completed'))});
    try{client.connect({...ssh,hostHash:'sha256',hostVerifier:verifyHostKey,keepaliveInterval:30000,readyTimeout:20000,tryKeyboard:true})}catch(error){finish(error)}
  });
}

module.exports={createRemoteTunnelKey,KEY_FILE,CREATE_KEY_COMMAND};
