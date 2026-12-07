const assert=require('assert');
const {EventEmitter}=require('events');
const {PassThrough}=require('stream');
const {createRemoteTunnelKey,CREATE_KEY_COMMAND,KEY_FILE}=require('../remote-ssh-key');

let client;
class FakeClient extends EventEmitter{
  constructor(){super();client=this}
  connect(options){this.options=options;queueMicrotask(()=>this.emit('ready'))}
  exec(command,callback){this.command=command;this.output=new PassThrough();this.output.stderr=new PassThrough();callback(null,this.output)}
  end(){this.ended=true}
}

(async()=>{
  const pending=createRemoteTunnelKey({ClientClass:FakeClient,ssh:{host:'host.example',port:8229,username:'root',password:'test-password'},verifyHostKey:()=>true});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert(client.command.includes('ssh-keygen -q -t ed25519'));
  assert(client.command.includes('chmod 600'));
  assert(client.options.tryKeyboard);
  let answers;
  client.emit('keyboard-interactive','', '', '',[{prompt:'Password:'}],value=>answers=value);
  assert.deepStrictEqual(answers,['test-password']);
  const pub='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA test-key';
  client.output.write(pub+'\n');client.output.emit('close',0);
  assert.strictEqual(await pending,pub);
  assert(client.ended);
  assert.strictEqual(KEY_FILE,'~/.ssh/terminal-workbench-tunnel');
  assert(CREATE_KEY_COMMAND.includes('terminal-workbench-tunnel.pub'));
  console.log('REMOTE SSH KEY TESTS PASSED');
})().catch(error=>{console.error(error.stack);process.exitCode=1});
