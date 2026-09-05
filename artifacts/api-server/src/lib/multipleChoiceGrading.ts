function normalizeMultipleChoiceText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function gradeMultipleChoice(
  problem: { options: string[] | null; correctAnswer: string },
  userAnswer: string,
): { correct: boolean; displayedCorrectAnswer: string } {
  const normalizedKey = normalizeMultipleChoiceText(problem.correctAnswer);
  const exactDisplayedKey = problem.options?.find(
    (option) => normalizeMultipleChoiceText(option) === normalizedKey,
  );

  // Older seeded versions stored a longer paraphrase as the key while placing
  // the actual correct choice first. Current seeds require exact equality, but
  // this deterministic fallback keeps already-published questions gradable.
  const displayedCorrectAnswer =
    exactDisplayedKey ?? problem.options?.[0] ?? problem.correctAnswer;

  return {
    correct:
      normalizeMultipleChoiceText(userAnswer) ===
      normalizeMultipleChoiceText(displayedCorrectAnswer),
    displayedCorrectAnswer,
  };
}