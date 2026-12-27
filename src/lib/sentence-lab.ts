import {
  SENTENCE_DEMO,
  sentenceExplanationSchema,
  validateSentenceExplanation,
} from "../domain/sentence-explanation.ts";

export const TRANSFER =
  "Although some students disagree, the report which was published yesterday clearly shows that breaks improve concentration.";

export function wordRanges(source: string): { start: number; end: number }[] {
  return [...source.matchAll(/\S+/gu)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

// Grammar spans are inclusive token positions. The original gaps and punctuation stay untouched.
export function quote(source: string, start: number, end = start): string {
  const ranges = wordRanges(source);
  const first = ranges[start],
    last = ranges[end];
  return first && last && end >= start ? source.slice(first.start, last.end) : "";
}

export interface Question {
  source: string;
  topic: string;
  title: string;
  prompt: string;
  options: { index: number; reason: string }[];
  meanings?: string[];
  answer: number;
  hints: [string, string];
  guide: string;
  clause?: string;
}

export const DEMO_QUESTIONS: Question[] = [
  {
    source: SENTENCE_DEMO,
    topic: "主句谓语",
    title: "找出主句谓语",
    prompt: "点击原句中作主句谓语的动词。",
    options: [
      {
        index: 3,
        reason: "believe 的主语是 students。它在 Although 引出的让步从句里，表达学生的看法。",
      },
      {
        index: 11,
        reason:
          "is 把 cramming 和 effective 连起来，说明学生觉得突击复习有效，仍在 believe 的宾语从句中。",
      },
      {
        index: 15,
        reason:
          "has 是助动词，和 followed 一起构成现在完成时。has followed 属于定语从句，介绍研究跟踪了谁。",
      },
      { index: 21, reason: "research 是主语，suggests 是主句谓语。连起来读就是“研究表明……”。" },
    ],
    answer: 21,
    hints: [
      "从句里也有谓语。先把 Although 到第一个逗号的部分括起来。",
      "从 research 往后读，暂时跳过 that has followed … months。哪个词引出研究结论？",
    ],
    guide: "长句里有几组主谓。先分清谁在说话，再找出作者想表达的那一组。",
  },
  {
    source: SENTENCE_DEMO,
    topic: "修饰关系",
    title: "找出从句修饰的对象",
    prompt: "下方定语从句修饰哪个名词？请在原句中选择。",
    clause: quote(SENTENCE_DEMO, 14, 20),
    options: [
      { index: 2, reason: "students 是 believe 的主语，指持有某种看法的人，出现在让步从句里。" },
      { index: 10, reason: "exam 位于 before an exam 里，说明突击复习的时间。它在逗号前。" },
      { index: 13, reason: "research 是先行词。that 在定语从句中作主语，指代这项研究。" },
      { index: 17, reason: "learners 是 followed 的宾语，指被跟踪的人。先行词在这个从句外面。" },
    ],
    answer: 13,
    hints: [
      "想一想，谁持续跟踪了学习者数月？",
      "找出 has followed 前的 that。试着用它左边紧邻的名词替换它。",
    ],
    guide: "把修饰部分单独读一遍，再把它放回名词后面，看看意思是否连贯。",
  },
  {
    source: SENTENCE_DEMO,
    topic: "研究结论",
    title: "读懂研究的结论",
    prompt: "下面哪句话最接近研究得出的结论？",
    meanings: ["考前一晚突击复习更有效", "分散练习有助于长期记忆", "必须连续学习数月才有效"],
    options: [
      { index: 0, reason: "这是前半句中学生的看法。Although 提醒我们，后面还有不同的发现。" },
      {
        index: 1,
        reason:
          "spacing out practice 意为把练习分散开来。leads to longer-lasting memory 说明这样能让记忆保持更久。",
      },
      {
        index: 2,
        reason: "over several months 说的是跟踪研究的时长，作者没有要求学习者必须连续练习数月。",
      },
    ],
    answer: 1,
    hints: [
      "把学生相信的事和研究发现的事分开读。",
      "看 suggests 后面那个 that 引出的内容，尤其注意 leads to 前后的因果关系。",
    ],
    guide: "试着用“虽然……但研究表明……”复述这句话，听听后半句的重点。",
  },
  {
    source: TRANSFER,
    topic: "换句验证",
    title: "换一句，自己试试",
    prompt: "这句话里，哪一个动词是主句谓语？",
    options: [
      { index: 3, reason: "disagree 是 students 的谓语，仍在 Although 引导的让步从句中。" },
      {
        index: 7,
        reason: "was 与 published 组成被动语态，说明报告是什么时候发表的，属于 which 从句。",
      },
      {
        index: 11,
        reason:
          "主句骨架是 the report shows …。clearly 修饰 shows，which was published yesterday 补充说明 report。",
      },
      {
        index: 14,
        reason: "improve 的主语是 breaks。这组主谓在 that 引出的宾语从句中，说明报告的发现。",
      },
    ],
    answer: 11,
    hints: [
      "先分开让步部分与报告本身的内容，再找主句。",
      "把 which was published yesterday 暂时拿掉。the report 后面哪个动词引出了结论？",
    ],
    guide: "这次主语和从句都换了。试着用刚才的方法再读一次，别只记住某个单词。",
  },
];

// A validated span alone does not identify a predicate. Offer only a pointer lookup
// when the script explicitly links one relative clause to its preceding main noun.
export function linkedQuestion(source: string, value: unknown): Question | null {
  const parsed = sentenceExplanationSchema.safeParse(value);
  if (!parsed.success || !validateSentenceExplanation(source, parsed.data)) return null;
  const { components, tokens, steps } = parsed.data;
  if (components.some((part) => part.label === "待分析")) return null;
  const clauses = components.filter((part) => part.label === "定语从句");
  const clause = clauses[0];
  if (clauses.length !== 1 || !clause || clause.modifies === undefined) return null;
  const answer = clause.modifies;
  if (
    answer !== clause.start - 1 ||
    clause.end - clause.start < 2 ||
    !/^(who|which|that)$/iu.test(tokens[clause.start] ?? "") ||
    !steps.some((step) => step.componentIds.includes(clause.id)) ||
    !components.some((part) => part.label === "主干" && part.start <= answer && part.end === answer)
  )
    return null;
  const candidates = tokens
    .map((token, index) => ({ token, index }))
    .filter(
      ({ index, token }) =>
        (index < clause.start || index > clause.end) &&
        /^[a-z][a-z'-]*$/iu.test(token) &&
        !/^(a|an|the|and|or|of|to|that|it|is|was|are|were|will|would|in|for|as|on|by|from|at|but|if|when|although|with|not|can|could|has|have|had|do|did|be|been|being|we|i|you|they|she|he|this|these|those|their|his|her|my|our|your)$/iu.test(
          token,
        ),
    );
  if (!candidates.some((item) => item.index === answer) || candidates.length < 2) return null;
  const target = quote(source, answer);
  return {
    source,
    topic: "修饰定位",
    title: "找出修饰对象",
    prompt: "按刚才的拆解，青绿色纸条指向原句中的哪个词？",
    clause: quote(source, clause.start, clause.end),
    options: candidates
      .sort((a, b) => Math.abs(a.index - answer) - Math.abs(b.index - answer))
      .slice(0, 4)
      .sort((a, b) => a.index - b.index)
      .map(({ index, token }) => {
        const role = components.find((part) => index >= part.start && index <= part.end);
        return {
          index,
          reason:
            index === answer
              ? `拆解标注指向第 ${answer + 1} 个词 ${target}。把定语从句放回它后面读一读。`
              : `第 ${index + 1} 个词 ${token} 在“${role?.label}”片段中。再看看从句开头左侧的位置。`,
        };
      }),
    answer,
    hints: ["先在原句里找到青绿色纸条的起点。", "检查从句开始前紧挨着的那个词。"],
    guide: "这道题只让你按已生成的结构找位置。若标注与原意不符，可以退出并回看讲解。",
  };
}

export interface Attempt {
  first: number | null;
  count: number;
  hints: number;
  selected: number | null;
  done: boolean;
}
export const EMPTY_ATTEMPT: Attempt = {
  first: null,
  count: 0,
  hints: 0,
  selected: null,
  done: false,
};
export function respond(
  question: Question,
  previous: Attempt,
  action: number | "hint" | "retry",
): Attempt {
  if (previous.done) return previous;
  if (action === "hint")
    return { ...previous, hints: Math.min(previous.hints + 1, question.hints.length) };
  if (action === "retry") return { ...previous, selected: null };
  if (!question.options.some((option) => option.index === action)) return previous;
  return {
    ...previous,
    first: previous.first ?? action,
    selected: action,
    count: previous.count + 1,
    done: action === question.answer,
  };
}
export function outcome(record: Attempt): string {
  if (!record.done) return "尚未完成";
  if (record.hints) return "看过提示后答对";
  return record.count === 1 ? "首次答对" : "重试后答对";
}
