// Keep the original built-in text for live switching without reloading sessions.
(() => {
  const english = window.twEnglish;
  const selector = document.getElementById('ui-language');
  const originals = new WeakMap();
  const attributes = ['title', 'placeholder', 'aria-label'];
  const excluded = 'script,style,code:not(#reverse-ai-mcp-config),textarea,.terminal-pane,.xterm,.tab-title,#sessions .item,.quick-run,.firmware-file-name,#firmware-location,.search-result-jump span:last-child,#pre-input-preset option:not([value=""]),#tftp-transfer-preset option:not([value=""]),#ui-language,#agent-target';
  let lang = 'zh-CN';
  try { if (localStorage.getItem('tw.language') === 'en') lang = 'en'; } catch {}

  function translate(text) {
    if (Object.hasOwn(english, text)) return english[text];
    const results=text.match(/^找到 (\d+) 行（当前终端缓冲区）$/);
    if(results)return results[1]+' matching lines in the terminal buffer';
    if (/^\d+ 个步骤$/.test(text)) return text.replace(' 个步骤',' steps');
    if (/^删除快捷输入“.*”？$/.test(text)) return text.replace('删除快捷输入','Delete quick input ').replace(/？$/,'?');
    if (text.startsWith('Codex 删除失败。')) return text.replace('Codex 删除失败。','Codex could not delete this conversation. ').replace(/Codex 未找到原始对话。请检查当前 Codex 用户目录。|此对话仍被其他 Codex 进程占用。请关闭正在使用它的窗口后重试。/g,key=>english[key])
      .replace('是否仅从 TW 列表移除“','Remove “').replace('”？此操作不会再次删除 Codex 原始对话。取消将保留 TW 配置。','” from TW only? This will not retry deletion in Codex. Cancel to keep the TW entry.');
    const prefix=text.match(/^(.+?：)/)?.[1];
    if (prefix && Object.hasOwn(english,prefix)) return english[prefix]+text.slice(prefix.length).replace('；请确认设备支持该 TFTP 和 tar 语法。',english['；请确认设备支持该 TFTP 和 tar 语法。']);
    return text;
  }
  function update(node,attr) {
    const current=attr?node.getAttribute(attr):node.data;
    if(!current||!/[\u4e00-\u9fff]/.test(current)&&!originals.has(node))return;
    const records=originals.get(node);
    const last=records?.[attr];
    const source=last?.output===current?last.source:current;
    const key=source.trim();
    const output=lang==='en'&&key?source.replace(key,()=>translate(key)):source;
    if(output===current)return;
    const memo=records||{};
    memo[attr]={source,output};originals.set(node,memo);
    if(attr)node.setAttribute(attr,output);else node.data=output;
  }
  function render(node) {
    if(node.nodeType===Node.TEXT_NODE){update(node,'');return}
    if(node.nodeType!==Node.ELEMENT_NODE)return;
    for(const attr of attributes)if(node.hasAttribute(attr))update(node,attr);
    if(node.id==='reverse-ai-mcp-config'&&node.textContent.startsWith('{'))return;
    if(node.matches(excluded)||node.id==='status'&&typeof active!=='undefined'&&active)return;

    for(const child of node.childNodes)render(child);
  }
  const observer=new MutationObserver(changes=>{
    for(const change of changes){
      const parent=change.target.nodeType===Node.TEXT_NODE?change.target.parentElement:change.target;
      if(!parent?.isConnected||parent.closest('.terminal-pane,.xterm'))continue;
      if(change.type==='attributes'){update(parent,change.attributeName);continue}
      if(parent.id==='reverse-ai-mcp-config'&&parent.textContent.startsWith('{'))continue;
      if(parent.closest(excluded)||parent.id==='status'&&active)continue;
      if(change.type==='characterData')render(change.target);
      else for(const node of change.addedNodes)if(node.isConnected)render(node);
    }
  });
  function apply(){
    observer.disconnect();
    document.documentElement.lang=lang;
    selector.value=lang;
    render(document.body);
    if(lang==='en')observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attributes});
    window.requestAnimationFrame(()=>scheduleTerminalFit());
  }
  selector.addEventListener('change',()=>{
    lang=selector.value;
    try {localStorage.setItem('tw.language',lang)}catch{}
    apply();
  });
  apply();
})();
