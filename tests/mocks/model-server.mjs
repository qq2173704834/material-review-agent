import { createServer } from "node:http";

const server = createServer(async (request, response) => {
  if (request.url === "/health") {
    response.end("ok");
    return;
  }
  let body = "";
  for await (const chunk of request) body += chunk;
  const payload = JSON.parse(body);
  const prompt = payload.messages.find((message) => message.role === "user")?.content ?? "";
  if (Array.isArray(prompt)) {
    const image = prompt.find((part) => part.type === "image_url")?.image_url?.url;
    if (typeof image !== "string" || !image.startsWith("data:image/jpeg;base64,")) {
      response.writeHead(400).end();
      return;
    }
    response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ choices: [{ message: { content: "取景边缘可再核对。" } }] }));
    return;
  }
  if (prompt.includes("AUTH_FAILURE")) {
    response.writeHead(401, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        error: { message: "secret detail must not be exposed", type: "authentication_error" },
      }),
    );
    return;
  }
  if (payload.tools?.length) {
    const outputs = payload.messages.filter((m) => m.role === "tool");
    if (prompt.includes("服务中断") && outputs.length) {
      response.writeHead(503).end();
      return;
    }
    const name = outputs.length && !prompt.includes("八步") ? "createPractice" : "getMyGoals";
    const args = name === "createPractice" ? { count: 3, topic: "听力" } : {};
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        id: "controlled-tools",
        object: "chat.completion",
        model: payload.model,
        created: 1,
        choices: [
          {
            index: 0,
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "step-" + outputs.length,
                  type: "function",
                  function: { name, arguments: JSON.stringify(args) },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      }),
    );
    return;
  }
  let result;
  if (prompt.includes("连接测试")) result = { ok: true };
  else {
    const context = JSON.parse(prompt);
    if (context.requirement && Array.isArray(context.materials))
      result = { verdict: "pending", quotes: [] };
    else if (context.noticeParagraphs) {
      const paragraph = context.noticeParagraphs[0];
      result = {
        rules: [
          {
            description: paragraph.text,
            target: "项目说明",
            strength: "required",
            applicabilityScope: "unknown",
            applicabilityCondition: "",
            parameters: [],
            checkability: /字数|文件大小|恰好/.test(paragraph.text) ? "deterministic" : "assisted",
            uncertainty: "",
            paragraphIndex: paragraph.paragraphIndex,
            quotedText: paragraph.text.includes("INVALID_SOURCE") ? "没有这段原文" : paragraph.text,
          },
        ],
      };
    } else if (context.rule && Array.isArray(context.snippets)) {
      if (!context.snippets.length) {
        result = {
          matching: "none",
          targetMaterialIds: [],
          verdict: "pending",
          reason: "本档未提供检索片段，无法确认材料是否满足要求。",
          recommendation: "补充可检索材料后再检查。",
          evidence: [],
        };
      } else {
        if (context.rule.description.includes("SLOW_MODEL"))
          await new Promise((resolve) => setTimeout(resolve, 5000));
        const snippet = context.snippets[0];
        const passed = snippet.text.includes("100");
        const quotedText = snippet.text.slice(0, 200);
        result = {
          matching: "confirmed",
          targetMaterialIds: [snippet.materialId],
          verdict: passed ? "passed" : "failed",
          reason: passed ? "材料给出了可核对的样本量。" : "材料只有标题，没有提供样本量。",
          recommendation: passed ? "" : "补充实际样本量与测试结果。",
          evidence: [
            {
              materialId: snippet.materialId,
              segmentIndex: snippet.segmentIndex,
              quotedText: context.rule.description.includes("INVALID_EVIDENCE")
                ? "模型编造的材料句子"
                : quotedText,
            },
          ],
        };
      }
    } else if (Array.isArray(context.passages) && Number.isInteger(context.count)) {
      result = {
        items: context.passages.slice(0, context.count).map((passage, index) => {
          const sentence = passage.text.trim();
          const split = Math.min(12, Math.floor(sentence.length / 2));
          const answer = sentence.slice(split, split + 4);
          return {
            kind: "填空",
            stem: `根据原文补全：「${sentence.slice(0, split)}____${sentence.slice(split + 4)}」`,
            options: [],
            answers: [answer],
            explanation: `原文对应词句为「${answer}」。`,
            topic: context.topic || `受控练习 ${index + 1}`,
            resourceId: passage.resourceId,
            version: passage.version,
            quote: sentence,
          };
        }),
      };
    } else {
      throw new Error("受控模型 mock 收到未识别的业务上下文");
    }
  }
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify({
      id: "controlled-model-response",
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: payload.model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: JSON.stringify(result) },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 123, completion_tokens: 45, total_tokens: 168 },
    }),
  );
});
server.listen(3310, "127.0.0.1");
