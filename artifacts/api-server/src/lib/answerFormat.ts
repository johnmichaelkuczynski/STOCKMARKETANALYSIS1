function sentenceCount(answer: string): number {
  return (answer.trim().match(/[^.!?]+(?:[.!?]+|$)/g) ?? []).filter(
    (part) => part.trim().length > 0,
  ).length;
}

export function validateAnswerFormat(opts: {
  responseType: string;
  prompt: string;
  answer: string;
}): { valid: boolean; message: string | null } {
  if (opts.responseType === "multiple_choice" || !opts.answer.trim()) {
    return { valid: true, message: null };
  }

  const count = sentenceCount(opts.answer);
  if (/one paragraph of five to seven sentences/i.test(opts.prompt)) {
    const paragraphCount = opts.answer
      .trim()
      .split(/\n\s*\n/)
      .filter((part) => part.trim().length > 0).length;
    if (paragraphCount !== 1 || count < 5 || count > 7) {
      return {
        valid: false,
        message:
          "This response must be one paragraph containing five to seven sentences.",
      };
    }
    return { valid: true, message: null };
  }

  if (/one to three sentences/i.test(opts.prompt)) {
    if (count < 1 || count > 3) {
      return {
        valid: false,
        message: "This response must contain one to three sentences.",
      };
    }
    return { valid: true, message: null };
  }

  if (/exactly one sentence/i.test(opts.prompt) && count !== 1) {
    return {
      valid: false,
      message: "This response must contain exactly one sentence.",
    };
  }

  return { valid: true, message: null };
}