function setupTftpServer(onState){
  const byId=id=>document.getElementById(id),page=byId('firmware-page');
  byId('tftp-service').innerHTML=`<div class="firmware-server"><strong>本机 TFTP 服务</strong><span id="firmware-status" role="status"></span>
    <button id="firmware-start" class="primary" type="button">启动服务</button><button id="firmware-stop" type="button">停止服务</button></div>
    <div class="firmware-root"><label for="firmware-root">根目录</label><input id="firmware-root" readonly><button id="firmware-choose" type="button">更换目录</button><button id="firmware-explorer" type="button">打开目录</button></div>
    <p id="firmware-error" class="firmware-error" role="alert"></p>`;
  page.innerHTML=`<p id="firmware-addresses" class="muted"></p>
  <div class="firmware-nav"><button id="firmware-up" type="button">↑ 上一级</button><span id="firmware-location"></span><button id="firmware-new-folder" type="button">新建文件夹</button><button id="firmware-refresh" type="button">刷新</button></div>
  <form id="firmware-folder-form" class="firmware-folder-form" hidden><label for="firmware-folder-name">文件夹名称</label><input id="firmware-folder-name" maxlength="255" autocomplete="off" placeholder="输入文件夹名称"><button id="firmware-folder-create" class="primary" type="submit">创建</button><button id="firmware-folder-cancel" type="button">取消</button></form>
  <div class="firmware-list" id="firmware-list" aria-label="服务器目录文件"></div>
  <div class="firmware-selection"><span id="firmware-selected">未选择文件</span><button id="firmware-copy" type="button" disabled>复制文件路径</button></div>
  <p class="muted firmware-note">单击文件或文件夹选择，双击文件夹进入。内置 TFTP 支持最大 64 MB 文件，不会覆盖已有文件。</p>`;
  let relative='',selected='',state=null,loadGeneration=0;
  const fail=e=>{byId('firmware-error').textContent=e?.message||String(e)};
  function selection(value){selected=value;byId('firmware-selected').textContent=value?'已选：'+value:'未选择文件或文件夹';byId('firmware-copy').disabled=!value;for(const el of byId('firmware-list').children)el.classList.toggle('selected',!!value&&el.dataset.path===value)}
  let busy=false;
  function render(){
    const running=!!state?.running;
    byId('firmware-start').hidden=running;
    byId('firmware-stop').hidden=!running;
    byId('firmware-status').textContent=running?'运行中 · UDP 69':'已停止 · UDP 69';
    byId('firmware-status').classList.toggle('running',running);
    byId('firmware-choose').title=running?'请先停止服务再更换根目录':'';
    byId('firmware-choose').disabled=busy||running;
    byId('firmware-start').disabled=busy||!state;
    byId('firmware-stop').disabled=busy;
  }
  async function refreshState(){
    const result=await api.call('tftp-state');
    const changed=state&&state.directory!==result.directory;
    state=result;
    byId('firmware-root').value=state.directory;
    byId('firmware-root').title=state.directory;
    byId('firmware-addresses').textContent='本机 IPv4：'+(state.addresses.join('、')||'无');
    if(changed){relative='';loadGeneration++;selection('');byId('firmware-list').replaceChildren();byId('firmware-folder-form').hidden=true}
    render();onState(state,changed);
  }
  async function changeService(action){
    if(busy)return;
    busy=true;render();byId('firmware-error').textContent='';
    try{await action();await refreshState();if(!page.hidden)await browse(relative)}
    catch(e){try{await refreshState()}catch{}fail(e)}finally{busy=false;render()}
  }
  async function browse(location){const generation=++loadGeneration;byId('firmware-error').textContent='';try{const data=await api.call('tftp-list-directory',location);if(generation!==loadGeneration)return;relative=data.relative;byId('firmware-root').value=data.directory;byId('firmware-location').textContent='/'+relative;byId('firmware-up').disabled=!relative;selection('');const list=byId('firmware-list');list.replaceChildren();if(!data.items.length){const empty=document.createElement('div');empty.className='firmware-empty';empty.textContent='此文件夹为空';list.append(empty);return}for(const item of data.items){const row=document.createElement('button');row.type='button';row.className='firmware-row';const itemPath=[relative,item.name].filter(Boolean).join('/');row.dataset.path=itemPath;const icon=document.createElement('span');icon.className='firmware-file-icon';icon.textContent=item.directory?'📁':'📄';const name=document.createElement('span');name.className='firmware-file-name';name.textContent=item.name;const size=document.createElement('span');size.className='firmware-file-size';size.textContent=item.directory?'文件夹':formatSize(item.size);row.append(icon,name,size);row.onclick=()=>selection(itemPath,item.directory?'directory':'file');row.ondblclick=()=>{if(item.directory)browse(itemPath)};list.append(row)}}catch(e){if(generation===loadGeneration)fail(e)}}
  function formatSize(bytes){if(bytes<1024)return bytes+' B';if(bytes<1048576)return (bytes/1024).toFixed(1)+' KB';return (bytes/1048576).toFixed(1)+' MB'}
  byId('firmware-up').onclick=()=>browse(relative.split('/').slice(0,-1).join('/'));
  byId('firmware-refresh').onclick=()=>browse(relative);
  byId('firmware-new-folder').onclick=()=>{byId('firmware-error').textContent='';byId('firmware-folder-name').value='';byId('firmware-folder-form').hidden=false;byId('firmware-folder-name').focus()};
  byId('firmware-folder-name').onkeydown=e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.preventDefault()};
  byId('firmware-folder-cancel').onclick=()=>{byId('firmware-folder-form').hidden=true;byId('firmware-new-folder').focus()};
  byId('firmware-folder-form').onsubmit=async e=>{e.preventDefault();if(e.isComposing)return;const name=byId('firmware-folder-name').value,parent=relative,root=byId('firmware-root').value,button=byId('firmware-folder-create');button.disabled=true;byId('firmware-error').textContent='';try{const created=await api.call('tftp-create-directory',parent,name);byId('firmware-folder-form').hidden=true;if(!page.hidden&&relative===parent&&byId('firmware-root').value===root){await browse(parent);selection(created.relative,'directory')}}catch(error){fail(error)}finally{button.disabled=false}};
  byId('firmware-choose').onclick=()=>changeService(async()=>{
    const dir=await api.call('tftp-choose-directory',relative);
    if(dir)await api.call('tftp-set-directory',dir);
  });
  byId('firmware-explorer').onclick=async()=>{try{await api.call('tftp-open-directory')}catch(e){fail(e)}};
  byId('firmware-start').onclick=()=>changeService(()=>api.call('tftp-start',state.directory));
  byId('firmware-stop').onclick=()=>changeService(()=>api.call('tftp-stop'));
  byId('firmware-copy').onclick=async()=>{try{if(!selected)return;await api.call('copy-text',selected);byId('firmware-copy').textContent='已复制';setTimeout(()=>{byId('firmware-copy').textContent='复制文件路径'},1200)}catch(e){fail(e)}};
  return {
    async open(){relative='';byId('firmware-folder-form').hidden=true;byId('firmware-error').textContent='';await refreshState()},
    files:()=>browse(relative)
  };
}
