param([ValidateSet('Codex','Json')][string]$Format='Codex')
$ErrorActionPreference='Stop'
$scriptFile=Join-Path $PSScriptRoot 'ai-mcp.js'
if(-not (Test-Path -LiteralPath $scriptFile -PathType Leaf)){throw '找不到 ai-mcp.js，请在应用的 resources\app 目录或源码目录运行此脚本。'}
$installedExe=[System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\TerminalWorkbench.exe'))
$sourceElectron=Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
$useElectron=$false
if(Test-Path -LiteralPath $installedExe -PathType Leaf){$command=$installedExe;$useElectron=$true}
elseif(Test-Path -LiteralPath $sourceElectron -PathType Leaf){$command=(Resolve-Path -LiteralPath $sourceElectron).Path;$useElectron=$true}
else{$node=Get-Command node.exe -ErrorAction SilentlyContinue;if(-not $node){throw '未找到应用自带的 Electron 或 node.exe；请先安装应用或源码依赖。'};$command=$node.Source}
$scriptFile=(Resolve-Path -LiteralPath $scriptFile).Path
if($Format -eq 'Json'){
  $server=[ordered]@{command=$command;args=@($scriptFile)}
  if($useElectron){$server.env=@{ELECTRON_RUN_AS_NODE='1';__COMPAT_LAYER='RUNASINVOKER'}}
  $config=@{mcpServers=@{'terminal-workbench'=$server}}
  $config | ConvertTo-Json -Depth 5
}else{
  $quotedCommand=ConvertTo-Json -InputObject $command -Compress
  $quotedArg=ConvertTo-Json -InputObject $scriptFile -Compress
  '[mcp_servers.terminal_workbench]'
  'command = '+$quotedCommand
  'args = ['+$quotedArg+']'
  if($useElectron){'';'[mcp_servers.terminal_workbench.env]';'ELECTRON_RUN_AS_NODE = "1"';'__COMPAT_LAYER = "RUNASINVOKER"'}
}
