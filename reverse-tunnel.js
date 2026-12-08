const {Client}=require('ssh2');
const net=require('net');

const REMOTE_BIND='127.0.0.1';
const LOCAL_HOST='127.0.0.1';
const RECONNECT_DELAYS=[5,10,20,40,80];

function validPort(value){return Number.isInteger(value)&&value>=1&&value<=65535}

class ReverseTunnelManager{
  constructor({ClientClass=Client,netModule=net,verifyHostKey=()=>false,onState=()=>{},setTimer=setTimeout,clearTimer=clearTimeout}={}){
    this.ClientClass=ClientClass;this.net=netModule;this.verifyHostKey=verifyHostKey;this.onState=onState;this.setTimer=setTimer;this.clearTimer=clearTimer;this.tunnel=null;
  }

  start({sessionId,sessionName,remotePort,localPort,forwards,ssh}){
    if(!sessionId||!ssh||typeof ssh.host!=='string'||!ssh.host.trim()||typeof ssh.username!=='string'||!ssh.username.trim())throw Error('所选 SSH 会话缺少主机或用户名');
    const routes=Array.isArray(forwards)&&forwards.length?forwards.map(route=>({remotePort:Number(route.remotePort),localPort:Number(route.localPort),name:String(route.name||''),forceRelease:route.forceRelease!==false})):[{remotePort:Number(remotePort),localPort:Number(localPort),name:'SSH',forceRelease:true}];
    if(routes.some(route=>!validPort(route.remotePort)||!validPort(route.localPort)))throw Error('远程端口和本地端口必须是 1 到 65535 的整数');
    if(new Set(routes.map(route=>route.remotePort)).size!==routes.length)throw Error('每个转发服务必须使用不同的远程端口');
    if(this.tunnel&&!['stopped','error'].includes(this.tunnel.status))throw Error('已有反向隧道正在启动或运行');
    this.tunnel={id:sessionId+'-'+Date.now(),sessionId,sessionName,remotePort:routes[0].remotePort,localPort:routes[0].localPort,forwards:routes,ssh,status:'connecting',message:'正在连接 SSH…',client:null,forwardActive:false,established:false,reconnectAttempts:0,reconnectTimer:null,forwardTimer:null,streams:new Set(),cancelled:false};
    this._emit();this._connect(this.tunnel);return this.getState();
  }

  getState(){
    if(!this.tunnel)return null;
    const {id,sessionId,sessionName,remotePort,localPort,status,message,reconnectAttempts}=this.tunnel;
    return {id,sessionId,sessionName,remotePort,localPort,forwards:this.tunnel.forwards.map(route=>({...route})),status,message,reconnectAttempts,remoteBind:REMOTE_BIND,localHost:LOCAL_HOST};
  }

  _emit(){try{this.onState(this.getState())}catch{}}

  _connect(tunnel){
    if(tunnel.cancelled||this.tunnel!==tunnel)return;
    tunnel.status='connecting';tunnel.message=tunnel.reconnectAttempts?'正在自动重连 SSH…':'正在连接 SSH…';this._emit();
    let client;
    try{client=new this.ClientClass()}catch(error){this._attemptFailed(tunnel,error);return}
    tunnel.client=client;let handledClose=false;
    client.on('ready',()=>{
      if(tunnel.cancelled||this.tunnel!==tunnel||tunnel.client!==client){client.end();return}
      tunnel.message='SSH 已连接，正在申请远程端口…';this._emit();
      tunnel.forwardTimer=this.setTimer(()=>{tunnel.forwardTimer=null;if(tunnel.client===client&&!tunnel.forwardActive){tunnel.lastError='远程端口转发请求超时';client.end()}},30000);
      tunnel.activeForwards=[];this._requestForward(tunnel,client,0,new Set());
    });
    client.on('keyboard-interactive',(_name,_instructions,_lang,prompts,finish)=>{
      const password=typeof tunnel.ssh.password==='string'?tunnel.ssh.password:'';
      if(password&&Array.isArray(prompts))finish(prompts.map(()=>password));else finish([]);
    });
    client.on('tcp connection',(_info,accept,reject)=>{
      if(tunnel.cancelled||this.tunnel!==tunnel||tunnel.status!=='running'){reject();return}
      const route=tunnel.forwards.find(x=>x.remotePort===Number(_info?.destPort))||(!Number.isInteger(_info?.destPort)?tunnel.forwards[0]:null);
      if(!route){reject();return}
      let channel,local;
      try{
        channel=accept();local=this.net.createConnection({host:LOCAL_HOST,port:route.localPort});
        tunnel.streams.add(channel);tunnel.streams.add(local);
        const cleanup=()=>{tunnel.streams.delete(channel);tunnel.streams.delete(local);if(!channel.destroyed)channel.destroy();if(!local.destroyed)local.destroy()};
        channel.once('close',cleanup);local.once('close',cleanup);channel.once('error',cleanup);local.once('error',cleanup);channel.pipe(local).pipe(channel);
      }catch{try{channel?.destroy()}catch{}try{local?.destroy()}catch{}try{reject()}catch{}}
    });
    client.on('error',error=>{if(!tunnel.cancelled&&this.tunnel===tunnel){tunnel.lastError=error?.message||'SSH 连接失败';tunnel.message=tunnel.lastError;this._emit()}});
    client.on('close',()=>{
      if(handledClose)return;handledClose=true;
      if(tunnel.forwardTimer){this.clearTimer(tunnel.forwardTimer);tunnel.forwardTimer=null}
      if(tunnel.client===client)tunnel.client=null;
      tunnel.forwardActive=false;
      for(const stream of tunnel.streams){try{stream.destroy()}catch{}}
      tunnel.streams.clear();
      if(tunnel.cancelled||this.tunnel!==tunnel)return;
      if(tunnel.established)this._scheduleReconnect(tunnel);
      else{tunnel.status='error';tunnel.message=tunnel.lastError||'SSH 连接或远程转发失败';this._emit()}
    });
    try{
      client.connect({...tunnel.ssh,hostHash:'sha256',hostVerifier:(hash,verify)=>{try{const result=this.verifyHostKey(tunnel.ssh,hash);if(result&&typeof result.then==='function')result.then(ok=>verify(!!ok),()=>verify(false));else if(result!==undefined)verify(!!result)}catch{verify(false)}},keepaliveInterval:30000,readyTimeout:20000,tryKeyboard:true});
    }catch(error){this._attemptFailed(tunnel,error)}
  }

  _requestForward(tunnel,client,index=0,releasedOccupiedPorts=new Set()){
    if(index>=tunnel.forwards.length){
      if(tunnel.forwardTimer){this.clearTimer(tunnel.forwardTimer);tunnel.forwardTimer=null}
      tunnel.forwardActive=true;tunnel.established=true;tunnel.status='running';
      tunnel.message='已运行：'+tunnel.forwards.map(x=>`${REMOTE_BIND}:${x.remotePort} → ${LOCAL_HOST}:${x.localPort}${x.name?' ('+x.name+')':''}`).join('；');this._emit();return;
    }
    const route=tunnel.forwards[index];
    try{client.forwardIn(REMOTE_BIND,route.remotePort,error=>{
      if(tunnel.cancelled||this.tunnel!==tunnel||tunnel.client!==client){client.end();return}
      if(error){
        if(route.forceRelease&&!releasedOccupiedPorts.has(route.remotePort)&&/unable to bind/i.test(error.message||'')){
          tunnel.message=`远程端口 ${route.remotePort} 已被占用，正在强制释放并重试…`;this._emit();
          this._releaseRemotePort(tunnel,client,route.remotePort,releaseError=>{
            if(tunnel.cancelled||this.tunnel!==tunnel||tunnel.client!==client)return;
            if(releaseError){tunnel.lastError=`远程端口 ${route.remotePort} 被占用，强制释放失败：${releaseError.message}`;client.end();return}
            releasedOccupiedPorts.add(route.remotePort);this._requestForward(tunnel,client,index,releasedOccupiedPorts);
          });
          return;
        }
        if(tunnel.forwardTimer){this.clearTimer(tunnel.forwardTimer);tunnel.forwardTimer=null}
        tunnel.lastError=`远程端口 ${route.remotePort} (${route.name||'转发'}) 转发失败：${error.message}`;client.end();return;
      }
      tunnel.activeForwards.push(route);this._requestForward(tunnel,client,index+1,releasedOccupiedPorts);
    })}catch(error){
      if(tunnel.forwardTimer){this.clearTimer(tunnel.forwardTimer);tunnel.forwardTimer=null}
      tunnel.lastError=`远程端口 ${route.remotePort} 转发失败：${error.message}`;client.end();
    }
  }

  _releaseRemotePort(tunnel,client,port,done){
    const command=`port=${port}
if command -v lsof >/dev/null 2>&1; then
  pids=$(lsof -t -iTCP:$port -sTCP:LISTEN 2>/dev/null || true)
  for pid in $pids; do case "$pid" in ''|*[!0-9]*) continue;; esac; kill -TERM "$pid" 2>/dev/null || true; done
  sleep 1
  pids=$(lsof -t -iTCP:$port -sTCP:LISTEN 2>/dev/null || true)
  for pid in $pids; do case "$pid" in ''|*[!0-9]*) continue;; esac; kill -KILL "$pid" 2>/dev/null || true; done
  sleep 0.2
  if lsof -t -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "listener still owns TCP port $port" >&2; exit 3; fi
elif command -v fuser >/dev/null 2>&1; then
  fuser -k -n tcp "$port" >/dev/null 2>&1 || true
  sleep 1
  if fuser -n tcp "$port" >/dev/null 2>&1; then echo "process still owns TCP port $port" >&2; exit 3; fi
else
  echo "neither lsof nor fuser is installed on the remote host" >&2
  exit 127
fi`;
    try{client.exec(command,(error,stream)=>{
      if(error){done(error);return}
      let stderr='';stream.stderr?.on('data',chunk=>{stderr+=chunk.toString()});
      stream.once('close',code=>done(code===0?null:Error(stderr.trim()||`remote port cleanup exited with code ${code}`)));
    })}catch(error){done(error)}
  }

  _attemptFailed(tunnel,error){
    if(tunnel.cancelled||this.tunnel!==tunnel)return;
    tunnel.lastError=error?.message||'SSH 连接失败';
    if(tunnel.established)this._scheduleReconnect(tunnel);else{tunnel.status='error';tunnel.message=tunnel.lastError;this._emit()}
  }

  _scheduleReconnect(tunnel){
    if(tunnel.cancelled||this.tunnel!==tunnel)return;
    if(tunnel.reconnectAttempts>=RECONNECT_DELAYS.length){tunnel.status='error';tunnel.message='自动重连已达到 5 次上限：'+(tunnel.lastError||'SSH 连接已断开');this._emit();return}
    const seconds=RECONNECT_DELAYS[tunnel.reconnectAttempts++];tunnel.status='reconnecting';tunnel.message=`SSH 已断开，${seconds} 秒后自动重连（${tunnel.reconnectAttempts}/5）`;this._emit();
    tunnel.reconnectTimer=this.setTimer(()=>{tunnel.reconnectTimer=null;this._connect(tunnel)},seconds*1000);
  }

  stop(){
    const tunnel=this.tunnel;if(!tunnel)return null;
    tunnel.cancelled=true;if(tunnel.reconnectTimer){this.clearTimer(tunnel.reconnectTimer);tunnel.reconnectTimer=null}if(tunnel.forwardTimer){this.clearTimer(tunnel.forwardTimer);tunnel.forwardTimer=null}
    for(const stream of tunnel.streams){try{stream.destroy()}catch{}}tunnel.streams.clear();
    const client=tunnel.client;tunnel.client=null;
    if(client){
      if(tunnel.forwardActive){
        const pending=[...tunnel.forwards];
        const unforwardNext=()=>{const route=pending.shift();if(!route){client.end();return}try{client.unforwardIn(REMOTE_BIND,route.remotePort,error=>{if(error)tunnel.lastError='无法关闭远程转发 '+route.remotePort+'：'+error.message;unforwardNext()})}catch{unforwardNext()}};
        unforwardNext();
      }else{try{client.end()}catch{}}
    }
    tunnel.forwardActive=false;tunnel.status='stopped';tunnel.message='反向隧道已停止';this._emit();return this.getState();
  }

  shutdown(){return this.stop()}
}

module.exports={ReverseTunnelManager,validPort,REMOTE_BIND,LOCAL_HOST,RECONNECT_DELAYS};
