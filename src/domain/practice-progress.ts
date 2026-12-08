export interface TopicAnswer {
  topic: string;
  correct: boolean;
}

export interface TopicProgressSummary {
  topic: string;
  count: number;
  correct: number;
  recent: boolean[];
}

/** Summarize the latest answers in chronological order, capped per topic. */
export function summarizeTopicProgress(answers: TopicAnswer[]): TopicProgressSummary[] {
  const topics = new Map<string, TopicProgressSummary>();
  for (const answer of answers) {
    const topic = topics.get(answer.topic) ?? {
      topic: answer.topic,
      count: 0,
      correct: 0,
      recent: [],
    };
    topic.recent.push(answer.correct);
    if (topic.recent.length > 20) topic.correct -= Number(topic.recent.shift());
    topic.correct += Number(answer.correct);
    topic.count = topic.recent.length;
    topics.set(answer.topic, topic);
  }
  return [...topics.values()].sort(
    (a, b) =>
      Number(a.count < 5) - Number(b.count < 5) ||
      a.correct / a.count - b.correct / b.count ||
      a.topic.localeCompare(b.topic),
  );
}
