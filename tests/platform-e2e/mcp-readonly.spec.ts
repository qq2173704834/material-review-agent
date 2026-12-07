import { test, expect, type APIRequestContext } from "@playwright/test";
import { z } from "zod";
import { randomUUID } from "node:crypto";
test("MCP 只读授权归属、撤销与限流", async ({ playwright, baseURL }) => {
  const alice = await playwright.request.newContext({ baseURL }),
    bob = await playwright.request.newContext({ baseURL });
  async function setup(context: APIRequestContext, subject: string): Promise<string> {
    const user = {
      username: "mcp_" + randomUUID().slice(0, 8),
      password: "Synthetic-client-2026!",
    };
    await context.post("/api/auth/register", { data: user });
    await context.post("/api/auth/login", { data: user });
    await context.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", subject } },
    });
    return (
      await (await context.post("/api/account/read-tokens", { data: { action: "issue" } })).json()
    ).token;
  }
  try {
    const a = await setup(alice, "我的合成听力目标"),
      b = await setup(bob, "另一账号的合成写作目标");
    const rpc = (
      token: string,
      method: string,
      params: object,
    ): ReturnType<APIRequestContext["post"]> =>
      bob.post("/api/mcp", {
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/json, text/event-stream",
        },
        data: { jsonrpc: "2.0", id: 1, method, params },
      });
    const listed = await rpc(a, "tools/list", {});
    expect(listed.status()).toBe(200);
    expect(
      z
        .object({ result: z.object({ tools: z.array(z.object({ name: z.string() })) }) })
        .parse(await listed.json())
        .result.tools.map((t: { name: string }) => t.name)
        .sort(),
    ).toEqual(["myGoals", "myMistakes", "mySchedule", "searchExams", "searchResources"]);
    const mine = await (await rpc(a, "tools/call", { name: "myGoals", arguments: {} })).text();
    expect(mine).toContain("我的合成听力目标");
    expect(mine).not.toContain("另一账号");
    const account = await alice.get("/account");
    expect(await account.text()).not.toContain(a);
    const { id } = await (
      await alice.get("/api/account/read-tokens")
    )
      .json()
      .then((v) => v.tokens[0]);
    await bob.post("/api/account/read-tokens", { data: { action: "revoke", id } });
    expect((await rpc(a, "tools/list", {})).status()).toBe(200);
    await alice.post("/api/account/read-tokens", { data: { action: "revoke", id } });
    expect((await rpc(a, "tools/list", {})).status()).toBe(401);
    let last = 0;
    for (let i = 0; i <= 60; i++) {
      last = (await rpc(b, "tools/list", {})).status();
      if (last === 429) break;
    }
    expect(last).toBe(429);
  } finally {
    await alice.dispose();
    await bob.dispose();
  }
});
