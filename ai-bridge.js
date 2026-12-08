const fs=require('fs'),path=require('path'),net=require('net'),crypto=require('crypto');
const {configurationDirectory}=require('./config-path');
const {createAiHttpBridge}=require('./ai-http-bridge');

async function startAiBridge({app,api}){
  const token=crypto.randomBytes(32).toString('hex');
  const pipe=process.platform==='win32'?'\\\\.\\pipe\\terminal-workbench-'+crypto.randomUUID():path.join(app.getPath('userData'),'ai-'+crypto.randomUUID()+'.sock');
  const discovery=path.join(configurationDirectory(),'ai-bridge.json');
  const server=net.createServer(socket=>{
    socket.setEncoding('utf8');let pending='';socket.on('error',()=>{});
    socket.on('data',chunk=>{
      pending+=chunk;if(pending.length>262144){socket.destroy();return}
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
            case 'create_session':result=api.createSession(a);break;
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
  let httpBridge;
  try{httpBridge=await createAiHttpBridge({api,token})}
  catch(error){server.close();throw error}
  fs.writeFileSync(discovery,JSON.stringify({pipe,token,httpHost:httpBridge.host,httpPort:httpBridge.port},null,2),{mode:0o600});
  let stopped=false;
  function stop(){
    if(stopped)return;stopped=true;
    try{const current=JSON.parse(fs.readFileSync(discovery,'utf8'));if(current.token===token)fs.unlinkSync(discovery)}catch{}
    try{server.close()}catch{}
    httpBridge.stop().catch(()=>{});
  }
  app.once('before-quit',stop);
  return {stop,httpHost:httpBridge.host,httpPort:httpBridge.port};
}

module.exports={startAiBridge};
