Terminal Workbench 的 MCP 注册名称为 `TW`。旧版用户可在 AI 接入中选中客户端并点击“安装选中”迁移，重新打开客户端后生效。

# Terminal Workbench 的 AI 本地接口

接口使用 MCP 标准输入/输出模式，AI 客户端需要在本机启动接口程序。请先启动 Terminal Workbench。接口本身不依赖某个固定盘符；客户端配置需要指向当前电脑上的实际程序路径，移动或重新安装后需重新生成配置。

## 自动生成配置

在 PowerShell 中进入下列对应目录，执行配置生成器。无需手动填写本机用户名或安装路径：

- **安装版**：进入实际安装目录下的 `resources\app`。可右键应用快捷方式，选择“打开文件所在的位置”，再进入该目录。
- **源码版**：进入包含 `ai-mcp.js` 的源码目录，并先安装依赖。

生成 Codex 的 TOML 配置：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\generate-ai-config.ps1
```

将输出中的整段配置加入当前用户的 `~/.codex/config.toml`，然后重新加载客户端。配置规则见 [Codex 官方 MCP 文档](https://developers.openai.com/codex/mcp/)。

生成其他 MCP 客户端常用的 JSON 配置：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\generate-ai-config.ps1 -Format Json
```

生成器会自动查找安装版自带的 `TerminalWorkbench.exe`，或源码目录中自带的 Electron；都不存在时才查找 PATH 中的 Node.js。使用 Electron 时会自动添加 `ELECTRON_RUN_AS_NODE=1`。安装版无需单独安装 Node.js。生成器只输出配置，不会修改 AI 客户端或其配置文件。

## 可用工具

- `list_sessions`：列出已保存会话，不返回密码。
- `list_ports`：查看本机串口。
- `create_session`：创建并保存 SSH、Telnet 或串口会话；密码以明文保存。默认 SSH 22、Telnet 23；串口默认 115200、8N1、无流控。旧版的 `encryptPassword` 加密选项已移除。
- `open_connection`：打开已保存的会话；应用中会显示 AI 标签。连接需要时间，可查看连接状态。
- `list_connections`：列出 AI 和手动打开的连接及状态。
- `send_input`：发送原始文本；命令末尾需显式包含回车，例如 `\r`。
- `read_output`：读取输出；后续读取可使用上次返回的 `cursor`。仅保留最近约 1 MB，`truncated` 表示较早输出已丢弃。
- `close_connection`：关闭连接及标签。

SSH 首次连接仍需在应用窗口核对主机密钥。关闭应用后，本地接口不可用。已保存的密码不会通过会话列表返回，但 AI 可以读取会话输出并以该会话权限输入命令，请只连接可信的客户端。

接口通过随机本机管道和安装目录 `config` 中的认证信息通信；同一 Windows 账号下能读取认证信息的程序也可能使用接口。不要将该认证文件、会话配置、快捷输入或日志上传到公共仓库。

## 在应用内安装 AI 接口

打开左侧的“AI 接入”，勾选要接入的客户端后点击“安装选中”。当前支持 Codex、Claude Code、Claude Desktop 和 ZCode。应用会自动写入当前 Windows 用户的客户端配置；已有配置在修改前会备份，并保留其他 MCP 项目。安装或移除后，请完全退出并重新打开对应客户端。

客户端配置位置：

- Codex：`%USERPROFILE%\.codex\config.toml`
- Claude Code：默认 `~/.claude.json`（Windows 为 `%USERPROFILE%\.claude.json`；设置了 `CLAUDE_CONFIG_DIR` 时使用该目录下的 `.claude.json`）。`mcpServers` 会按用户级范围对所有项目生效。\n- Claude Desktop：`%APPDATA%\Claude\claude_desktop_config.json`
- ZCode：`%USERPROFILE%\.zcode\cli\config.json`

再次打开“AI 接入”可选择“移除选中”，只会删除本接口对应的 `TW` 条目（兼容旧名 `terminal-workbench`）。其他支持本地 stdio MCP 的客户端可使用“复制通用 JSON”，再粘贴到该客户端的 MCP 配置中。

## 通过 SSH 反向隧道让远端设备调用

打开“插件 → SSH 反向隧道”，填写远端 SSH 信息和“AI 接口远程端口”，再启动隧道。应用会额外建立一条远端回环端口转发：远端 `127.0.0.1:<AI 接口远程端口>` 指向 Windows 本机 AI MCP HTTP 服务。服务只监听 Windows 的 `127.0.0.1`，不直接暴露到局域网；隧道页面的“复制 MCP 配置”会复制设备端 MCP 客户端所需的 URL 和 Bearer token。

设备端 MCP 客户端需支持 Streamable HTTP，并配置类似以下内容（具体字段形式按客户端调整）：

```json
{
  "type": "http",
  "url": "http://127.0.0.1:18765/mcp",
  "headers": {
    "Authorization": "Bearer <从隧道页面复制的令牌>"
  }
}
```

其中 `18765` 是远端转发端口，可在插件中修改；配置中的令牌必须通过“复制 MCP 配置”获取。停止隧道后，设备端无法再访问 Windows 应用。该接口可以读取会话输出、创建连接并发送命令，请只交给可信的设备和 AI 客户端。

连接器启动时仍需 Terminal Workbench 正在运行。Codex、Claude Code 和 Claude Desktop 均采用 stdio MCP 配置；Claude Code 写入 `~/.claude.json` 的用户级 `mcpServers`，与桌面版的 `claude_desktop_config.json` 相互独立。ZCode 的用户级 MCP 服务写入 `mcp.servers`。配置格式参考 [Codex MCP 文档](https://developers.openai.com/codex/mcp/)、[Claude Code MCP 文档](https://code.claude.com/docs/en/mcp)、[Claude Code 配置目录说明](https://code.claude.com/docs/en/claude-directory)、[Claude Desktop MCP 入门文档](https://modelcontextprotocol.io/quickstart/user) 和 [ZCode MCP 文档](https://zcode.z.ai/cn/docs/mcp-services)。
