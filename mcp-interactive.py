#!/usr/bin/env python3
"""Interactive client for the Terminal Workbench HTTP MCP endpoint."""
import argparse
import getpass
import json
import urllib.error
import urllib.request


class Client:
    def __init__(self, url, token):
        self.url, self.token, self.seq = url, token, 0

    def call(self, method, params=None):
        self.seq += 1
        body = json.dumps({"jsonrpc": "2.0", "id": self.seq, "method": method, "params": params or {}}).encode()
        req = urllib.request.Request(self.url, data=body, headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json", "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=15) as response:
            data = json.load(response)
        if "error" in data:
            raise RuntimeError(data["error"].get("message", str(data["error"])))
        return data["result"]

    def tool(self, name, **args):
        result = self.call("tools/call", {"name": name, "arguments": args})
        text = result.get("content", [{}])[0].get("text", "")
        if result.get("isError"):
            raise RuntimeError(text)
        return json.loads(text)


def main():
    parser = argparse.ArgumentParser(description="Terminal Workbench MCP interactive client")
    parser.add_argument("--url", default="http://127.0.0.1:18765/mcp", help="MCP endpoint URL")
    args = parser.parse_args()
    token = getpass.getpass("Bearer token: ")
    client = Client(args.url, token)
    client.call("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "tw-interactive", "version": "1.0"}})
    print("Connected. Commands: sessions, connections, ports, open <session_id>, use <connection_id>, read, send <text>, close, quit")
    connection = None
    cursor = 0
    while True:
        try:
            command = input("tw> ").strip()
            if not command:
                continue
            name, _, value = command.partition(" ")
            if name in ("quit", "exit"):
                break
            if name in ("sessions", "connections", "ports"):
                print(json.dumps(client.tool("list_" + name), ensure_ascii=False, indent=2))
            elif name == "open" and value:
                result = client.tool("open_connection", session_id=value)
                print(json.dumps(result, ensure_ascii=False, indent=2))
                connection = result.get("id") or result.get("connection_id")
                cursor = 0
            elif name == "use" and value:
                connection, cursor = value, 0
            elif name == "read" and connection:
                result = client.tool("read_output", connection_id=connection, cursor=cursor)
                if result.get("truncated"):
                    print("[Earlier output was truncated]")
                print(result.get("text", ""), end="", flush=True)
                cursor = result.get("cursor", cursor)
            elif name == "send" and connection:
                client.tool("send_input", connection_id=connection, data=value + "\r")
            elif name == "close" and connection:
                client.tool("close_connection", connection_id=connection)
                connection, cursor = None, 0
            else:
                print("Unknown command, missing ID, or no connection selected.")
        except (EOFError, KeyboardInterrupt):
            print()
            break
        except (OSError, ValueError, RuntimeError, urllib.error.HTTPError) as error:
            print("Error:", error)


if __name__ == "__main__":
    main()
