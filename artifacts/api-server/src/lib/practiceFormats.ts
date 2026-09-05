export type PracticeResponseFormat =
  | "multiple_choice"
  | "one_sentence"
  | "one_to_three_sentences"
  | "one_paragraph";

export function practiceFormatAt(sequenceIndex: number): PracticeResponseFormat {
  const position = ((sequenceIndex % 50) + 50) % 50;
  const withinBlock = position % 10;
  const block = Math.floor(position / 10);

  if (withinBlock === 6) {
    return block === 4 ? "one_paragraph" : "one_to_three_sentences";
  }
  if (withinBlock === 1 || withinBlock === 4 || withinBlock === 8) {
    return "one_sentence";
  }
  return "multiple_choice";
}

export function formatInstruction(format: PracticeResponseFormat): string {
  if (format === "one_sentence") return "Answer in exactly one sentence.";
  if (format === "one_to_three_sentences") return "Answer in one to three sentences.";
  if (format === "one_paragraph") {
    return "Write one paragraph of five to seven sentences.";
  }
  return "Choose the single best answer from two or three options.";
}

export function practiceResponseType(
  format: PracticeResponseFormat,
): "multiple_choice" | "short_answer" | "essay" {
  if (format === "multiple_choice") return "multiple_choice";
  return format === "one_paragraph" ? "essay" : "short_answer";
}