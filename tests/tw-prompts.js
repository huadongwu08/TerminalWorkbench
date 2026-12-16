const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2]||require.resolve('../renderer.js'),'utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const fields={'reverse-ssh-copy':{},'reverse-ai-copy':{dataset:{token:'mock'},closest:()=>({after(){}})},'reverse-ai-mcp-config':{textContent:JSON.stringify({type:'http',url:'http://localhost:12345/mcp'})},'reverse-ssh-command':{textContent:'sample'}};
const server=require('../ai-client-config').serverDefinition('example.exe','example.js');let text;
const ctx={document:{createElement:()=>({}),querySelector:()=>({append:b=>fields[b.id]=b})},$:id=>fields[id],updateTunnelPortPreview(){},setTimeout(){},clearTimeout(){},api:{call:async(k,v)=>{if(k==='ai-client-server-definition')return server;assert.equal(k,'copy-text');text=v}}};
vm.runInNewContext(section('function twSetupInstructions','function installLocalHttpConfig')+section('function reverseAiUsagePrompt',"$('reverse-tunnel-stop').onclick"),ctx);
(async()=>{await fields['reverse-ssh-copy'].onclick();assert.equal(text,'sample');for(const id of ['ai-copy-usage-prompt','reverse-ai-copy']){text='';await fields[id].onclick();for(const word of ['TW','Terminal Workbench MCP','持久配置','不要重复添加','新会话','重新读取配置','不要覆盖'])assert(text.includes(word),word);if(id==='reverse-ai-copy'){assert(text.includes('localhost:12345'));assert(!text.includes('example.exe'))}else{assert(text.includes(JSON.stringify({mcpServers:{'TW':server}},null,2)));assert(!text.includes('localhost:12345'))}console.log('PASS '+id)}})();
