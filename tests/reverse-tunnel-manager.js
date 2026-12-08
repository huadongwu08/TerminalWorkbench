const assert=require('assert'),{EventEmitter}=require('events'),{PassThrough,Duplex}=require('stream');
const {ReverseTunnelManager,RECONNECT_DELAYS,REMOTE_BIND,LOCAL_HOST}=require('../reverse-tunnel');
const clients=[],timers=[],localSockets=[];let localReceived='';
class FakeClient extends EventEmitter{
  constructor(){super();this.binds=[]}
  connect(options){this.options=options;queueMicrotask(()=>this.emit('ready'))}
  forwardIn(host,port,cb){this.bind={host,port};this.binds.push({host,port});queueMicrotask(()=>cb(null))}
  unforwardIn(host,port,cb){this.unbound={host,port};cb(null)}
  end(){this.ended=true;queueMicrotask(()=>this.emit('close'))}
}
const manager=new ReverseTunnelManager({ClientClass:class extends FakeClient{constructor(){super();clients.push(this)}},netModule:{createConnection(){const socket=new Duplex({read(){},write(chunk,_encoding,callback){localReceived+=chunk.toString();callback()}});localSockets.push(socket);return socket}},verifyHostKey:()=>Promise.resolve(true),onState:()=>{},setTimer:(fn,ms)=>{const timer={fn,ms,cancelled:false};timers.push(timer);return timer},clearTimer:timer=>{timer.cancelled=true}});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  assert.throws(()=>manager.start({sessionId:'s',remotePort:0,localPort:80,ssh:{host:'host',username:'u'}}),/端口/);
  manager.start({sessionId:'s',sessionName:'ssh test',remotePort:18123,localPort:8081,ssh:{host:'example.test',port:22,username:'user',password:'pw'}});
  await delay(0);await delay(0);
  assert.strictEqual(manager.getState().status,'running');assert.strictEqual(clients[0].bind.host,REMOTE_BIND);assert.strictEqual(clients[0].bind.port,18123);
  assert.strictEqual(clients[0].options.keepaliveInterval,30000);assert.strictEqual(clients[0].options.hostHash,'sha256');let hostVerified=null;clients[0].options.hostVerifier('hash',value=>hostVerified=value);await delay(0);assert.strictEqual(hostVerified,true,'async host verification callback is honored');
  const channel=new PassThrough(),received=[];channel.on('data',data=>received.push(data.toString()));clients[0].emit('tcp connection',{destPort:18123},()=>channel,()=>{throw Error('should accept')});
  await delay(0);channel.write('request');await delay(0);assert(localSockets[0]);assert(localReceived.includes('request'),'remote channel is piped to local port');localSockets[0].push('response');await delay(0);assert(received.join('').includes('response'),'local response is piped back to remote channel');
  clients[0].emit('close');assert.strictEqual(manager.getState().status,'reconnecting');assert.strictEqual(timers.find(t=>t.ms===5000).ms,RECONNECT_DELAYS[0]*1000);
  const retry=timers.find(t=>t.ms===5000);retry.fn();await delay(0);await delay(0);assert.strictEqual(clients.length,2);assert.strictEqual(manager.getState().status,'running');
  const stopped=manager.stop();assert.strictEqual(stopped.status,'stopped');assert.deepStrictEqual(clients[1].unbound,{host:REMOTE_BIND,port:18123});
  assert.strictEqual(LOCAL_HOST,'127.0.0.1');assert.strictEqual(manager.getState().localPort,8081);manager.shutdown();
  const multiClients=[],targets=[];
  class MultiClient extends FakeClient{constructor(){super();multiClients.push(this)}}
  const multiManager=new ReverseTunnelManager({ClientClass:MultiClient,netModule:{createConnection(options){targets.push(options.port);return new PassThrough()}},verifyHostKey:()=>true});
  multiManager.start({sessionId:'multi',sessionName:'multi',forwards:[{remotePort:18080,localPort:2323,name:'SSH'},{remotePort:18765,localPort:41001,name:'AI'}],ssh:{host:'host',port:22,username:'user',password:'pw'}});
  await delay(0);await delay(0);await delay(0);
  assert.deepStrictEqual(multiClients[0].binds.map(x=>x.port),[18080,18765],'both SSH and AI ports are forwarded over one connection');
  assert.strictEqual(multiManager.getState().forwards.length,2);
  let accepted=false;multiClients[0].emit('tcp connection',{destPort:18765},()=>{accepted=true;return new PassThrough()},()=>{throw Error('AI port should be forwarded')});
  await delay(0);assert(accepted&&targets.includes(41001),'incoming AI traffic is routed to the configured local MCP port');
  multiManager.stop();
  const conflictClients=[],commands=[];
  class ConflictClient extends EventEmitter{
    constructor(){super();this.forwardCalls=0;conflictClients.push(this)}
    connect(){queueMicrotask(()=>this.emit('ready'))}
    forwardIn(_host,_port,cb){this.forwardCalls++;queueMicrotask(()=>cb(this.forwardCalls===1?Error('Unable to bind to 127.0.0.1:18123'):null))}
    exec(command,cb){commands.push(command);const stream=new PassThrough();stream.stderr=new PassThrough();cb(null,stream);queueMicrotask(()=>stream.emit('close',0))}
    end(){queueMicrotask(()=>this.emit('close'))}
    unforwardIn(_host,_port,cb){cb(null)}
  }
  const conflictManager=new ReverseTunnelManager({ClientClass:ConflictClient,netModule:{createConnection(){return new PassThrough()}},verifyHostKey:()=>true});
  conflictManager.start({sessionId:'conflict',sessionName:'conflict test',remotePort:18123,localPort:2323,ssh:{host:'example.test',port:22,username:'user',password:'pw'}});
  await delay(0);await delay(0);await delay(0);
  assert.strictEqual(conflictClients[0].forwardCalls,2,'occupied remote port is force released and forwarding is retried');
  assert(commands[0].includes('18123')&&commands[0].includes('lsof')&&commands[0].includes('fuser'),'remote cleanup command is scoped to the selected port');
  assert.strictEqual(conflictManager.getState().status,'running');conflictManager.stop();console.log('REVERSE TUNNEL MANAGER TESTS PASSED');
})().catch(error=>{console.error(error.stack);process.exitCode=1});
