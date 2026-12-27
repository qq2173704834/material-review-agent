export const EXPLANATION_LIMIT = 300;
export type Finding = "已提到" | "再核对" | "无法判断";
interface Point {
  label: string;
  start: number;
  end: number;
  reference: string;
  statement: RegExp;
  conflict: RegExp;
}

const POINTS: Point[] = [
  {
    label: "主句主语",
    start: 13,
    end: 13,
    reference: "research 是主句主语。先问自己，是谁得出了结论？",
    statement:
      /^(?:(?:主句的?)?主语(?:是|为|[:：])research|research(?:是|作|充当|做)(?:主句的?)?主语|主句(?:的?主干)?(?:是|为|[:：])researchsuggests)$/u,
    conflict:
      /(?:students|learners|that|suggests)(?:是|作)(?:主句的?)?主语|(?:主句的?)?主语是(?:students|learners|that|suggests)|research(?:不|并不)是(?:主句的?)?主语/u,
  },
  {
    label: "主句谓语",
    start: 21,
    end: 21,
    reference: "suggests 与 research 配对。has followed 表示跟踪的动作，属于定语从句。",
    statement:
      /^(?:(?:主句的?)?谓语(?:动词)?(?:是|为|[:：])suggests|suggests(?:是|作|充当|做)(?:主句的?)?谓语(?:动词)?|主句(?:的?主干)?(?:是|为|[:：])researchsuggests)$/u,
    conflict:
      /(?:has(?:followed)?|followed|believe|is|leads)(?:是|作)(?:主句的?)?谓语|(?:主句的?)?谓语(?:动词)?是(?:has|followed|believe|is|leads)|suggests(?:不|并不)是(?:主句的?)?谓语/u,
  },
  {
    label: "定语从句",
    start: 14,
    end: 20,
    reference: "that 在这里代指 research。整个定语从句说明这项研究跟踪了学习者数月。",
    statement:
      /^(?:(?:中间的?|这个|这段|该)?(?:定语从句|从句)|that(?:hasfollowed(?:learnersoverseveralmonths)?)?(?:引导的?)?(?:定语从句|从句)?)(?:是用来|用来|是|在)?(?:修饰|补充说明|限定)(?:的是|的)?(?:主语)?research$/u,
    conflict: /修饰(?:的是|的)?(?:students|exam|learners|suggests|months)|(?:不|并不)修饰research/u,
  },
];

export type ReviewPoint = Pick<Point, "label" | "start" | "end" | "reference"> & {
  finding: Finding;
};

// Only acknowledge an explicit relationship. Negation, hedging and contradictory
// statements are never resolved by merely counting matching keywords.
export function reviewLesson(text: string): ReviewPoint[] {
  const count = Array.from(text).length;
  if (!text.trim() || count > EXPLANATION_LIMIT) return [];
  const compact = text.toLowerCase().replace(/\s+/gu, "");
  const clauses = text
    .toLowerCase()
    .split(/[，,。；;！!.、\n]/u)
    .map((part) => part.replace(/\s+/gu, ""));
  const hasUnparsedClaim = clauses.some(
    (clause) =>
      /主句|主干|主语|谓语|修饰/u.test(clause) &&
      !POINTS.some((point) => point.statement.test(clause)),
  );
  const uncertain =
    hasUnparsedClaim ||
    /不|没|非|错|否|无|可能|也许|好像|似乎|[?？]|not|never|n't|n’t|wrong|rather|maybe/u.test(
      compact,
    );
  const conflicts = POINTS.map((point) =>
    clauses.some(
      (clause) =>
        point.conflict.test(clause) && !/(?:定语|让步|宾语)从句(?:里|中|的)/u.test(clause),
    ),
  );
  return POINTS.map(({ label, start, end, reference, statement }, index) => {
    const finding: Finding = conflicts[index]
      ? "再核对"
      : !uncertain && !conflicts.some(Boolean) && clauses.some((clause) => statement.test(clause))
        ? "已提到"
        : "无法判断";
    return { label, start, end, reference, finding };
  });
}
