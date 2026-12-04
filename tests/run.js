const {spawn}=require('child_process'),path=require('path');
const electron=require('electron');
async function run(file){return new Promise((resolve,reject)=>{console.log('\n--- '+file+' ---');const child=spawn(electron,[path.join(__dirname,file)],{stdio:'inherit',env:process.env});const timer=setTimeout(()=>{child.kill();reject(Error(file+' timed out'))},25000);child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('exit',(code,signal)=>{clearTimeout(timer);if(code===0)resolve();else reject(Error(file+' failed: '+(signal||code)))})})}
(async()=>{try{await run('config-and-session-ui.js');await run('reconnect.js');await run('quick-wait-and-fit.js')}catch(e){console.error(e.message);process.exitCode=1}})();
