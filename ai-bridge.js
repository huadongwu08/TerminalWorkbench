const fs=require('fs'),path=require('path'),net=require('net'),crypto=require('crypto');
const {configurationDirectory}=require('./config-path');
const {createAiHttpBridge}=require('./ai-http-bridge');

async function startAiBridge({app,api,safeStorage}){
  const tokenFile=path.join(configurationDirectory(),'ai-token.json');
  function saveToken(value){if(!safeStorage?.isEncryptionAvailable())throw Error('Windows 安全存储不可用，无法保存 MCP 令牌');fs.writeFileSync(tokenFile,JSON.stringify({encrypted:safeStorage.encryptString(value).toString('base64')}),{mode:0o600})}
  let token;
  if(fs.existsSync(tokenFile)){if(!safeStorage?.isEncryptionAvailable())throw Error('Windows 安全存储不可用，无法读取 MCP 令牌');const stored=JSON.parse(fs.readFileSync(tokenFile,'utf8'));token=safeStorage.decryptString(Buffer.from(stored.encrypted,'base64'));if(!/^[a-f0-9]{64}$/.test(token))throw Error('MCP 令牌无效')}
  else{try{const previous=JSON.parse(fs.readFileSync(path.join(configurationDirectory(),'ai-bridge.json'),'utf8'));if(/^[a-f0-9]{64}$/.test(previous.token))token=previous.token}catch{}token=token||crypto.randomBytes(32).toString('hex');saveToken(token)}
  const remoteTokenFile=path.join(configurationDirectory(),'ai-remote-token.json');
  function saveRemoteToken(value){if(!safeStorage?.isEncryptionAvailable())throw Error('Secure storage unavailable');fs.writeFileSync(remoteTokenFile,JSON.stringify({encrypted:safeStorage.encryptString(value).toString('base64')}),{mode:0o600})}
  let remoteToken;
  if(fs.existsSync(remoteTokenFile)){const stored=JSON.parse(fs.readFileSync(remoteTokenFile,'utf8'));remoteToken=safeStorage.decryptString(Buffer.from(stored.encrypted,'base64'));if(!/^[a-f0-9]{64}$/.test(remoteToken))throw Error('Invalid remote MCP token')}
  else{remoteToken=crypto.randomBytes(32).toString('hex');saveRemoteToken(remoteToken)}
  const pipe=process.platform==='win32'?'\\\\.\\pipe\\terminal-workbench-'+crypto.randomUUID():path.join(app.getPath('userData'),'ai-'+crypto.randomUUID()+'.sock');
  const discovery=path.join(configurationDirectory(),'ai-bridge.json');
  const server=net.createServer(socket=>{
    socket.setEncoding('utf8');let pending='';socket.on('error',()=>{});
    socket.on('data',chunk=>{
      pending+=chunk;if(pending.length>524288){socket.destroy();return}
      let i;
      while((i=pending.indexOf('\n'))!==-1){
        const line=pending.slice(0,i);pending=pending.slice(i+1);let request;
        try{
          request=JSON.parse(line);
          if(typeof request.token!=='string'||request.token.length!==token.length||!crypto.timingSafeEqual(Buffer.from(request.token),Buffer.from(token)))throw Error('本机接口认证失败');
          const a=request.args||{};let result;
          switch(request.method){
            case 'list_sessions':result=api.listSessions();break;
            case 'list_connections':result=api.listConnections();break;
            case 'list_ports':result=api.listPorts();break;
            case 'tftp_status':result=api.tftpState();break;
            case 'tftp_start':result=api.tftpStart();break;
            case 'tftp_stop':result=api.tftpStop();break;
            case 'tftp_list':result=api.tftpList(a.path??'');break;
            case 'tftp_read_file':result=api.tftpRead(a.path,a.offset,a.length);break;
            case 'tftp_write_file':result=api.tftpWrite(a.path,a.offset,a.data);break;
            case 'list_session_notes':result=api.listSessionNotes(a.session_id);break;
            case 'set_session_note':result=api.setSessionNote(a.session_id,a.key,a.value);break;
            case 'delete_session_note':result=api.deleteSessionNote(a.session_id,a.key);break;
            case 'list_connection_notes':result=api.listConnectionNotes(a.connection_id);break;
            case 'set_connection_note':result=api.setConnectionNote(a.connection_id,a.key,a.value);break;
            case 'delete_connection_note':result=api.deleteConnectionNote(a.connection_id,a.key);break;
            case 'create_session':result=api.createSession(a);break;
            case 'reconnect_connection':result=api.reconnect(a.connection_id);break;
            case 'open_connection':if(typeof a.session_id!=='string')throw Error('需要 session_id');result=api.open(a.session_id);break;
            case 'read_output':if(typeof a.connection_id!=='string')throw Error('需要 connection_id');result=api.read(a.connection_id,a.cursor??0);break;
            case 'send_input':if(typeof a.connection_id!=='string')throw Error('需要 connection_id');result=api.input(a.connection_id,a.data);break;
            case 'close_connection':if(typeof a.connection_id!=='string')throw Error('需要 connection_id');result=api.close(a.connection_id);break;
            default:throw Error('未知接口方法');
          }
          Promise.resolve(result).then(value=>{if(!socket.destroyed)socket.write(JSON.stringify({id:request.id,result:value})+'\n')},error=>{if(!socket.destroyed)socket.write(JSON.stringify({id:request.id,error:error.message})+'\n')});
        }catch(error){if(!socket.destroyed)socket.write(JSON.stringify({id:request?.id,error:error.message})+'\n')}
      }
    });
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(pipe,()=>{server.removeListener('error',reject);resolve()})});
  let httpBridge,remoteBridge;
  try{httpBridge=await createAiHttpBridge({api,token:()=>token});remoteBridge=await createAiHttpBridge({api,token:()=>remoteToken})}
  catch(error){server.close();httpBridge?.stop().catch(()=>{});throw error}
  fs.writeFileSync(discovery,JSON.stringify({pipe,token,httpHost:httpBridge.host,httpPort:httpBridge.port},null,2),{mode:0o600});
  let stopped=false;
  function stop(){
    if(stopped)return;stopped=true;
    try{const current=JSON.parse(fs.readFileSync(discovery,'utf8'));if(current.token===token)fs.unlinkSync(discovery)}catch{}
    try{server.close()}catch{}
    httpBridge.stop().catch(()=>{});
    remoteBridge.stop().catch(()=>{});
  }
  app.once('before-quit',stop);
  function rotateToken(){const next=crypto.randomBytes(32).toString('hex');saveToken(next);fs.writeFileSync(discovery,JSON.stringify({pipe,token:next,httpHost:httpBridge.host,httpPort:httpBridge.port},null,2),{mode:0o600});token=next;return true}
  function rotateRemoteToken(){const next=crypto.randomBytes(32).toString('hex');saveRemoteToken(next);remoteToken=next;return true}
  function getRemoteState(){return {host:remoteBridge.host,port:remoteBridge.port,token:remoteToken}}
  return {stop,rotateToken,rotateRemoteToken,getRemoteState,httpHost:httpBridge.host,httpPort:httpBridge.port};
}

module.exports={startAiBridge};
