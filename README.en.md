# Terminal Workbench

[简体中文](README.md) | English

Terminal Workbench (TW) is a tabbed Windows terminal for working with devices over SSH, Telnet and serial ports. It includes TFTP and serial file transfers, SSH reverse tunnels, and MCP integration for Codex and Claude Code.

Choose **Settings → Display → Language** to switch between Simplified Chinese and English. In Chinese, use **设置 → 显示设置 → 界面语言**. The choice takes effect immediately and persists across restarts.

## Getting started

Run the Windows x64 installer and open Terminal Workbench from the Start menu or desktop. The installer creates a `TerminalWorkbench` subdirectory in the selected location. Windows may ask for administrator privileges to manage serial port ownership.

Use **New session** to save a connection. Double-click a session to connect. Right-click it to edit or rename it, open another connection, close all open sessions, or delete the saved entry. Use the filter to show SSH, Telnet, serial, Codex or Claude Code sessions. A single configuration can have multiple tabs. Right-click a tab to manage connections. Press Enter in a disconnected terminal to reconnect.

Default ports are 22 for SSH and 23 for Telnet. Serial connections default to 115200 baud, 8 data bits, no parity, 1 stop bit and no flow control. The serial port takeover action first closes matching connections within TW. If another program holds the port, review the process information before confirming termination. Unsaved work in that program may be lost.

## Console shortcuts

Press ↑ in the command editor to recall sent text. Press ↓ to return to newer entries and your draft. Each tab holds 100 entries in memory until closed. In a multiline draft, press ↑ on the first line.

AI clients can refresh the connection list and call `reconnect_connection` for an existing tab. An attached agent can use `reconnect_attached_session` for its bound device. Reconnection does not resend command history.

| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + Plus` | Increase the active terminal's font size |
| `Ctrl + Shift + Minus` | Decrease the active terminal's font size |
| `Ctrl + F` | Search the current terminal |
| `Enter` in the command editor | Send the command |
| `Shift + Enter` in the editor | Insert a new line |

Both the main keyboard and numeric keypad work for font adjustments. Each press changes the size by 1 px, between 8 and 40 px. New tabs start at 14 px.

## Quick input and pre-input

Create a named sequence of text, control keys, delays and prompts. CR, LF and CRLF are separate keys. The default delay between steps is 10 ms. Adjust it or turn it off per sequence. Sleep adds a pause at a specific step. A wait step pauses until the session output contains the requested text and stops the sequence after 15 seconds. Click Stop or type in the terminal to cancel a pending sequence.

Click a shortcut to send it. Right-click and choose **Insert into command editor** to review the text before sending. It inserts at the caret or replaces selected text. Internal line breaks and tabs are kept. The final Enter, delays, waits, raw bytes and other control keys are skipped. To run steps after authentication, configure pre-input in the session settings. You can copy a quick input and edit it independently.

## Data and privacy

SSH sessions use password authentication. Verify the host key before trusting a new or changed server. SSH key login and SFTP are not supported for these sessions. Telnet sends credentials in plain text and can respond automatically to common login prompts.

**Session passwords and quick inputs are stored in plain text.** Avoid storing secrets in shortcuts and AI notes. Older encrypted session passwords are migrated on startup when possible. If decryption fails, the old value is retained until you supply a replacement.

The installation's `config` directory holds session settings, host keys, shortcuts and AI access settings. Existing settings are copied from the legacy user data directory on first launch. The `log` directory contains session logs named by session, start time and connection ID. Logs may contain sensitive data. Upgrades back up settings. Upgrades and uninstallations preserve settings and logs.

## TFTP and configuration transfers

Open **TFTP transfer** to manage the server and transfers. Without a device connection, the Files tab opens first. Select the root folder before starting the server. You can browse files, create folders and copy paths. The device needs network access to UDP port 69 and the transfer ports, even when you enter commands over serial. Use TFTP on a trusted network. Files cannot overwrite existing files. Each file and the combined input for a locally packed archive are limited to 64 MiB.

1. Connect via SSH, Telnet or serial. Start the server at the top of the transfer dialog.
2. Select a direction, file or folders, and a PC IPv4 address reachable from the device. Choose the source and destination. Local files must be under the TFTP root.
3. Build the command, review the device syntax and send it. Check the session output for the result.

PC-to-device transfers retain the source filename unless you override it. Incoming files get a timestamp down to the second. Enter one folder per line or select multiple local folders. Each selected folder becomes a top-level entry in the archive. Duplicate folder names are rejected. The device needs `tar` for folder transfers. Incoming folders are saved as a timestamped `.tar.gz` archive.

Named presets and per-session drafts persist in `config/tftp-transfer-config.json` and are included in configuration exports. TW uses `config/service-state.json` to restore enabled TFTP and reverse tunnel services on startup. Check the actual service status after restarting.

Enable **Config import and export** in SSH or Telnet settings. Right-click the workspace buttons to choose device paths, server address, local import archive or export directory. Supported import formats include `.tar.gz`, `.tgz` and `.tar`. Review the generated commands in the editor before sending them.

## Plugins and AI access

The SSH reverse tunnel plugin forwards remote loopback ports to Windows SSH and the local MCP HTTP service. Enter the remote address, account, SSH port and forwarding ports. The local SSH port defaults to 2323. Setup requests elevation to configure Windows OpenSSH. Check port ownership before starting because TW may try to free a busy remote SSH port. Use the copy buttons for the SSH command or complete connection details. Keep access tokens private.

Under **AI access**, select a client and install the `TW` MCP server. Existing settings are backed up. Restart the client to load the tools. The local and remote HTTP services use separate addresses and bearer tokens. See the [Chinese integration guide](AI接口说明.md) for more details.

The `get_interactive_client` tool provides a Python client and instructions. Save its source as `mcp-interactive.py` and use the endpoint shown by TW. Enter the token when prompted. Use `sessions`, `open <session-id>`, `connections`, `read`, `send <command>` and `close`. Wait for the connected state before sending. The client appends a carriage return.

The MCP tools `tftp_status`, `tftp_start`, `tftp_stop`, `tftp_list`, `tftp_read_file` and `tftp_write_file` manage the local server. File tools transfer Base64 chunks up to 256 KiB. Continue from `nextOffset`. Writing at offset zero creates a new file and refuses to overwrite existing files.

## Serial file transfers

Connect the serial port with 8 data bits and software XON/XOFF disabled. Choose Xmodem (128-byte or 1 KiB blocks) or Ymodem (1 KiB). Select the same protocol on both ends. Prepare the device to receive before sending from TW, or to send before receiving in TW. Use **Send file** or **Receive file** and select the file. Ymodem can receive multiple files into a selected folder and refuses to overwrite existing files.

Terminal input and shortcuts pause during transfers. Click Stop to cancel. Raw file bytes are excluded from session logs. Xmodem preserves trailing padding because the protocol lacks a file length. Choose Ymodem when the exact length matters.

## Feedback

Open **Settings → Feedback** to check existing issues or report a problem. Sign in to GitHub CLI to review the account and submit directly to [GitHub Issues](https://github.com/huadongwu08/TerminalWorkbench/issues). Click the returned issue number to follow its progress. You can also complete the submission in a browser.

Issues are public. Remove sensitive information before submitting. TW does not attach output, logs or settings. The browser option puts the form text in the URL, which may be saved in browser history.

## Build from source

On Windows x64 with Node.js and npm, run the following in the source directory.

```powershell
npm install
npm start
npm run build:win
```

The installer is written to `dist`. The initial dependency installation and build may require network access. The installer includes the runtime for offline installation. Keep local settings, logs, passwords, dependencies and build outputs out of source control.

## License

[MIT](LICENSE)
