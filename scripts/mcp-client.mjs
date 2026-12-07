import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const token = process.env.MCP_TOKEN;
if (!token) throw new Error("请通过环境变量 MCP_TOKEN 提供本人生成的只读令牌。");
const url = new URL(process.env.MCP_URL || "http://127.0.0.1:3000/api/mcp");
if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  throw Error("远程连接请使用 HTTPS。");
const client = new Client({ name: "study-readonly-example", version: "1.0.0" });
try {
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  const { tools } = await client.listTools();
  console.log(tools.map((t) => t.name).join(", "));
  const result = await client.callTool({ name: "myGoals", arguments: {} });
  console.log(result.content);
} finally {
  await client.close();
}
