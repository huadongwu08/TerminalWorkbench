const {spawn}=require('child_process');
const crypto=require('crypto');
const fs=require('fs');
const os=require('os');
const path=require('path');

const SKILL_RULES=fs.readFileSync(path.join(__dirname,'terminal-workbench-session.skill.md'),'utf8');
function codexEnv(){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.__COMPAT_LAYER;return env}
function codexProfilePath(profileId){if(typeof profileId!=='string'||!/^tw-[0-9a-f]{32}$/i.test(profileId))throw new Error('Codex profile ID is invalid');return path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),`${profileId}.config.toml`)}
async function writeCodexProfile(profileId,instructions=SKILL_RULES,boundConnectionId=null){const file=codexProfilePath(profileId);await fs.promises.mkdir(path.dirname(file),{recursive:true});let contents=`# Managed by Terminal Workbench for one AI session.\ndeveloper_instructions = ${JSON.stringify(String(instructions))}\n`;if(boundConnectionId){const mcpPath=path.join(__dirname,'ai-mcp.js').replace(/\\/g,'/'),nodePath=process.execPath.replace(/\\/g,'/');contents+=`\n[mcp_servers.TW]\ncommand = ${JSON.stringify(nodePath)}\nargs = [${JSON.stringify(mcpPath)}]\n\n[mcp_servers.TW.env]\nELECTRON_RUN_AS_NODE = "1"\n__COMPAT_LAYER = "RUNASINVOKER"\nTERMINAL_WORKBENCH_BOUND_CONNECTION_ID = ${JSON.stringify(boundConnectionId)}\n`}await fs.promises.writeFile(file,contents,'utf8');return file}
async function deleteCodexProfile(profileId){const file=codexProfilePath(profileId);try{await fs.promises.unlink(file);return true}catch(error){if(error.code==='ENOENT')return false;throw error}}
function terminateProcessTree(child){return new Promise(resolve=>{if(!child?.pid){resolve();return}if(process.platform!=='win32'){try{child.kill()}catch{}resolve();return}const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});const timer=setTimeout(()=>{try{child.kill()}catch{}resolve()},10000);killer.once('error',()=>{clearTimeout(timer);try{child.kill()}catch{}resolve()});killer.once('exit',()=>{clearTimeout(timer);resolve()})})}
function createTerminalLineEditor({onOutput,onLine,onInterrupt}){
  let line='',cursor=0,history=[],historyIndex=0,draft='',pending='',swallowNextLf=false,closed=false;
  const width=value=>{let n=0;for(const ch of value){const cp=ch.codePointAt(0);n+=cp>0xffff||/[\u1100-\u115f\u2329\u232a\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u.test(ch)?2:1}return n};
  const redraw=()=>{onOutput(`\r\x1b[2KYou> ${line}`);const tail=width([...line].slice(cursor).join(''));if(tail)onOutput(`\x1b[${tail}D`)};
  const replaceLine=value=>{line=value;cursor=[...line].length;redraw()};
  const prompt=()=>{if(closed)return;line='';cursor=0;historyIndex=history.length;draft='';onOutput('\r\nYou> ')};
  const insert=value=>{const chars=[...line],added=[...value];chars.splice(cursor,0,...added);line=chars.join('');cursor+=added.length;redraw()};
  const submit=()=>{const value=line;onOutput('\r\n');if(value.trim()){history.push(value);if(history.length>100)history.shift()}line='';cursor=0;historyIndex=history.length;draft='';onLine?.(value)};
  const wordLeft=()=>{const chars=[...line];while(cursor>0&&/\s/u.test(chars[cursor-1]))cursor--;while(cursor>0&&!/\s/u.test(chars[cursor-1]))cursor--;redraw()};
  const wordRight=()=>{const chars=[...line];while(cursor<chars.length&&/\s/u.test(chars[cursor]))cursor++;while(cursor<chars.length&&!/\s/u.test(chars[cursor]))cursor++;redraw()};
  const key=(name,modifier='')=>{const chars=[...line];switch(name){case'left':if(modifier==='ctrl')wordLeft();else if(cursor){cursor--;redraw()}break;case'right':if(modifier==='ctrl')wordRight();else if(cursor<chars.length){cursor++;redraw()}break;case'home':cursor=0;redraw();break;case'end':cursor=chars.length;redraw();break;case'backspace':if(cursor){chars.splice(--cursor,1);line=chars.join('');redraw()}break;case'delete':if(cursor<chars.length){chars.splice(cursor,1);line=chars.join('');redraw()}break;case'up':if(history.length&&historyIndex>0){if(historyIndex===history.length)draft=line;historyIndex--;replaceLine(history[historyIndex])}break;case'down':if(historyIndex<history.length){historyIndex++;replaceLine(historyIndex===history.length?draft:history[historyIndex])}break;case'ctrl-a':cursor=0;redraw();break;case'ctrl-e':cursor=chars.length;redraw();break;case'ctrl-u':line=chars.slice(cursor).join('');cursor=0;redraw();break;case'ctrl-k':line=chars.slice(0,cursor).join('');redraw();break;case'ctrl-w':{let start=cursor;while(start>0&&/\s/u.test(chars[start-1]))start--;while(start>0&&!/\s/u.test(chars[start-1]))start--;chars.splice(start,cursor-start);line=chars.join('');cursor=start;redraw()}break;case'ctrl-d':if(cursor<chars.length){chars.splice(cursor,1);line=chars.join('');redraw()}break;case'escape':line='';cursor=0;redraw();break;case'enter':submit();break;case'ctrl-c':line='';cursor=0;redraw();onInterrupt?.();break;default:break}};
  const sequences={'\x1b[D':['left'],'\x1b[C':['right'],'\x1b[A':['up'],'\x1b[B':['down'],'\x1b[H':['home'],'\x1b[F':['end'],'\x1b[1~':['home'],'\x1b[4~':['end'],'\x1b[7~':['home'],'\x1b[8~':['end'],'\x1b[3~':['delete'],'\x1b[1;5D':['left','ctrl'],'\x1b[1;5C':['right','ctrl']};
  const known=Object.keys(sequences);
  const write=data=>{if(closed)return;pending+=String(data);while(pending){if(swallowNextLf){swallowNextLf=false;if(pending[0]==='\n'){pending=pending.slice(1);continue}}if(pending[0]==='\x1b'){const complete=known.find(seq=>pending.startsWith(seq));if(complete){key(...sequences[complete]);pending=pending.slice(complete.length);continue}if(known.some(seq=>seq.startsWith(pending)))break;const match=pending.match(/^\x1b\[[0-9;?]*[ -/]*[@-~]/);if(match){pending=pending.slice(match[0].length);continue}if(pending.length===1)break;pending=pending.slice(1);continue}const cp=pending.codePointAt(0),ch=String.fromCodePoint(cp),size=ch.length;pending=pending.slice(size);if(ch==='\r'||ch==='\n'){if(ch==='\r')swallowNextLf=true;key('enter')}else if(cp===0x7f||cp===0x08)key('backspace');else if(cp===0x01)key('ctrl-a');else if(cp===0x05)key('ctrl-e');else if(cp===0x15)key('ctrl-u');else if(cp===0x0b)key('ctrl-k');else if(cp===0x17)key('ctrl-w');else if(cp===0x04)key('ctrl-d');else if(cp===0x03)key('ctrl-c');else if(cp>=0x20&&cp!==0x7f)insert(ch)}};
  return {prompt,write,close:()=>{closed=true;pending=''}};
}

class CodexThread{
  constructor({cwd,threadId,onOutput,onExit,onRestore,skillRules=SKILL_RULES}){
    this.cwd=cwd;this.threadId=threadId;this.onOutput=onOutput;this.onExit=onExit;this.onRestore=onRestore;this.skillRules=skillRules;this.pending=new Map();this.nextId=1;this.buffer='';this.promptVisible=false;this.closed=false;this.activeTurn=false;this.queued=[];this.turnStartedAt=0;this.planSignature='';
    this.lineEditor=createTerminalLineEditor({onOutput:text=>this._writeOutput(text),onLine:line=>{this.promptVisible=false;if(line.trim())this.queued.push(line);this._drain();if(!line.trim()&&!this.activeTurn)this.showPrompt()},onInterrupt:()=>{this._writeOutput('\r\n^C\r\n');this.promptVisible=false;this.showPrompt()}});
    this.child=spawn(process.env.ComSpec||'cmd.exe',['/d','/s','/c','codex.cmd app-server'],{cwd,env:codexEnv(),windowsHide:true,stdio:['pipe','pipe','pipe']});
    this.child.stdout.on('data',data=>this._read(data));
    this.child.stderr.on('data',data=>this._writeOutput(data.toString()));
    this.child.on('error',error=>this._fail(error));
    this.child.on('exit',(code,signal)=>{
      for(const waiter of this.pending.values()){clearTimeout(waiter.timer);waiter.reject(new Error('Codex 服务已退出，请检查 Codex CLI 是否可用。'))}
      this.pending.clear();
      if(!this.closed)this.onExit?.(code,signal);
    });
  }
  _writeOutput(text){if(text)this.onOutput?.(text)}
  _reportPlan(plan){
    const steps=(Array.isArray(plan)?plan:[]).slice(0,12).map(x=>({status:x.status,step:String(x.step||'').replace(/[\r\n\x00-\x1f\x7f]+/g,' ').slice(0,240)})).filter(x=>x.step);
    const signature=JSON.stringify(steps);if(!steps.length||signature===this.planSignature)return;this.planSignature=signature;
    const marker={completed:'[x]',inProgress:'[>]',pending:'[ ]'};this._writeOutput('\r\n计划进度：\r\n'+steps.map(x=>`${marker[x.status]||'[ ]'} ${x.step}`).join('\r\n')+'\r\n');
  }
  _reportActivity(item,completed=false){
    if(!item)return;const labels={commandExecution:'终端命令',fileChange:'文件修改',webSearch:'网络搜索',mcpToolCall:'MCP 工具',dynamicToolCall:'工具调用',imageGeneration:'图像生成'};const label=labels[item.type];if(!label)return;
    let detail='';if(item.type==='fileChange'){const paths=(item.changes||[]).map(x=>String(x.path||'')).filter(Boolean).slice(0,5);if(paths.length)detail='：'+paths.join('、')}
    this._writeOutput(`\r\n[${completed?'已完成':'正在执行'}] ${label}${detail}\r\n`);
  }
  _formatDuration(ms){const seconds=ms/1000;if(seconds<60)return seconds.toFixed(1)+' 秒';const minutes=Math.floor(seconds/60);return minutes+' 分 '+(seconds-minutes*60).toFixed(1)+' 秒'}
  _fail(error){this._writeOutput(`\r\n[Codex 连接错误] ${error.message}\r\n`);this.onExit?.(1,null)}
  _read(data){
    this.buffer+=data.toString('utf8');
    for(;;){const end=this.buffer.indexOf('\n');if(end<0)return;const line=this.buffer.slice(0,end).trim();this.buffer=this.buffer.slice(end+1);if(!line)continue;let message;try{message=JSON.parse(line)}catch{this._writeOutput(line+'\r\n');continue}
      if(message.id!==undefined){const waiter=this.pending.get(message.id);if(waiter){this.pending.delete(message.id);clearTimeout(waiter.timer);message.error?waiter.reject(new Error(message.error.message||'Codex 请求失败')):waiter.resolve(message.result)}continue}
      const params=message.params||{};
      if(message.method==='item/agentMessage/delta'&&params.threadId===this.threadId)this._writeOutput(params.delta||'');
      else if(message.method==='turn/plan/updated'&&params.threadId===this.threadId)this._reportPlan(params.plan);
      else if(message.method==='item/started'&&params.threadId===this.threadId)this._reportActivity(params.item,false);
      else if(message.method==='item/completed'&&params.threadId===this.threadId)this._reportActivity(params.item,true);
      else if(message.method==='turn/completed'&&params.threadId===this.threadId){const elapsed=this.turnStartedAt?Date.now()-this.turnStartedAt:0;this.activeTurn=false;this.turnStartedAt=0;this.planSignature='';this._writeOutput(`\r\n回复耗时：${this._formatDuration(elapsed)}\r\n`);if(this.queued.length)this._drain();else this.showPrompt()}
      else if(message.method==='error'&&params.threadId===this.threadId)this._writeOutput(`\r\n[Codex 错误] ${params.error?.message||'请求失败'}\r\n`)
    }
  }
  request(method,params,timeout=30000){
    if(this.closed||!this.child.stdin.writable)return Promise.reject(new Error('Codex 进程已关闭'));
    const id=this.nextId++;
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(`${method} 超时`))},timeout);this.pending.set(id,{resolve,reject,timer});this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',error=>{if(error){clearTimeout(timer);this.pending.delete(id);reject(error)}})})
  }
  async connect(){
    await this.request('initialize',{clientInfo:{name:'terminal-workbench',version:require('./package.json').version},capabilities:{}});
    this.child.stdin.write('{"jsonrpc":"2.0","method":"initialized","params":{}}\n');
  }
  async initialize(){
    await this.connect();
    if(this.threadId){
      try{const resumed=await this.request('thread/resume',{threadId:this.threadId,cwd:this.cwd,developerInstructions:this.skillRules});this.onRestore?.(resumed.thread?.turns||[])}
      catch(error){if(/already has an active writer/i.test(error.message))throw new Error("Codex app-server 仍持有此会话的写锁。关闭终端窗口不一定会退出后台 Codex 服务；请确认没有其他 Codex 客户端正在使用该会话，然后重试。");if(!/no rollout found|thread.*not found/i.test(error.message))throw error;this.threadId=null}
    }
    if(!this.threadId){const result=await this.request('thread/start',{cwd:this.cwd,ephemeral:false,developerInstructions:this.skillRules});this.threadId=result.thread.id}
    return this.threadId
  }
  async setName(name){await this.request('thread/name/set',{threadId:this.threadId,name:String(name||'').slice(0,120)}).catch(error=>{if(!/method not found|unknown method/i.test(error.message))throw error})}
  showPrompt(){if(this.closed||this.promptVisible||this.activeTurn)return;this.promptVisible=true;this.lineEditor.prompt()}
  write(data){if(!this.closed)this.lineEditor.write(data)}
  async _drain(){
    if(this.activeTurn||this.closed||!this.queued.length)return;
    const prompt=this.queued.shift();this.activeTurn=true;this.turnStartedAt=Date.now();this.planSignature='';this._writeOutput('Codex 正在处理…\r\n');
    try{await this.request('turn/start',{threadId:this.threadId,cwd:this.cwd,input:[{type:'text',text:prompt}]})}
    catch(error){this.activeTurn=false;this._writeOutput(`\r\n[Codex request failed] ${error.message}\r\n`);if(this.queued.length)this._drain();else this.showPrompt()}
  }
  close(){if(this.closePromise)return this.closePromise;this.closed=true;this.lineEditor.close();for(const waiter of this.pending.values()){clearTimeout(waiter.timer);waiter.reject(new Error('Codex 进程已关闭'))}this.pending.clear();this.closePromise=terminateProcessTree(this.child);return this.closePromise}
}

async function openCodex({threadId,name,cwd,onOutput,onExit,onRestore,onSessionId,skillRules=SKILL_RULES}){
  const thread=new CodexThread({cwd,threadId,onOutput,onExit,onRestore,skillRules});
  try{const id=await thread.initialize();thread.threadId=id;if(id!==threadId)await onSessionId(id);await thread.setName(name);return thread}catch(error){await thread.close();throw error}
}

async function deleteCodex(threadId){
  if(typeof threadId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(threadId))throw new Error('Codex 会话 ID 无效，已保留配置。');
  // Only initialize the transport. Resuming the target here would take its write lock.
  const client=new CodexThread({cwd:os.homedir()});
  try{
    await client.connect();
    for(let attempt=0;;attempt++){
      try{
        await client.request('thread/delete',{threadId});
        return;
      }catch(error){
        const message=error.message;
        if(/no rollout found for thread id|thread not found/i.test(message))throw Error('Codex 未找到原始对话。请检查当前 Codex 用户目录。');
        if(/method not found|unknown method|unsupported method/i.test(message))throw Error('当前 Codex CLI 不支持删除会话，请升级 Codex CLI。');
        if(!/active writer|already.*active|thread-store conflict|sharing violation|os error 32/i.test(message))throw error;
        if(attempt===5)throw Error('此对话仍被其他 Codex 进程占用。请关闭正在使用它的窗口后重试。');
        await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
      }
    }
  }finally{await client.close()}
}
async function deleteClaude(sessionId,root=path.join(os.homedir(),'.claude','projects')){
  if(typeof sessionId!=='string'||!/^[0-9a-f-]{36}$/i.test(sessionId))throw new Error('Claude 会话 ID 无效；已保留本应用会话配置');
  let removed=0;
  if(!fs.existsSync(root))return {removed};
  for(const entry of await fs.promises.readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory())continue;
    const project=path.join(root,entry.name),transcript=path.join(project,`${sessionId}.jsonl`);
    try{const stat=await fs.promises.lstat(transcript);if(!stat.isFile()||stat.isSymbolicLink())continue;await fs.promises.unlink(transcript);removed++}catch(error){if(error.code!=='ENOENT')throw error}
    const sidecar=path.join(project,sessionId);
    try{const stat=await fs.promises.lstat(sidecar);if(stat.isDirectory()&&!stat.isSymbolicLink()){await fs.promises.rm(sidecar,{recursive:true,force:false});removed++}}catch(error){if(error.code!=='ENOENT')throw error}
  }
  return {removed};
}

module.exports={openCodex,deleteCodex,deleteClaude,SKILL_RULES,createTerminalLineEditor,terminateProcessTree,writeCodexProfile,deleteCodexProfile};
