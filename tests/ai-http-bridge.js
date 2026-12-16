const assert=require('assert');
const {createAiHttpBridge}=require('../ai-http-bridge');

(async()=>{
  const calls=[];
  const bridge=await createAiHttpBridge({token:'test-secret',api:{listSessions:()=>[{id:'s1'}],listConnections:()=>[],listPorts:()=>[],tftpState:()=>({running:true,port:69}),tftpList:dir=>({path:dir,items:[{name:'device.bin'}]}),createSession:value=>value,open:id=>({id}),read:(id,cursor)=>({id,cursor}),input:(id,data)=>({id,data}),close:id=>({id,closed:true})}});
  try{
    assert.strictEqual(bridge.host,'127.0.0.1','HTTP MCP must bind only to loopback');
    const url=`http://127.0.0.1:${bridge.port}/mcp`;
    const post=async(body,authorization='Bearer test-secret')=>fetch(url,{method:'POST',headers:{authorization,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify(body)});
    const unauthorized=await post({jsonrpc:'2.0',id:0,method:'ping'},'Bearer wrong');
    assert.strictEqual(unauthorized.status,401,'invalid bearer token is rejected');
    const initialized=await post({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}}});
    assert.strictEqual(initialized.status,200);
    assert.strictEqual((await initialized.json()).result.protocolVersion,'2025-06-18');
    const listed=await post({jsonrpc:'2.0',id:2,method:'tools/list',params:{}});
    const listResult=await listed.json();
    assert(listResult.result.tools.some(x=>x.name==='send_input'),'MCP tools are available through HTTP');
    assert(listResult.result.tools.some(x=>x.name==='tftp_list'),'TFTP tools are available through HTTP');
    const tftp=await post({jsonrpc:'2.0',id:8,method:'tools/call',params:{name:'tftp_list',arguments:{path:'images'}}});
    assert.deepStrictEqual(JSON.parse((await tftp.json()).result.content[0].text),{path:'images',items:[{name:'device.bin'}]});
    const called=await post({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'list_sessions',arguments:{}}});
    assert.strictEqual(JSON.parse((await called.json()).result.content[0].text)[0].id,'s1','HTTP MCP tool requests reach the app API');
    const notification=await post({jsonrpc:'2.0',method:'notifications/initialized',params:{}});
    assert.strictEqual(notification.status,202,'MCP notifications receive 202');
    const wrongPath=await fetch(`http://127.0.0.1:${bridge.port}/`,{headers:{authorization:'Bearer test-secret'}});
    assert.strictEqual(wrongPath.status,404);
  }finally{await bridge.stop()}
  console.log('AI HTTP MCP BRIDGE TESTS PASSED');
})().catch(error=>{console.error(error.stack);process.exitCode=1});
