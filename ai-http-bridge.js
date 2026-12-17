const http=require('http');
const crypto=require('crypto');
const {tools,interactiveClient}=require('./ai-mcp');

const PROTOCOLS=['2025-06-18','2025-03-26','2024-11-05'];
function safeEqual(actual,expected){
  if(typeof actual!=='string'||typeof expected!=='string'||actual.length!==expected.length)return false;
  return crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
function createAiHttpBridge({api,token,host='127.0.0.1',port=0}){
  const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const authorization=req.headers.authorization||'';
    if(!safeEqual(authorization,`Bearer ${typeof token==='function'?token():token}`)){res.writeHead(401,{'WWW-Authenticate':'Bearer'});res.end();return}
    if(url.pathname!=='/mcp'){res.writeHead(404);res.end();return}
    if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});res.end();return}
    const contentType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    const accept=String(req.headers.accept||'application/json');
    if(contentType!=='application/json'||!/(application\/json|text\/event-stream)/i.test(accept)){res.writeHead(406);res.end();return}
    const protocolHeader=String(req.headers['mcp-protocol-version']||'');
    if(protocolHeader&&!PROTOCOLS.includes(protocolHeader)){res.writeHead(400);res.end();return}
    let body='';
    try{
      for await(const chunk of req){body+=chunk;if(body.length>1024*1024)throw Error('Request body too large')}
      const message=JSON.parse(body);
      if(!message||message.jsonrpc!=='2.0'||typeof message.method!=='string')throw Error('Invalid JSON-RPC request');
      if(message.method.startsWith('notifications/')){res.writeHead(202);res.end();return}
      const result=await dispatch(message,api);
      const headers={'Content-Type':'application/json','Cache-Control':'no-store'};
      if(message.method==='initialize')headers['MCP-Protocol-Version']=result.protocolVersion;
      else if(protocolHeader)headers['MCP-Protocol-Version']=protocolHeader;
      res.writeHead(200,headers);
      res.end(JSON.stringify({jsonrpc:'2.0',id:message.id,result}));
    }catch(error){
      if(res.headersSent)return;
      const tooLarge=error.message==='Request body too large';
      res.writeHead(tooLarge?413:400,{'Content-Type':'application/json'});
      res.end(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:tooLarge?-32600:-32700,message:error.message}}));
    }
  });
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,host,()=>{
      server.removeListener('error',reject);
      const address=server.address();
      resolve({server,host:address.address,port:address.port,stop:()=>new Promise(done=>server.close(()=>done()))});
    });
  });
}

async function dispatch(message,api){
  const {id,method,params={}}=message;
  if(method==='initialize'){
    const requested=params.protocolVersion;
    return {protocolVersion:PROTOCOLS.includes(requested)?requested:'2025-03-26',capabilities:{tools:{listChanged:false}},serverInfo:{name:'TW',version:require('./package.json').version}};
  }
  if(method==='ping')return {};
  if(method==='tools/list')return {tools};
  if(method==='tools/call'){
    const name=params.name,args=params.arguments||{};
    if(!tools.some(tool=>tool.name===name))return {isError:true,content:[{type:'text',text:'未知工具'}]};
    try{
      let value;
      switch(name){
        case 'get_interactive_client':value=interactiveClient();break;
        case 'list_sessions':value=api.listSessions();break;
        case 'list_connections':value=api.listConnections();break;
        case 'list_ports':value=api.listPorts();break;
        case 'tftp_status':value=api.tftpState();break;
        case 'tftp_start':value=api.tftpStart();break;
        case 'tftp_stop':value=api.tftpStop();break;
        case 'tftp_list':value=api.tftpList(args.path??'');break;
        case 'tftp_read_file':value=api.tftpRead(args.path,args.offset,args.length);break;
        case 'tftp_write_file':value=api.tftpWrite(args.path,args.offset,args.data);break;
        case 'list_session_notes':value=api.listSessionNotes(args.session_id);break;
        case 'set_session_note':value=api.setSessionNote(args.session_id,args.key,args.value);break;
        case 'delete_session_note':value=api.deleteSessionNote(args.session_id,args.key);break;
        case 'create_session':value=api.createSession(args);break;
        case 'reconnect_connection':value=api.reconnect(args.connection_id);break;
        case 'open_connection':value=api.open(args.session_id);break;
        case 'read_output':value=api.read(args.connection_id,args.cursor??0);break;
        case 'send_input':value=api.input(args.connection_id,args.data);break;
        case 'close_connection':value=api.close(args.connection_id);break;
      }
      return {content:[{type:'text',text:JSON.stringify(await value)}]};
    }catch(error){return {isError:true,content:[{type:'text',text:error.message}]}}
  }
  if(id===undefined)return {};
  throw Error('Method not found: '+method);
}

module.exports={createAiHttpBridge};
