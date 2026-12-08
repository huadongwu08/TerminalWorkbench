const fs=require('fs');

function createHostTrust({dialog,getWindow,hostsPath,onReject=()=>{}}){
  return async function trustHostKey(session,hash){
    const key=String(session.host)+':'+(Number(session.port)||22);
    let hosts={};
    try{hosts=JSON.parse(fs.readFileSync(hostsPath,'utf8'))}catch{}
    if(hosts[key]===hash)return true;

    const previous=hosts[key];
    const changed=typeof previous==='string'&&previous.length>0;
    const {response}=await dialog.showMessageBox(getWindow(),{
      type:'question',
      buttons:['拒绝连接',changed?'更新主机密钥并用密码登录':'信任主机并用密码登录'],
      defaultId:0,
      cancelId:0,
      message:changed?'SSH 服务器主机密钥已变化':'首次连接此 SSH 服务器',
      detail:(String(session.host)+':'+(Number(session.port)||22))+'\n'+
        (changed?'已保存的 SHA256: '+previous+'\n':'')+
        '当前服务器 SHA256: '+hash+'\n\n'+
        '继续后将更新本机的服务器信任记录，SSH 用户认证使用会话中保存的账号密码。'
    });
    if(response!==1){onReject(session,hash);return false}

    hosts[key]=hash;
    fs.mkdirSync(require('path').dirname(hostsPath),{recursive:true});
    fs.writeFileSync(hostsPath,JSON.stringify(hosts,null,2));
    return true;
  };
}

module.exports={createHostTrust};
