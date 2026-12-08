// Reset the authenticated sample through the same server-side ownership checks as the UI.
const endpoint = new URL(process.env.REVIEWER_LOCAL_URL || "http://127.0.0.1:3000");
if (
  endpoint.protocol !== "http:" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
)
  throw Error("请使用本机测试服务。");
const username = process.env.REVIEWER_USERNAME,
  password = process.env.REVIEWER_PASSWORD;
if (!username || !password) throw Error("请设置 REVIEWER_USERNAME 和 REVIEWER_PASSWORD。");
const login = await fetch(new URL("/api/auth/login", endpoint), {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: endpoint.origin },
  body: JSON.stringify({ username, password }),
  redirect: "error",
});
if (!login.ok) throw Error("评审账号登录失败，状态码 " + login.status);
const cookie = login.headers
  .getSetCookie()
  .map((header) => header.split(";", 1)[0])
  .join("; ");
try {
  const response = await fetch(new URL("/api/auth/reset-sample", endpoint), {
    method: "POST",
    headers: { cookie, Origin: endpoint.origin },
    redirect: "error",
  });
  if (!response.ok) throw Error("示例重置失败，状态码 " + response.status);
  console.log("已恢复本机评审账号的示例数据。");
} finally {
  await fetch(new URL("/api/auth/logout", endpoint), {
    method: "POST",
    headers: { cookie, Origin: endpoint.origin },
    redirect: "error",
  });
}
