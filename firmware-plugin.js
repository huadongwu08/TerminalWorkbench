(()=>{
  const byId=id=>document.getElementById(id), catalog=byId('plugin-catalog'),dialog=byId('plugins-dialog');
  const card=document.createElement('button');card.type='button';card.id='firmware-plugin-card';card.className='plugin-card';
  card.innerHTML='<span class="plugin-card-icon" aria-hidden="true">↑</span><span class="plugin-card-copy"><strong>TFTP 服务器配置</strong><small>管理服务器目录、文件及服务状态</small></span><span class="plugin-card-arrow">打开 →</span>';
  catalog.append(card);
  const page=document.createElement('section');page.id='firmware-page';page.className='firmware-page';page.hidden=true;
  page.innerHTML=`<div class="plugin-back-row"><button id="firmware-back" type="button">← 插件列表</button><span>TFTP 服务器</span></div>
  <div class="firmware-heading"><h3>TFTP 服务器配置</h3><p>选择服务器目录并浏览文件。</p></div>
  <label for="firmware-root">TFTP 服务器目录</label><div class="firmware-root"><input id="firmware-root" readonly><button id="firmware-choose" type="button">选择目录</button><button id="firmware-explorer" type="button">资源管理器</button></div>
  <div class="firmware-server"><button id="firmware-start" class="primary" type="button">启动 TFTP</button><button id="firmware-stop" type="button">停止 TFTP</button><span id="firmware-status" role="status"></span></div><p id="firmware-addresses" class="muted"></p>
  <div class="firmware-nav"><button id="firmware-up" type="button">↑ 上一级</button><span id="firmware-location"></span><button id="firmware-new-folder" type="button">新建文件夹</button><button id="firmware-refresh" type="button">刷新</button></div>
  <form id="firmware-folder-form" class="firmware-folder-form" hidden><label for="firmware-folder-name">文件夹名称</label><input id="firmware-folder-name" maxlength="255" autocomplete="off" placeholder="输入文件夹名称"><button id="firmware-folder-create" class="primary" type="submit">创建</button><button id="firmware-folder-cancel" type="button">取消</button></form>
  <div class="firmware-list" id="firmware-list" aria-label="服务器目录文件"></div>
  <div class="firmware-selection"><span id="firmware-selected">未选择文件</span><button id="firmware-copy" type="button" disabled>复制文件路径</button></div>
  <p class="muted firmware-note">单击文件或文件夹选择，双击文件夹进入。内置 TFTP 支持最大 64 MB 文件，不会覆盖已有文件。</p><p id="firmware-error" class="firmware-error" role="alert"></p>`;
  dialog.append(page);
  let relative='',selected='',state=null,loadGeneration=0;
  const fail=e=>{byId('firmware-error').textContent=e?.message||String(e)};
  function selection(value){selected=value;byId('firmware-selected').textContent=value?'已选：'+value:'未选择文件或文件夹';byId('firmware-copy').disabled=!value;for(const el of byId('firmware-list').children)el.classList.toggle('selected',!!value&&el.dataset.path===value)}
  async function refreshState(){state=await api.call('tftp-state');byId('firmware-root').value=state.directory;byId('firmware-choose').disabled=state.running;byId('firmware-start').disabled=state.running;byId('firmware-stop').disabled=!state.running;byId('firmware-status').textContent=state.running?'运行中 · UDP 69':'未启动';byId('firmware-addresses').textContent='本机 IPv4：'+(state.addresses.join('、')||'无')}
  async function browse(location){const generation=++loadGeneration;byId('firmware-error').textContent='';try{const data=await api.call('tftp-list-directory',location);if(generation!==loadGeneration)return;relative=data.relative;byId('firmware-root').value=data.directory;byId('firmware-location').textContent='/'+relative;byId('firmware-up').disabled=!relative;selection('');const list=byId('firmware-list');list.replaceChildren();if(!data.items.length){const empty=document.createElement('div');empty.className='firmware-empty';empty.textContent='此文件夹为空';list.append(empty);return}for(const item of data.items){const row=document.createElement('button');row.type='button';row.className='firmware-row';const itemPath=[relative,item.name].filter(Boolean).join('/');row.dataset.path=itemPath;const icon=document.createElement('span');icon.className='firmware-file-icon';icon.textContent=item.directory?'📁':'📄';const name=document.createElement('span');name.className='firmware-file-name';name.textContent=item.name;const size=document.createElement('span');size.className='firmware-file-size';size.textContent=item.directory?'文件夹':formatSize(item.size);row.append(icon,name,size);row.onclick=()=>selection(itemPath,item.directory?'directory':'file');row.ondblclick=()=>{if(item.directory)browse(itemPath)};list.append(row)}}catch(e){if(generation===loadGeneration)fail(e)}}
  function formatSize(bytes){if(bytes<1024)return bytes+' B';if(bytes<1048576)return (bytes/1024).toFixed(1)+' KB';return (bytes/1048576).toFixed(1)+' MB'}
  card.onclick=async()=>{catalog.hidden=true;byId('reverse-tunnel-page').hidden=true;page.hidden=false;relative='';selection('');try{await refreshState();await browse('')}catch(e){fail(e)}};
  byId('firmware-back').onclick=()=>{page.hidden=true;catalog.hidden=false};
  byId('plugins-open').addEventListener('click',()=>{page.hidden=true});
  byId('firmware-up').onclick=()=>browse(relative.split('/').slice(0,-1).join('/'));
  byId('firmware-refresh').onclick=()=>browse(relative);
  byId('firmware-new-folder').onclick=()=>{byId('firmware-error').textContent='';byId('firmware-folder-name').value='';byId('firmware-folder-form').hidden=false;byId('firmware-folder-name').focus()};
  byId('firmware-folder-name').onkeydown=e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.preventDefault()};
  byId('firmware-folder-cancel').onclick=()=>{byId('firmware-folder-form').hidden=true;byId('firmware-new-folder').focus()};
  byId('firmware-folder-form').onsubmit=async e=>{e.preventDefault();if(e.isComposing)return;const name=byId('firmware-folder-name').value,parent=relative,root=byId('firmware-root').value,button=byId('firmware-folder-create');button.disabled=true;byId('firmware-error').textContent='';try{const created=await api.call('tftp-create-directory',parent,name);byId('firmware-folder-form').hidden=true;if(!page.hidden&&relative===parent&&byId('firmware-root').value===root){await browse(parent);selection(created.relative,'directory')}}catch(error){fail(error)}finally{button.disabled=false}};
  byId('firmware-choose').onclick=async()=>{try{const dir=await api.call('tftp-choose-directory',relative);if(!dir)return;await api.call('tftp-set-directory',dir);await refreshState();await browse('')}catch(e){fail(e)}};
  byId('firmware-explorer').onclick=async()=>{try{await api.call('tftp-open-directory')}catch(e){fail(e)}};
  byId('firmware-start').onclick=async()=>{try{byId('firmware-error').textContent='';await api.call('tftp-start',byId('firmware-root').value);await refreshState();await browse(relative)}catch(e){fail(e)}};
  byId('firmware-stop').onclick=async()=>{try{await api.call('tftp-stop');await refreshState()}catch(e){fail(e)}};
  byId('firmware-copy').onclick=async()=>{try{if(!selected)return;await api.call('copy-text',selected);byId('firmware-copy').textContent='已复制';setTimeout(()=>{byId('firmware-copy').textContent='复制文件路径'},1200)}catch(e){fail(e)}};
})();
