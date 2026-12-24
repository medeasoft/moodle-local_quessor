export function isAnswerGraded(answer: { point?: number | null; pointFromAi?: number | null }): boolean {
  return answer.point != null || answer.pointFromAi != null;
}
