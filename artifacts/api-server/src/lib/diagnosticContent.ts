import { course } from "./courseFiles";
// Blueprint and deterministic fallback content for the ungraded diagnostics.
// Subject items use brief cases and require an evidential inference rather than
// definition recall. Correct options are authored first and rotated at seed time.

export type SkillArea = "analysis" | "inference" | "evaluation" | "deduction" | "induction";
export type Instrument = "subject" | "general";
export type Phase = "before" | "third" | "twothirds" | "after";
export type DiagFormat = "mcq" | "hybrid" | "written";

export type DiagItem = {
  prompt: string;
  options: string[];
  modelAnswer: string;
  skillArea?: SkillArea;
};

export type DiagnosticSeed = {
  instrument: Instrument;
  phase: Phase;
  format: DiagFormat;
  title: string;
  subtitle: string;
  instructions: string;
  items: DiagItem[];
};

export const PHASE_ORDER: Phase[] = ["before", "third", "twothirds", "after"];
export type GenSpec = { topicFocus: string; level: string };

export function genSpecFor(instrument: Instrument, phase: Phase): GenSpec {
  const d = course().diagnostics;
  return instrument === "subject" ? d.subjectSpecs[phase] : d.generalSpecs[phase];
}

const FORMAT_LABEL: Record<DiagFormat, string> = { mcq: "Multiple Choice", hybrid: "Hybrid", written: "Written" };
function instructionsFor(instrument: Instrument, format: DiagFormat): string {
  const stem = instrument === "subject"
    ? course().diagnostics.subjectInstructions
    : "Reason from the information supplied rather than relying on recall";
  const action = format === "mcq"
    ? "select the single best option"
    : format === "hybrid"
      ? "select the best option and optionally add a short justification"
      : "write a brief reasoned answer in your own words";
  return `${stem}: ${action}. This is unlimited, ungraded practice and never affects the course grade.`;
}

export function diagnosticSeed(): DiagnosticSeed[] {
const {subject, diagnostics: {labels: PHASE_LABEL, subjectItems: SUBJECT_ITEMS, generalItems: GENERAL_BLUEPRINT}} = course();
const BASE_CONTENT = PHASE_ORDER.flatMap((phase) => [
  { instrument: "subject" as const, phase, baseTitle: `${subject} Check — ${PHASE_LABEL[phase]}`, items: SUBJECT_ITEMS[phase] },
  { instrument: "general" as const, phase, baseTitle: `General Reasoning Check — ${PHASE_LABEL[phase]}`, items: GENERAL_BLUEPRINT },
]);
const FORMATS: DiagFormat[] = ["mcq", "hybrid", "written"];

return BASE_CONTENT.flatMap((base) =>
  FORMATS.map((format) => ({
    instrument: base.instrument,
    phase: base.phase,
    format,
    title: `${base.baseTitle} · ${FORMAT_LABEL[format]}`,
    subtitle: PHASE_LABEL[base.phase],
    instructions: instructionsFor(base.instrument, format),
    items: base.items,
  })),
);
}
