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
export const PHASE_LABEL: Record<Phase, string> = {
  before: "Before the course",
  third: "One-third of the way through",
  twothirds: "Two-thirds of the way through",
  after: "After the course",
};

export type GenSpec = { topicFocus: string; level: string };

const SUBJECT_SPECS: Record<Phase, GenSpec> = {
  before: {
    level: "Introductory: use plain language and let a thoughtful newcomer reason from the facts given.",
    topicFocus: "Foundational distinctions among conscious intention, nonconscious influence, conflict, repression, psychic determinism, and alternative explanations. Cases must make uncertainty explicit.",
  },
  third: {
    level: "Early-course: require one clear inference from an observed sequence and one reason for it.",
    topicFocus: "The unconscious; psychic determinism; repression; drives; pleasure and reality principles; structural and topographic models; infantile sexuality and stages; Oedipus complex and conscience; fixation and regression.",
  },
  twothirds: {
    level: "Intermediate: require comparison of two plausible formulations from concrete evidence.",
    topicFocus: "Earlier material plus defense mechanisms, symptom formation, dreams as wish fulfillment, dream work, parapraxes, free association, transference, countertransference, resistance and working through, interpretation and insight.",
  },
  after: {
    level: "Cumulative: use concise integrative cases and require limits or competing explanations.",
    topicFocus: "The full course, including anxiety; narcissism and object relations; mourning, melancholia, and identification; ambivalence; death drive and repetition compulsion; civilization and renunciation; the unconscious in everyday life; post-Freudian revisions; scientific status; and dialogue with modern mind sciences.",
  },
};

const GENERAL_SPECS: Record<Phase, GenSpec> = {
  before: { level: "Accessible, one-step reasoning.", topicFocus: "Neutral everyday cases testing assumptions, inference, source quality, deduction, and generalization." },
  third: { level: "Accessible but slightly more demanding.", topicFocus: "Neutral everyday cases testing assumptions, inference, source quality, deduction, and generalization." },
  twothirds: { level: "Moderately demanding, sometimes two-step.", topicFocus: "Neutral everyday cases testing assumptions, inference, source quality, deduction, and generalization." },
  after: { level: "Demanding multi-step reasoning where appropriate.", topicFocus: "Neutral everyday cases testing assumptions, inference, source quality, deduction, and generalization." },
};

export function genSpecFor(instrument: Instrument, phase: Phase): GenSpec {
  return instrument === "subject" ? SUBJECT_SPECS[phase] : GENERAL_SPECS[phase];
}

const subject = (prompt: string, correct: string, wrong: [string, string, string], modelAnswer: string, skillArea?: SkillArea): DiagItem => ({
  prompt, options: [correct, ...wrong], modelAnswer, skillArea,
});

const SUBJECT_ITEMS: Record<Phase, DiagItem[]> = {
  before: [
    subject("Mara says she wants a promotion but repeatedly forgets only the meetings where her candidacy is discussed. Which conclusion is most disciplined?", "The selective pattern makes conflicting motives worth investigating, while scheduling, stress, and chance remain alternatives.", ["The forgetting proves she unconsciously refuses every promotion.", "Her conscious wish must be false.", "Every forgotten meeting has the same hidden meaning."], "The patterned omission supports inquiry into unconscious conflict but does not prove one cause."),
    subject("After a quarrel, Ivo cannot recall one exchange but vividly remembers the rest. What would best distinguish repression from ordinary forgetting?", "Converging associations, affect, avoidance, or derivative returns linked specifically to the exchange.", ["The analyst's confidence that repression occurred.", "The mere fact that the memory is absent.", "A universal symbolic meaning assigned to the quarrel."], "Repression is better supported by conflict-linked convergent evidence than by a gap alone."),
    subject("A child postpones opening a gift to avoid losing a later celebration. What does the scene best show?", "Immediate satisfaction is delayed and reorganized in view of reality rather than abolished.", ["The child has no wish to open it.", "The reality principle permanently defeats pleasure.", "Waiting proves repression."], "The reality principle mediates the route and timing of satisfaction."),
  ],
  third: [
    subject("Dana wants to take credit for a colleague's idea, fears discovery, and harshly condemns herself for the wish. Which use of the structural model is best?", "Map desire, realistic mediation, and punitive conscience as functions within one conflict.", ["Treat id, ego, and superego as three brain structures.", "Diagnose three separate personalities.", "Assume self-criticism eliminates the wish."], "The structural agencies organize competing functions; they are not anatomy or persons.", "analysis"),
    subject("Ravi recalls a forgotten name after a hint but becomes evasive around the hostile fantasy associated with it. Which distinction fits best?", "The name was preconsciously accessible, whereas the fantasy may be dynamically unconscious if resistance is demonstrated.", ["Both contents are unconscious in exactly the same sense.", "The cue proves the fantasy was repressed.", "Anything not spoken immediately is dynamically unconscious."], "Accessibility after a cue differs from conflict-maintained exclusion.", "analysis"),
    subject("Under acute stress, an independent adult resumes an old reassurance ritual for several days. Which inference is warranted?", "Temporary regression is possible, but its function and alternatives must be examined before inferring broad deterioration.", ["The person has permanently returned to childhood.", "The ritual proves a stage fixation.", "Regression is always pathological."], "Regression can be temporary and context-bound; one behavior does not establish a global developmental claim.", "inference"),
  ],
  twothirds: [
    subject("Before lectures that could bring recognition over a rival, Kai loses his voice; medical assessment is unrevealing and cancellation brings relief. Which formulation best fits?", "The symptom may compromise between being heard and avoiding rivalry, with relief helping maintain it.", ["The symptom directly fulfills only the wish for fame.", "No psychological inquiry is permissible after medical assessment.", "One symbolic meaning is proven by the body part involved."], "The timing, conflict, and relief support a provisional compromise-formation account.", "evaluation"),
    subject("A dream figure has a teacher's face and a parent's voice, while a minor key carries intense fear. Which procedure is strongest?", "Use the dreamer's associations to investigate condensation and displacement without fixed-symbol decoding.", ["Look up the universal meaning of keys.", "Assume the composite figure is a literal memory.", "Treat the manifest story as the complete latent meaning."], "The formal transformations guide association; images do not have context-free keys.", "evaluation"),
    subject("An analyst repeatedly feels sleepy with one animated patient and wants to interpret immediately. What should happen first?", "The analyst should examine personal, physical, contextual, and interactional sources, including in supervision.", ["The feeling proves what the patient makes everyone feel.", "The analyst should disclose the reaction as fact.", "Countertransference has no possible clinical value."], "Countertransference may inform inquiry only after disciplined scrutiny.", "evaluation"),
  ],
  after: [
    subject("After a breakup, Grace condemns herself using the former partner's exact criticisms. What does this pattern most cautiously support?", "Inquiry into identification with the lost person and ambivalence redirected against the self, alongside broader assessment.", ["Proof that all grief is melancholia.", "The conclusion that the former partner caused every symptom.", "A reason to disregard safety and diagnostic assessment."], "The verbal borrowing supports a provisional identification-and-ambivalence formulation, not a total explanation.", "inference"),
    subject("A clinic observes improvement after analytic therapy without comparison data and says repression theory is proven. Which evaluation is best?", "Outcome observation alone establishes neither treatment causation nor the proposed theoretical mechanism.", ["Any improvement validates all psychoanalytic theory.", "Clinical observations can never contribute evidence.", "A larger uncontrolled sample would prove repression."], "Efficacy and mechanism are distinct claims requiring designs that address alternatives.", "evaluation"),
    subject("Subliminal threat words alter reaction times, and a commentator says this proves the dynamic unconscious. What follows?", "The study supports nonconscious influence, but dynamic conflict and motivated exclusion require additional evidence.", ["All meanings of unconscious are scientifically identical.", "Reaction time establishes dream work.", "The result disproves conscious processing entirely."], "Shared vocabulary does not establish identical constructs or mechanisms.", "deduction"),
  ],
};

const GENERAL_BLUEPRINT: DiagItem[] = [
  subject("All archived letters in box A are dated before 1950. This letter came from box A. What follows?", "The letter is dated before 1950.", ["Every pre-1950 letter is in box A.", "The letter was written in 1949.", "Box A contains no copies."], "The stated universal rule licenses only that the letter predates 1950.", "deduction"),
  subject("A survey finds daily walkers report better sleep than non-walkers. Which conclusion is best supported?", "Walking and reported sleep are associated in this sample; causation is not yet established.", ["Walking guarantees sleep.", "Poor sleep causes all inactivity.", "The survey proves a biological mechanism."], "The evidence supports association, not necessity or causal direction.", "inference"),
  subject("A city tests a program in one unusually affluent district and generalizes to all districts. What is the central weakness?", "The sample may not represent districts with different conditions.", ["The sample is invalid because it contains residents.", "No local test can provide evidence.", "Affluent districts never use programs."], "The generalization outruns an unrepresentative sample.", "induction"),
  subject("A manufacturer alone reports that its product is safe. Which next evidence would most strengthen the claim?", "Independent, preregistered studies with appropriate comparison groups and transparent adverse-event reporting.", ["A longer advertisement.", "More testimonials selected by the manufacturer.", "A confident statement from its sales director."], "Independent controlled evidence addresses conflicts and alternatives.", "evaluation"),
  subject("Nora argues, 'The library should extend hours because many students work late.' Which statement is the conclusion?", "The library should extend its hours.", ["Many students work late.", "Students use libraries.", "Late work is difficult."], "The recommendation is the conclusion supported by the stated reason.", "analysis"),
];

const FORMAT_LABEL: Record<DiagFormat, string> = { mcq: "Multiple Choice", hybrid: "Hybrid", written: "Written" };
function instructionsFor(instrument: Instrument, format: DiagFormat): string {
  const stem = instrument === "subject"
    ? "Reason from each concrete psychoanalytic case; distinguish observation, inference, and alternatives rather than reciting definitions"
    : "Reason from the information supplied rather than relying on recall";
  const action = format === "mcq"
    ? "select the single best option"
    : format === "hybrid"
      ? "select the best option and optionally add a short justification"
      : "write a brief reasoned answer in your own words";
  return `${stem}: ${action}. This is unlimited, ungraded practice and never affects the course grade.`;
}

const BASE_CONTENT = PHASE_ORDER.flatMap((phase) => [
  { instrument: "subject" as const, phase, baseTitle: `Psychoanalytic Reasoning Check — ${PHASE_LABEL[phase]}`, items: SUBJECT_ITEMS[phase] },
  { instrument: "general" as const, phase, baseTitle: `General Reasoning Check — ${PHASE_LABEL[phase]}`, items: GENERAL_BLUEPRINT },
]);
const FORMATS: DiagFormat[] = ["mcq", "hybrid", "written"];

export const DIAGNOSTIC_SEED: DiagnosticSeed[] = BASE_CONTENT.flatMap((base) =>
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