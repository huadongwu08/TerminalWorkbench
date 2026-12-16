const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),{Terminal}=require('@xterm/xterm');
const src=fs.readFileSync(process.argv[2]||require.resolve('../renderer.js'),'utf8');
let keydown,modal=false,fits=0;
const make=()=>({term:new Terminal({fontSize:14}),pane:{hidden:false}});
const tabs=new Map([[1,make()],[2,make()]]);
const ctx={active:1,tabs,scheduleTerminalFit(){fits++},document:{querySelector:()=>modal,addEventListener(name,handler,capture){assert.equal(name,'keydown');assert.equal(capture,true);keydown=handler}}};
vm.runInNewContext(src.slice(src.indexOf('function handleTerminalFontShortcut'),src.indexOf('function fitActiveTerminal')),ctx);
function press(key,extra={},handled=true){let prevented=false,stopped=false;keydown({key,shiftKey:true,ctrlKey:true,preventDefault(){prevented=true},stopPropagation(){stopped=true},...extra});assert.equal(prevented,handled);assert.equal(stopped,handled)}
const size=id=>tabs.get(id).term.options.fontSize;
press('+');assert.equal(size(1),15);press('_');assert.equal(size(1),14);press('=',{code:'Equal'});press('-');assert.equal(size(1),14);assert.equal(fits,4);
press('+',{code:'NumpadAdd'});ctx.active=2;press('-',{code:'NumpadSubtract'});assert.equal(size(1),15);assert.equal(size(2),13);
for(let i=0;i<50;i++)press('+');assert.equal(size(2),40);for(let i=0;i<50;i++)press('_');assert.equal(size(2),8);assert.equal(fits,65);
press('c',{},false);press('+',{shiftKey:false},false);press('+',{ctrlKey:false},false);modal=true;press('+',{},false);modal=false;ctx.active=null;press('+',{},false);assert.equal(size(2),8);
console.log('PASS terminal font shortcuts, tab isolation, event interception, fit requests, limits and exclusions');
