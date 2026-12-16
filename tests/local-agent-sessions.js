const assert=require('assert/strict');
const crypto=require('crypto');
const fs=require('fs');
const os=require('os');
const path=require('path');
const {deleteClaude,deleteCodex,SKILL_RULES,createTerminalLineEditor,writeCodexProfile,deleteCodexProfile}=require('../local-agent-sessions');

assert.match(SKILL_RULES,/Terminal Workbench/);
assert.match(SKILL_RULES,/TW means Terminal Workbench MCP/);
assert(require('../package.json').build.files.includes('terminal-workbench-session.skill.md'));
console.log('PASS app-specific session skill is loaded and included in packaged builds');

(async()=>{
  const originalCodexHome=process.env.CODEX_HOME;
  const profileHome=fs.mkdtempSync(path.join(os.tmpdir(),'tw-codex-profile-'));
  try{
    process.env.CODEX_HOME=profileHome;
    const profileId='tw-'+crypto.randomBytes(16).toString('hex');
    const profile=await writeCodexProfile(profileId,'Terminal Workbench test rules\nKeep this instruction.');
    const contents=fs.readFileSync(profile,'utf8');
    assert.match(contents,/^developer_instructions = /m);
    assert(contents.includes('Terminal Workbench test rules\\nKeep this instruction.'));
    assert.equal(await deleteCodexProfile(profileId),true);
    assert.equal(fs.existsSync(profile),false);
    assert.equal(await deleteCodexProfile(profileId),false);
    await assert.rejects(writeCodexProfile('../invalid','bad'),/profile ID is invalid/);
    console.log('PASS saved Codex profile stores session instructions and is removed with its session');
  }finally{
    if(originalCodexHome===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=originalCodexHome;
    fs.rmSync(profileHome,{recursive:true,force:true});
  }

  const inputLines=[];const editor=createTerminalLineEditor({onOutput:()=>{},onLine:line=>inputLines.push(line)});
  editor.prompt();editor.write('Heloo');editor.write('\x1b[D');editor.write('\x7f');editor.write('l\r');
  assert.equal(inputLines[0],'Hello','left arrow and backspace edit at the cursor');
  editor.prompt();editor.write('\x1b[A\r');
  assert.equal(inputLines[1],'Hello','up arrow restores the previous command');
  editor.prompt();editor.write('ac');editor.write('\x1b[H');editor.write('b');editor.write('\x1b[C');editor.write('\x1b[3~\r');
  assert.equal(inputLines[2],'ba','home, right arrow and delete edit the command line');
  editor.close();console.log('PASS Codex command editor supports cursor movement, deletion and command history');

  const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-agent-delete-'));
  try{
    const project=path.join(root,'project-a');fs.mkdirSync(project,{recursive:true});
    const target=crypto.randomUUID(),other=crypto.randomUUID();
    fs.writeFileSync(path.join(project,target+'.jsonl'),'target transcript');
    fs.writeFileSync(path.join(project,other+'.jsonl'),'unrelated transcript');
    fs.writeFileSync(path.join(project,'history.jsonl'),'shared history index');
    fs.mkdirSync(path.join(project,target));fs.writeFileSync(path.join(project,target,'tool-result.txt'),'target sidecar');

    const result=await deleteClaude(target,root);
    assert.equal(result.removed,2);
    assert.equal(fs.existsSync(path.join(project,target+'.jsonl')),false);
    assert.equal(fs.existsSync(path.join(project,target)),false);
    assert.equal(fs.readFileSync(path.join(project,other+'.jsonl'),'utf8'),'unrelated transcript');
    assert.equal(fs.readFileSync(path.join(project,'history.jsonl'),'utf8'),'shared history index');
    console.log('PASS Claude deletion removes only the UUID-bound conversation files');

    await assert.rejects(deleteClaude('../not-a-session',root),/Claude session ID|Claude/);
    await assert.rejects(deleteCodex('../not-a-session'),/Codex session ID|Codex/);
    if(process.platform==='win32'){
      const shim=path.join(root,'bin'),marker=path.join(root,'codex-delete-retried');fs.mkdirSync(shim);
      fs.writeFileSync(path.join(shim,'codex.cmd'),'@echo off\r\nnode "%~dp0mock.cjs"\r\n');
      fs.writeFileSync(path.join(shim,'mock.cjs'),`
        const fs=require('fs'),marker=${JSON.stringify(marker)};
        require('readline').createInterface({input:process.stdin}).on('line',line=>{
          const {id,method,params}=JSON.parse(line);
          if(id===undefined)return;
          const response={id,result:{}};
          if(method==='thread/delete'){
            if(!fs.existsSync(marker)){fs.writeFileSync(marker,params.threadId);response.error={message:'already has an active writer'}}
            else if(fs.readFileSync(marker,'utf8')!==params.threadId)response.error={message:'no rollout found for thread id'};
          }else if(method!=='initialize')response.error={message:'Unexpected method'};
          console.log(JSON.stringify(response));
        });`);
      const oldPath=process.env.PATH;process.env.PATH=shim+';'+oldPath;
      try{
        const id=crypto.randomUUID();await deleteCodex(id);assert.equal(fs.readFileSync(marker,'utf8'),id);
        await assert.rejects(deleteCodex(crypto.randomUUID()),/未找到原始对话/);
      }finally{process.env.PATH=oldPath}
      console.log('PASS Codex deletion retries a transient active-writer conflict');
    }
    console.log('PASS invalid session IDs are rejected before deleting files or contacting Codex');
  }finally{fs.rmSync(root,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1});
