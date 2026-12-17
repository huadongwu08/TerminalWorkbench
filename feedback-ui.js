(() => {
  const byId=id=>document.getElementById(id);
  const section=document.createElement('section');
  section.className='settings-section';
  section.innerHTML=`<h4>问题反馈</h4><p class="muted">在 GitHub 上报告问题、提出建议或查看进度。</p>
    <div class="toolbar"><button id="feedback-open" type="button">提交问题</button><button id="feedback-list" type="button">查看问题列表 ↗</button></div>`;
  byId('settings-dialog').append(section);
  const dialog=document.createElement('dialog');
  dialog.id='feedback-dialog';
  dialog.setAttribute('aria-labelledby','feedback-heading');
  dialog.innerHTML=`<h3 id="feedback-heading">问题反馈</h3>
    <p class="muted">GitHub · huadongwu08/TerminalWorkbench</p>
    <form id="feedback-form">
      <label for="feedback-title">问题标题</label>
      <input id="feedback-title" maxlength="200" required placeholder="简要描述遇到的问题或建议">
      <label for="feedback-body">详细描述</label>
      <textarea id="feedback-body" rows="7" maxlength="8000" required placeholder="请说明操作步骤、实际结果和预期结果。"></textarea>
      <p class="feedback-warning">内容将公开。请移除密码、令牌和隐私信息。不会自动上传日志或配置。</p>
      <p class="muted">直接提交需要已登录的 GitHub CLI，也可以在浏览器中完成提交。</p>
      <p id="feedback-status" role="status"></p>
      <div class="toolbar"><button id="feedback-result" type="button" hidden></button>
        <button id="feedback-browser" type="button">在浏览器中填写 ↗</button>
        <button id="feedback-submit" class="primary" type="submit">预览并提交</button></div>
    </form>`;
  document.body.append(dialog);
  const form=byId('feedback-form'),status=byId('feedback-status'),result=byId('feedback-result');
  const labels={
    busy:'正在提交，请稍候。',invalid:'请输入标题和详细描述。',
    offline:'未检测到已登录的 GitHub CLI。请使用浏览器提交。',
    browser:'已打开 GitHub，请在网页中确认提交。',
    long:'内容太长，无法通过网址填写。请缩短描述或使用 GitHub CLI。',
    webError:'无法打开浏览器，请检查默认浏览器设置。',
    unknown:'未能确认提交结果。请先查看问题列表，避免重复提交。',
    created:'问题已提交，点击编号查看。',cancelled:''
  };
  let busy=false;
  async function open(number){
    try{await api.call('feedback-open',number)}catch{showNotice(labels.webError)}
  }
  byId('feedback-open').onclick=()=>dialog.showModal();
  byId('feedback-list').onclick=()=>open();
  result.onclick=()=>open(Number(result.dataset.number));
  form.oninput=()=>{status.textContent='';result.hidden=true};
  async function submit(browser){
    if(busy||!form.reportValidity())return;
    busy=true;
    result.hidden=true;
    const controls=[...form.elements];
    for(const control of controls)control.disabled=true;
    status.textContent=browser?'正在准备…':'正在检查 GitHub 账号…';
    try{
      const reply=await api.call('feedback-submit',{title:byId('feedback-title').value,body:byId('feedback-body').value,lang:document.documentElement.lang,browser});
      status.textContent=labels[reply.status]??labels.unknown;
      if(reply.status==='created'){
        form.reset();result.dataset.number=reply.number;
        result.textContent='#'+reply.number+' ↗';result.hidden=false;
      }
    }catch{status.textContent=labels.unknown}
    finally{busy=false;for(const control of controls)control.disabled=false}
  }
  form.onsubmit=event=>{event.preventDefault();submit(false)};
  byId('feedback-browser').onclick=()=>submit(true);
})();
