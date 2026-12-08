export function assistantPolicy(environment: Record<string, string | undefined>): {
  enabled: boolean;
  hourlyLimit: number;
} {
  const limit = Number(environment.ASSISTANT_HOURLY_LIMIT ?? 20);
  return {
    enabled: environment.ASSISTANT_ENABLED !== "off",
    hourlyLimit: Number.isInteger(limit) && limit >= 1 && limit <= 200 ? limit : 20,
  };
}

/** Learning requests work without a hidden checkbox; mixed policy queries stay factual. */
export function isLearningQuestion(question: string): boolean {
  if (isExamPolicyQuestion(question)) return false;
  return /学习|复习|备考|入门|讲解|练习|错题|知识点|背单词|听力|阅读|写作|刷题|每天.*分钟|一周.*安排/u.test(
    question,
  );
}

export function isExamPolicyQuestion(question: string): boolean {
  return /报名(?:条件|资格|截止|时间|日期)|报考(?:条件|资格)|(?:考试|笔试|口试|面试)(?:时间|日期)|准考证|缴费|成绩查询|能否报名|能不能报|可以报考|报名.*(?:几号|哪天|什么时候|何时)/u.test(
    question,
  );
}

export function isAssistantQuestionInScope(question: string, learning: boolean): boolean {
  return (
    learning ||
    isLearningQuestion(question) ||
    isExamPolicyQuestion(question) ||
    /考试|考研|考公|国考|省考|四六级|计算机二级|教师资格|证书|资格证|报名|报考|准考证|校园|学校|教务|课程|作业|期中|期末|学分|成绩|日程|计划|规划|安排|自检|自查|材料|奖学金|竞赛|实习|就业|解释|概念|原理|知识点/u.test(
      question,
    )
  );
}

export function lacksDatedExamNotice(
  question: string,
  learning: boolean,
  sources: readonly { url: string; scope: string; historical: boolean }[],
): boolean {
  const year = question.match(/20\d{2}/)?.[0];
  if (learning || !year) return false;
  const schedule =
    /(?:报名|缴费|准考证|考试|笔试|口试|成绩)[^。！？]{0,16}(?:何时|什么时候|哪|几月|几号|时间|日期|截止|开始)|(?:何时|什么时候|哪一天|哪天|几月|几号)[^。！？]{0,16}(?:报名|缴费|准考证|考试|笔试|口试|成绩)/.test(
      question,
    );
  return (
    schedule &&
    !sources.some(
      (source) =>
        !source.historical &&
        source.url.startsWith("/exams/") &&
        source.scope.split(" · ")[1]?.includes(year),
    )
  );
}
