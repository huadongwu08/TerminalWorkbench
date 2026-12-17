const {execFile}=require('child_process');
const fs=require('fs'),path=require('path');
const repo='huadongwu08/TerminalWorkbench';
const issues=`https://github.com/${repo}/issues`;

function github(args,payload){
  const executable=[process.env.ProgramFiles&&path.join(process.env.ProgramFiles,'GitHub CLI','gh.exe'),
    process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'Microsoft','WinGet','Links','gh.exe')]
    .find(file=>file&&fs.existsSync(file));
  if(!executable)return Promise.reject(new Error('GitHub CLI unavailable'));
  const env={...process.env,GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1',GH_HOST:'github.com'};
  return new Promise((resolve,reject)=>{
    const child=execFile(executable,['api','--hostname','github.com',...args],
      {env,windowsHide:true,timeout:payload?30000:8000,encoding:'utf8'},
      (error,out)=>error?reject(error):resolve(out.trim()));
    child.stdin.on('error',reject);
    child.stdin.end(payload?JSON.stringify(payload):undefined);
  });
}
function feedbackHandlers({dialog,shell,run=github}){
  let pending=false;
  async function account(){
    try{const name=await run(['user','--jq','.login']);return /^[a-zA-Z0-9-]+$/.test(name)?name:null}catch{return null}
  }
  async function open(number){
    if(number!==undefined&&(!Number.isSafeInteger(number)||number<1))throw Error('Invalid issue number');
    await shell.openExternal(number?`${issues}/${number}`:issues);
  }
  async function submit(win,request){
    if(pending)return {status:'busy'};
    const {title,body,lang,browser}=request||{};
    if(typeof title!=='string'||typeof body!=='string'||!title.trim()||!body.trim()||title.length>200||body.length>8000||/[\r\n\0]/.test(title)||body.includes('\0'))return {status:'invalid'};
    pending=true;
    const data={title:title.trim(),body:body.trim()};
    const en=lang==='en';
    try{
      const login=browser?null:await account();
      if(!login&&!browser)return {status:'offline'};
      const publish=en?'Publish issue':'公开提交';
      const web=en?'Continue in browser':'前往浏览器';
      const {response}=await dialog.showMessageBox(win,{type:'question',title:en?'Review public issue':'确认公开反馈',
        message:browser?`${web} · ${repo}`:`@${login} → ${repo}`,
        detail:[en?'Public on GitHub. Remove passwords, tokens and private information.':'问题将在 GitHub 公开。请移除密码、令牌和隐私信息。',data.title,data.body].join('\n\n'),
        buttons:[en?'Cancel':'取消',browser?web:publish],defaultId:0,cancelId:0,noLink:true});
      if(response!==1)return {status:'cancelled'};
      if(browser){
        const url=`${issues}/new?${new URLSearchParams(data)}`;
        if(url.length>1900)return {status:'long'};
        await shell.openExternal(url);return {status:'browser'};
      }
      if(await account()!==login)return {status:'offline'};
      const number=Number(await run([`repos/${repo}/issues`,'--method','POST','--input','-','--jq','.number'],data));
      return Number.isSafeInteger(number)&&number>0?{status:'created',number}:{status:'unknown'};
    }catch{return {status:browser?'webError':'unknown'}}finally{pending=false}
  }
  return {submit,open};
}
module.exports={feedbackHandlers};
