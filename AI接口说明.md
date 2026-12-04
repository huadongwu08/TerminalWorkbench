# Terminal Workbench 的 AI 本地接口

接口使用 MCP 标准输入/输出模式。先启动 Terminal Workbench，再在支持 MCP 的 AI 客户端中配置下面的服务器。Windows 上 Node.js 需要安装在所示位置；如果安装在其他位置，请修改 command。

Codex 的 `config.toml` 示例：

```toml
[mcp_servers.terminal_workbench]
command = 'C:\Program Files\nodejs\node.exe'
args = ['E:\APP\TerminalWorkbench\ai-mcp.js']
```

使用 JSON 格式配置的 MCP 客户端示例：

```json
{
  "mcpServers": {
    "terminal-workbench": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": ["E:\\APP\\TerminalWorkbench\\ai-mcp.js"]
    }
  }
}
```

保存配置后，按 AI 客户端的方式重新加载 MCP 服务器。客户端连接成功后可使用以下工具：

- `list_sessions`：查看已保存会话，不返回密码。
- `list_ports`：查看本机串口。
- `create_session`：创建并保存 SSH、Telnet 或串口会话；可提供密码，应用使用 Windows 系统安全存储加密。默认 SSH 22、Telnet 23；串口为 115200、8N1、无流控，可指定 dataBits、stopBits、parity、flowControl。
- `open_connection`：打开指定会话；应用中会出现带 AI 标识的标签。连接可能仍在建立中，使用 `list_connections` 或 `read_output` 查看状态。
- `list_connections`：查看 AI 和手动打开的连接及状态。
- `send_input`：向已连接会话发送输入；命令末尾应提供回车字符，例如 `\r`。
- `read_output`：读取连接的输出；将返回的 cursor 用于下次读取。内存中仅保留最近约 1 MB；`truncated` 表示部分早期输出已丢弃。
- `close_connection`：关闭指定连接及标签。

SSH 首次连接仍需在应用窗口确认主机密钥。关闭应用后接口不可用。AI 接口通过随机本机管道和用户数据目录中的认证信息通信；同一 Windows 账号下能够读取该信息的程序也可能使用接口，因此只应配置可信的客户端。接入的 AI 能以会话的权限发送命令，请使用客户端自身的权限设置控制其操作。

应用不会把已保存的密码作为会话列表返回。AI 能读取连接输出，输出中如果包含敏感内容，也会提供给请求该输出的客户端。新日志保存在应用的 `log` 目录。


## 已安装版本：无需单独安装 Node.js

安装版包含运行 AI 接口所需的 Electron。将下例中的 `安装目录` 替换为实际安装目录（可右键桌面快捷方式，选择“打开文件所在的位置”）。应用必须先启动。

Codex `config.toml`：

```toml
[mcp_servers.terminal_workbench]
command = 'C:\安装目录\TerminalWorkbench.exe'
args = ['C:\安装目录\resources\app\ai-mcp.js']

[mcp_servers.terminal_workbench.env]
ELECTRON_RUN_AS_NODE = '1'
```

其他 MCP 客户端的 JSON 配置：

```json
{
  "mcpServers": {
    "terminal-workbench": {
      "command": "C:\\安装目录\\TerminalWorkbench.exe",
      "args": ["C:\\安装目录\\resources\\app\\ai-mcp.js"],
      "env": {"ELECTRON_RUN_AS_NODE": "1"}
    }
  }
}
```

将路径中的 `安装目录` 换成完整路径，不要删除 `ELECTRON_RUN_AS_NODE`。更改安装路径后，AI 客户端配置也需要同步更新。
