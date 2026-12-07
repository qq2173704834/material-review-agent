export interface StudyBudget {
  minutesPerDay: number;
  explanation: string;
}
export function studyBudget(question: string, defaultMinutes: number): StudyBudget {
  const match = question
    .normalize("NFKC")
    .match(
      /(每天|每日|每周|一周)(?:可以|可|能|有|学习|学|用|投入|安排|\s){0,12}(\d{1,4}(?:\.\d{1,2})?)\s*(小时|分钟)/u,
    );
  if (match) {
    const minutes = Number(match[2]) * (match[3] === "小时" ? 60 : 1);
    const weekly = ["每周", "一周"].includes(match[1]!);
    const daily = Math.floor(minutes / (weekly ? 7 : 1));
    if (daily < 1 || daily > 720)
      return { minutesPerDay: 0, explanation: "请核对可用时间，单日可安排 1 至 720 分钟。" };
    return {
      minutesPerDay: daily,
      explanation: weekly ? `按每周 ${minutes} 分钟分配，每天最多 ${daily} 分钟。` : "",
    };
  }
  if (defaultMinutes > 0) return { minutesPerDay: defaultMinutes, explanation: "" };
  if (/跳过|先按默认/u.test(question))
    return { minutesPerDay: 20, explanation: "本次按每天 20 分钟拟定，可在采用前取消任务。" };
  return { minutesPerDay: 0, explanation: "" };
}
