(function(){
  const $transfer=id=>document.getElementById('tftp-transfer-'+id);
  const button=document.createElement('button');
  button.id='tftp-transfer-open';button.type='button';button.className='header-tool';button.textContent='TFTP 文件传输';
  document.getElementById('ai-connect').before(button);
  const dialog=document.createElement('dialog');dialog.id='tftp-transfer-dialog';dialog.setAttribute('data-no-focus-recovery','');
  dialog.innerHTML=`<h3>TFTP 文件传输</h3>
  <div class="transfer-scroll">
    <div id="tftp-service"></div>
    <div class="transfer-tabs">
      <button id="tftp-transfer-task" type="button" aria-controls="tftp-transfer-form">传输任务</button>
      <button id="tftp-transfer-files" type="button" aria-controls="firmware-page">目录管理</button>
      <span id="tftp-transfer-target" class="muted"></span>
    </div>
    <div id="firmware-page" class="firmware-page" hidden></div>
    <div id="tftp-transfer-form">
      <details id="tftp-transfer-presets"><summary>快捷配置</summary><div class="quick-text-row"><select id="tftp-transfer-preset"><option value="">选择快捷配置</option></select><button id="tftp-transfer-apply-preset" type="button">应用</button><button id="tftp-transfer-delete-preset" type="button">删除</button></div><div class="quick-text-row"><input id="tftp-transfer-preset-name" maxlength="120" placeholder="快捷配置名称"><button id="tftp-transfer-save-preset" type="button">保存当前配置</button></div></details>
<div class="transfer-grid"><div><label for="tftp-transfer-direction">方向</label><select id="tftp-transfer-direction"><option value="send">电脑 → 设备</option><option value="receive">设备 → 电脑</option></select></div><div><label for="tftp-transfer-kind">传输内容</label><select id="tftp-transfer-kind"><option value="file">文件</option><option value="folders">文件夹（可多个）</option></select></div><div><label for="tftp-transfer-server">电脑 IPv4 地址</label><input id="tftp-transfer-server" list="tftp-transfer-addresses" placeholder="选择设备可访问的地址"><datalist id="tftp-transfer-addresses"></datalist></div></div>
<label id="tftp-transfer-source-label" for="tftp-transfer-source"></label><div class="quick-text-row"><input id="tftp-transfer-source"><textarea id="tftp-transfer-sources" rows="3" placeholder="每行一个文件夹路径" hidden></textarea><button id="tftp-transfer-source-browse" type="button">浏览</button></div>
<div class="transfer-grid destination"><div><label id="tftp-transfer-folder-label" for="tftp-transfer-folder"></label><div class="quick-text-row"><input id="tftp-transfer-folder"><button id="tftp-transfer-folder-browse" type="button">浏览</button></div></div><div><label id="tftp-transfer-name-label" for="tftp-transfer-name">目标文件名（可选）</label><input id="tftp-transfer-name" placeholder="留空时使用源文件名"></div></div>
<label for="tftp-transfer-command">设备命令（可编辑）</label><textarea id="tftp-transfer-command" rows="2" spellcheck="false"></textarea>
      <p class="muted" id="tftp-transfer-note">电脑文件须位于根目录内。文件夹将打包为 tar.gz。</p>
    </div>
  </div>
  <div class="transfer-footer"><span id="tftp-transfer-message" class="muted" role="status"></span>
    <button id="tftp-transfer-cancel" type="button">关闭</button>
    <button id="tftp-transfer-prepare" type="button">生成命令</button>
    <button id="tftp-transfer-send" class="primary" type="button">发送命令到会话</button>
  </div>`;
  const closeButton=document.createElement('button');closeButton.type='button';closeButton.className='dialog-close-top';closeButton.id='tftp-transfer-close';closeButton.textContent='×';closeButton.title='关闭';closeButton.setAttribute('aria-label','关闭');dialog.prepend(closeButton);
  document.body.append(dialog);let targetId=null,sessionKey=null,revision=0,transferConfig=null,saveTimer=null,saveQueue=Promise.resolve();
  const formFields=['direction','kind','server','source','sources','folder','name','command'];
  function snapshot(){return Object.fromEntries(formFields.map(field=>[field,$transfer(field).value]))}
  function persist(){if(!transferConfig)return Promise.resolve();clearTimeout(saveTimer);if(sessionKey)transferConfig.drafts[sessionKey]=snapshot();const data=JSON.parse(JSON.stringify(transferConfig));saveQueue=saveQueue.catch(()=>{}).then(()=>api.call('tftp-transfer-config-save',data));saveQueue.catch(error=>{if(dialog.open)$transfer('message').textContent='保存配置失败：'+error.message;else console.error('TFTP 配置保存失败:',error)});return saveQueue}
  function schedulePersist(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>persist(),300)}
  function renderPresets(selected=''){const select=$transfer('preset');select.replaceChildren(new Option('选择快捷配置',''),...transferConfig.presets.map(item=>new Option(item.name,item.name)));select.value=selected}
  function applyForm(form){$transfer('direction').value=form.direction;$transfer('kind').value=form.kind;directionChanged(false);for(const field of formFields)if(field!=='direction'&&field!=='kind')$transfer(field).value=form[field]||''}
  function directionChanged(reset=true){revision++;const sending=$transfer('direction').value==='send',folders=$transfer('kind').value==='folders';$transfer('source-label').textContent=folders?(sending?'电脑源文件夹（TFTP 目录内，每行一个）':'设备源文件夹（绝对路径，每行一个）'):(sending?'电脑源文件（TFTP 目录内）':'设备源文件路径');$transfer('source').placeholder=sending?'相对于 TFTP 目录的源文件':'例如 /tmp/firmware.bin';$transfer('source').hidden=folders;$transfer('sources').hidden=!folders;$transfer('folder-label').textContent=sending?'设备目标文件夹':'电脑目标文件夹（TFTP 目录内）';$transfer('folder').placeholder=sending?'例如 /tmp':'相对于 TFTP 目录；留空表示根目录';$transfer('source-browse').hidden=!sending;$transfer('folder-browse').hidden=sending;$transfer('name').hidden=folders&&sending;$transfer('name-label').hidden=folders&&sending;$transfer('name').placeholder=sending?'留空时使用源文件名':'留空时使用源文件名；自动添加时间戳';if(reset){$transfer('source').value='';$transfer('sources').value='';$transfer('folder').value='';$transfer('name').value='';$transfer('command').value=''}}
  function eligible(tab){return tab?.status==='connected'&&['ssh','telnet','serial'].includes(tab.type)}
  function showFiles(files){
    document.getElementById('firmware-page').hidden=!files;
    $transfer('form').hidden=files;
    $transfer('task').setAttribute('aria-pressed',String(!files));
    $transfer('files').setAttribute('aria-pressed',String(files));
    for(const id of ['prepare','send','message'])$transfer(id).hidden=files;
    if(files)server.files();
  }
  $transfer('files').onclick=()=>showFiles(true);
  $transfer('task').onclick=()=>showFiles(false);
  let running=false;
  const server=setupTftpServer((state,changed)=>{
    running=state.running;
    $transfer('prepare').disabled=!running;
    $transfer('send').disabled=!running||!eligible(tabs.get(targetId));
    const addresses=[...new Set(state.addresses)];
    $transfer('addresses').replaceChildren(...addresses.map(ip=>new Option(ip,ip)));
    if(!$transfer('server').value&&addresses.length===1)$transfer('server').value=addresses[0];
    if(changed){revision++;$transfer('command').value='';schedulePersist()}
    $transfer('message').textContent=state.running?'请在会话中确认传输结果。':'请先启动上方的 TFTP 服务。';
  });
  window.updateTftpTransferAction=()=>{
    if(!dialog.open)return;
    const tab=tabs.get(targetId),connected=eligible(tab);
    $transfer('send').disabled=!connected||!running;
    $transfer('target').textContent=connected?tab.name+' · '+tab.type.toUpperCase():'请先连接 SSH、Telnet 或串口会话';
  };
  button.onclick=async()=>{
    button.disabled=true;
    try{
      await saveQueue.catch(()=>{});
      transferConfig=await api.call('tftp-transfer-config-get');
      const tab=tabs.get(active);
      targetId=eligible(tab)?tab.id:null;sessionKey=targetId?tab.sessionId:null;
      const saved=sessionKey&&transferConfig.drafts[sessionKey];
      if(saved)applyForm(saved);
      else{$transfer('direction').value='send';$transfer('kind').value='file';directionChanged();$transfer('server').value=''}
      renderPresets();$transfer('preset-name').value='';$transfer('presets').open=false;
      await server.open();showFiles(!targetId);
      dialog.showModal();dialog.querySelector('.transfer-scroll').scrollTop=0;
      window.updateTftpTransferAction();
    }catch(error){showNotice('读取 TFTP 配置失败：'+error.message)}finally{button.disabled=false}
  };
  function dismiss(){
    dialog.close('cancel');
    void persist();
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
  closeButton.onclick=dismiss;
  $transfer('cancel').onclick=dismiss;
  $transfer('direction').onchange=()=>{directionChanged();schedulePersist()};$transfer('kind').onchange=()=>{directionChanged();schedulePersist()};
  for(const id of ['server','source','sources','folder','name'])$transfer(id).addEventListener('input',()=>{revision++;$transfer('command').value='';schedulePersist()});
  $transfer('command').addEventListener('input',()=>{revision++;schedulePersist()});
  $transfer('preset').onchange=()=>{$transfer('preset-name').value=$transfer('preset').value};
  $transfer('apply-preset').onclick=()=>{const selected=transferConfig.presets.find(item=>item.name===$transfer('preset').value);if(!selected){$transfer('message').textContent='请选择快捷配置';return}applyForm({...selected.form,command:''});schedulePersist();$transfer('message').textContent='已应用快捷配置，请重新生成命令。'};
  $transfer('save-preset').onclick=async()=>{const name=$transfer('preset-name').value.trim();if(!name){$transfer('message').textContent='请填写快捷配置名称';return}const form={...snapshot(),command:''},index=transferConfig.presets.findIndex(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase());if(index>=0)transferConfig.presets[index]={name,form};else transferConfig.presets.push({name,form});try{await persist();renderPresets(name);$transfer('message').textContent='快捷配置已保存。'}catch{}};
  $transfer('delete-preset').onclick=async()=>{const name=$transfer('preset').value;if(!name){$transfer('message').textContent='请选择要删除的快捷配置';return}transferConfig.presets=transferConfig.presets.filter(item=>item.name!==name);try{await persist();renderPresets();$transfer('preset-name').value='';$transfer('message').textContent='快捷配置已删除。'}catch{}};
  $transfer('source-browse').onclick=async()=>{try{const folders=$transfer('kind').value==='folders',result=await api.call(folders?'tftp-folder-pick':'tftp-file-pick',...(folders?[]:['send']));if(result!==null&&dialog.open&&$transfer('direction').value==='send'&&folders===($transfer('kind').value==='folders')){if(folders){const existing=$transfer('sources').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);$transfer('sources').value=[...new Set([...existing,...result])].join('\n')}else $transfer('source').value=result;revision++;$transfer('command').value='';schedulePersist()}}catch(error){$transfer('message').textContent=error.message}};
  $transfer('folder-browse').onclick=async()=>{try{const result=await api.call('tftp-choose-directory');if(result!==null&&dialog.open&&$transfer('direction').value==='receive'){$transfer('folder').value=result;revision++;$transfer('command').value='';schedulePersist()}}catch(error){$transfer('message').textContent=error.message}};
  function timestampName(name){const now=new Date(),pad=n=>String(n).padStart(2,'0'),stamp=now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate())+'_'+pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds()),lower=name.toLowerCase(),at=lower.endsWith('.tar.gz')?name.length-7:name.lastIndexOf('.');return (at>0?name.slice(0,at):name)+'_'+stamp+(at>0?name.slice(at):'')}
  $transfer('prepare').onclick=async()=>{const direction=$transfer('direction').value,kind=$transfer('kind').value,ip=$transfer('server').value.trim(),source=$transfer('source').value.trim(),sources=$transfer('sources').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),folder=$transfer('folder').value.trim(),name=$transfer('name').value.trim(),prepare=$transfer('prepare'),started=revision;prepare.disabled=true;try{if(!validCalibrationIp(ip))throw Error('请输入设备可访问的电脑 IPv4 地址');if(/[\r\n\x00-\x1f]/.test(folder))throw Error('请输入有效的目标文件夹');if(direction==='send'&&!folder)throw Error('请输入设备目标文件夹');if(name&&(/[\\/\x00-\x1f]/.test(name)||name==='.'||name==='..'))throw Error('目标文件名应为单个文件名');const state=await api.call('tftp-state');if(!state.running)throw Error('请先启动上方的 TFTP 服务');let remote,device,command,target;
    if(kind==='file'){if(!source||/[\r\n\x00-\x1f]/.test(source)||source.endsWith('/'))throw Error('请输入有效的源文件路径');const sourceName=source.replace(/\\/g,'/').split('/').pop();if(!sourceName||sourceName==='.'||sourceName==='..')throw Error('源文件路径必须包含文件名');const targetName=direction==='send'?(name||sourceName):timestampName(name||sourceName);if(direction==='send'){remote=await api.call('tftp-file-validate','send',source);device=folder.replace(/\/+$/,'')+'/'+targetName}else{remote=await api.call('tftp-file-validate','receive',folder?folder.replace(/[\\/]+$/,'')+'/'+targetName:targetName);device=source}command='tftp '+(direction==='send'?'-g':'-p')+' -r '+shellQuote(remote)+' -l '+shellQuote(device)+' '+ip;target=direction==='send'?device:remote}
    else{if(!sources.length||sources.length>100)throw Error('请输入 1 到 100 个源文件夹');const temp='/tmp/terminal-workbench-'+crypto.randomUUID()+'.tar.gz';if(direction==='send'){const packed=await api.call('tftp-folder-pack',sources);remote=packed.path;target=folder;command='tftp -g -r '+shellQuote(remote)+' -l '+shellQuote(temp)+' '+ip+' && tar -xzf '+shellQuote(temp)+' -C '+shellQuote(folder)+' && rm -f '+shellQuote(temp)}else{for(const item of sources)if(!item.startsWith('/')||item==='/'||item.split('/').some(x=>x==='..')||/[\x00-\x1f]/.test(item))throw Error('设备文件夹须使用不含 .. 的绝对路径，且不能选择根目录');let archiveName=name||'folders.tar.gz';if(!archiveName.toLowerCase().endsWith('.tar.gz'))archiveName+='.tar.gz';archiveName=timestampName(archiveName);remote=await api.call('tftp-file-validate','receive',folder?folder.replace(/[\\/]+$/,'')+'/'+archiveName:archiveName);target=remote;command='tar -czf '+shellQuote(temp)+' -C / '+sources.map(item=>shellQuote('.'+item.replace(/\/+$/,''))).join(' ')+' && tftp -p -r '+shellQuote(remote)+' -l '+shellQuote(temp)+' '+ip+' && rm -f '+shellQuote(temp)}}
    if(!dialog.open||revision!==started)return;$transfer('command').value=command;schedulePersist();$transfer('message').textContent='目标：'+target+'；请确认设备支持该 TFTP 和 tar 语法。'}catch(error){$transfer('message').textContent=error.message}finally{prepare.disabled=!running}};
  $transfer('send').onclick=async()=>{const tab=tabs.get(targetId),command=$transfer('command').value.trim(),message=$transfer('message'),send=$transfer('send');if(!eligible(tab)){message.textContent='目标会话已断开，请重新连接。';return}if(serialTransfers.get(targetId)?.status==='running'){message.textContent='串口文件传输正在进行，请先等待完成。';return}if(!command||/[\r\n\x00]/.test(command)){message.textContent='请先生成并检查单行设备命令。';return}send.disabled=true;try{await persist();cancelQuickRun(targetId);await api.call('tftp-send-command',targetId,command);dialog.close();selectTab(targetId);showNotice('TFTP 命令已发送，请查看设备会话输出确认传输结果。')}catch(error){message.textContent=error.message}finally{send.disabled=!running||!eligible(tabs.get(targetId))}};
})();
