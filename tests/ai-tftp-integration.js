const {app}=require('electron'),fs=require('fs'),path=require('path'),os=require('os');
const assert=require('assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-ai-tftp-integration-')),config=path.join(root,'config');
process.env.TERMINAL_WORKBENCH_CONFIG_DIR=config;app.setPath('userData',path.join(root,'userdata'));
require('../main');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{try{
  const file=path.join(config,'ai-bridge.json');for(let i=0;i<150&&!fs.existsSync(file);i++)await delay(100);
  const bridge=JSON.parse(fs.readFileSync(file,'utf8')),url=`http://127.0.0.1:${bridge.httpPort}/mcp`;
  async function call(name,args={}){const response=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+bridge.token,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});assert.equal(response.status,200);const result=(await response.json()).result;if(result.isError)throw Error(result.content[0].text);return JSON.parse(result.content[0].text)}
  const state=await call('tftp_status');assert.equal(state.running,false);
  const data=Buffer.from('configuration from AI').toString('base64');await call('tftp_write_file',{path:'agent.bin',offset:0,data});
  assert((await call('tftp_list')).items.some(item=>item.name==='agent.bin'));
  const read=await call('tftp_read_file',{path:'agent.bin'});assert.equal(Buffer.from(read.data,'base64').toString(),'configuration from AI');assert.equal(read.eof,true);
  assert.equal(fs.readFileSync(path.join(config,'tftp','agent.bin'),'utf8'),'configuration from AI');
  const child=require('child_process').spawn(process.execPath,[path.join(__dirname,'../ai-mcp.js')],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1',TERMINAL_WORKBENCH_BOUND_CONNECTION_ID:'test-bound-id'},stdio:['pipe','pipe','pipe']});let buffer='',pending=new Map();child.stdout.on('data',chunk=>{buffer+=chunk.toString();let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);const result=JSON.parse(line);pending.get(result.id)?.(result);pending.delete(result.id)}});const rpc=(id,method,params={})=>new Promise(resolve=>{pending.set(id,resolve);child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});try{const listed=await rpc(1,'tools/list');assert(listed.result.tools.some(tool=>tool.name==='tftp_list'));assert(!listed.result.tools.some(tool=>tool.name==='list_connections'));const bound=await rpc(2,'tools/call',{name:'tftp_list',arguments:{}});assert(JSON.parse(bound.result.content[0].text).items.some(item=>item.name==='agent.bin'));const bytes=Buffer.alloc(262144,42),written=await rpc(3,'tools/call',{name:'tftp_write_file',arguments:{path:'chunk.bin',offset:0,data:bytes.toString('base64')}});assert.equal(written.result.isError,undefined);assert.equal(fs.statSync(path.join(config,'tftp','chunk.bin')).size,bytes.length)}finally{child.kill()}
  console.log('PASS MCP HTTP TFTP status, file creation, listing and reading through the real app');app.exit(0);
}catch(error){console.error(error);app.exit(1)}})();
