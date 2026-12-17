const assert=require('assert/strict');
const {feedbackHandlers}=require('../github-feedback');
(async()=>{
  const sent=[],opened=[];
  let response=0,login='tester',fail=false;
  const handler=feedbackHandlers({
    dialog:{showMessageBox:async(_,options)=>{assert.equal(options.defaultId,0);assert(options.detail.includes('example'));return {response}}},
    shell:{openExternal:async url=>opened.push(url)},
    run:async(args,data)=>{
      if(args[0]==='user')return login;
      assert.deepEqual(args,['repos/huadongwu08/TerminalWorkbench/issues','--method','POST','--input','-','--jq','.number']);
      sent.push(data);if(fail)throw Error('timeout');return '55';
    }
  });
  const data={title:'example & test',body:'中文\n#1? & --help',lang:'en',config:'private'};
  const submit=patch=>handler.submit(null,{...data,...patch});
  assert.equal((await submit({title:' '})).status,'invalid');
  assert.equal((await submit()).status,'cancelled');assert.equal(sent.length,0);
  response=1;
  const request=submit();assert.equal((await submit()).status,'busy');
  assert.deepEqual(await request,{status:'created',number:55});assert.deepEqual(sent,[{title:data.title,body:data.body}]);
  await handler.open(55);assert.equal(opened[0],'https://github.com/huadongwu08/TerminalWorkbench/issues/55');
  await assert.rejects(handler.open('example'));
  fail=true;assert.equal((await submit()).status,'unknown');assert.equal(sent.length,2);
  login='';assert.equal((await submit()).status,'offline');
  assert.equal((await submit({browser:true})).status,'browser');
  const url=new URL(opened[1]);assert.equal(url.searchParams.get('body'),data.body);assert.equal(url.searchParams.get('title'),data.title);
  assert.equal((await submit({browser:true,body:'x'.repeat(3000)})).status,'long');assert.equal(opened.length,2);
  console.log('PASS feedback confirmation, destination, duplicate guard, data minimization, timeout and browser fallback');
})().catch(e=>{console.error(e);process.exitCode=1});
