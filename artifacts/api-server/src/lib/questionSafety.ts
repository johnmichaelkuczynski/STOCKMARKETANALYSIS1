export function normalizeQuestionText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("en-US").replace(/\s+/g, " ").trim();
}

export function hasValidMultipleChoiceOptions(
  options: unknown,
  correctAnswer?: string,
): options is string[] {
  if (
    !Array.isArray(options) ||
    (options.length !== 2 && options.length !== 3) ||
    !options.every((option) => typeof option === "string" && option.trim().length > 0) ||
    new Set(options).size !== options.length
  ) {
    return false;
  }
  return correctAnswer === undefined || options.includes(correctAnswer);
}

export function hasSubstantiveStructuralFingerprint(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.trim();
  return (
    normalized.length >= 80 &&
    normalized.split(/\s+/).length >= 12 &&
    /\bstructure\s*:/i.test(normalized) &&
    /\brelationships?\s*:/i.test(normalized) &&
    /\bsequence\s*:/i.test(normalized) &&
    /\bdecisive evidence\s*:/i.test(normalized) &&
    /\breasoning task\s*:/i.test(normalized)
  );
}

export function exactCollisionIndices(
  candidates: Array<{ prompt: string }>,
  comparisonPrompts: string[],
): number[] {
  const external = new Set(comparisonPrompts.map(normalizeQuestionText));
  const groups = new Map<string, number[]>();
  const rejected = new Set<number>();
  candidates.forEach((candidate, index) => {
    const normalized = normalizeQuestionText(candidate.prompt);
    if (external.has(normalized)) rejected.add(index);
    groups.set(normalized, [...(groups.get(normalized) ?? []), index]);
  });
  for (const group of groups.values()) {
    if (group.length > 1) group.forEach((index) => rejected.add(index));
  }
  return [...rejected].sort((a, b) => a - b);
}

export function structuralFingerprintCollisionIndices(
  candidates: Array<{ semanticFingerprint: string }>,
  priorFingerprints: string[],
): number[] {
  const prior = new Set(priorFingerprints.map(normalizeQuestionText));
  const seen = new Map<string, number>();
  const rejected = new Set<number>();
  candidates.forEach((candidate, index) => {
    const fingerprint = normalizeQuestionText(candidate.semanticFingerprint);
    if (prior.has(fingerprint)) rejected.add(index);
    const first = seen.get(fingerprint);
    if (first !== undefined) {
      rejected.add(first);
      rejected.add(index);
    } else {
      seen.set(fingerprint, index);
    }
  });
  return [...rejected].sort((a, b) => a - b);
}

export function scopedComparators<T extends { topicId: number | null; purpose: string }>(
  rows: T[],
  topicId: number,
  purpose: string,
): T[] {
  return rows.filter((row) => row.topicId === topicId && row.purpose === purpose);
}

export function otherCandidates<T extends { position: number }>(
  rows: T[],
  position: number,
  sameStream: (row: T) => boolean,
): T[] {
  return rows.filter((row) => row.position !== position && sameStream(row));
}

export function retainValidRepairs<T>(
  slots: Array<T | undefined>,
  requestedIndices: number[],
  replacements: T[],
  isValid: (replacement: T, index: number) => boolean,
): number[] {
  const unresolved: number[] = [];
  requestedIndices.forEach((index, replacementIndex) => {
    const replacement = replacements[replacementIndex];
    if (replacement !== undefined && isValid(replacement, index)) slots[index] = replacement;
    else unresolved.push(index);
  });
  return unresolved;
}

export async function generateBeforePersisting<T, R>(
  generate: () => Promise<T>,
  persist: (generated: T) => Promise<R>,
): Promise<R> {
  const generated = await generate();
  return persist(generated);
}