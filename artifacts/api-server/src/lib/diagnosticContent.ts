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
  third: "After the option-pricing session",
  twothirds: "After the volatility session",
  after: "After the intensive",
};

export type GenSpec = { topicFocus: string; level: string };

const SUBJECT_SPECS: Record<Phase, GenSpec> = {
  before: {
    level: "Introductory: use plain language and let a thoughtful newcomer reason from the facts given.",
    topicFocus: "Option premiums, intrinsic and time value, expiration, stock price, and strike. Define any needed term in the question and make uncertainty explicit.",
  },
  third: {
    level: "Early-course: require one clear inference from an observed market scenario and one reason for it.",
    topicFocus: "The five option-pricing inputs, implied volatility, Black-Scholes expected payoff, and delta and gamma. Ground every question in a concrete options case.",
  },
  twothirds: {
    level: "Intermediate: require direct application of the volatility comparison to a concrete case.",
    topicFocus: "Theta, vega, time decay, volatility crush, long- versus short-dated options, implied versus realized volatility, and the volatility risk premium.",
  },
  after: {
    level: "Cumulative: use concise cases that combine the course's pricing and volatility ideas.",
    topicFocus: "The complete two-session course: option value, the Greeks, implied versus realized volatility, the volatility risk premium, and why a correct directional view can still lose money.",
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
    subject("A call costs $8. The stock is $55 and the strike is $50. How much of the premium is intrinsic value, and what is the rest?", "It has $5 of intrinsic value and $3 of time value.", ["It has $8 of intrinsic value and no time value.", "It has no intrinsic value because the option has not expired.", "It has $3 of intrinsic value and $5 of time value."], "A call's intrinsic value is stock price minus strike when positive; the remaining premium is time value."),
    subject("A call has no intrinsic value and one month remains before expiration. What happens to its time value as expiration approaches if nothing else changes?", "Time value generally shrinks because less time remains for a favorable stock move.", ["Time value becomes intrinsic value automatically.", "Time value grows because expiration is closer.", "The option's buyer receives the original premium back."], "Time value reflects the remaining opportunity for movement and reaches zero at expiration."),
    subject("A trader can observe the stock price, strike, expiration, and interest rate but wants to know the volatility embedded in an option's market price. What can be inferred?", "Implied volatility can be solved backward from the option price using the other pricing inputs.", ["Future volatility is known with certainty.", "Realized volatility must equal the option's implied volatility.", "The option price contains no information about volatility."], "Implied volatility is the volatility value that makes a pricing formula reproduce the market price."),
  ],
  third: [
    subject("A call has a delta of 0.50. If the stock rises by $1 and other inputs stay fixed, what is the approximate immediate option-price change?", "The call gains about $0.50; gamma describes how its delta may change as the stock moves.", ["The call gains exactly $1.50.", "The call's price cannot change until expiration.", "The call loses about $0.50 because delta measures time decay."], "Delta estimates the option's price sensitivity to a $1 stock move, while gamma measures the change in delta.", "inference"),
    subject("A near-expiration, at-the-money call has unusually high gamma. What does this imply about a small stock-price move?", "The option's delta can change quickly, so its directional sensitivity may shift sharply.", ["The option's time value can no longer change.", "Its implied volatility is guaranteed to rise.", "Its seller's potential loss is capped at the premium received."], "Gamma measures how fast delta changes; near-expiration at-the-money options can have especially high gamma.", "analysis"),
    subject("A trader buys a call before earnings. The stock rises 5%, but implied volatility falls sharply afterward. How can the call lose value?", "Delta helps the option as the stock rises, but a vega loss from falling implied volatility can outweigh that gain.", ["Vega measures only the effect of the stock's move.", "A call must gain whenever the stock rises.", "Theta reverses direction after earnings and raises the option price."], "Option value reflects multiple sensitivities; falling implied volatility can offset the favorable delta effect.", "evaluation"),
  ],
  twothirds: [
    subject("A trader buys short-dated options because they are inexpensive. The stock does not move quickly, and the options lose value each day. What best explains the loss?", "Theta erodes time value as expiration approaches, and short-dated options can be especially exposed to that decay.", ["Delta guarantees a gain if the stock eventually moves.", "Vega prevents time value from declining.", "Intrinsic value increases automatically with each day."], "Theta measures time decay; short-dated options can lose much of their value if the expected move does not arrive soon.", "evaluation"),
    subject("After a crash, an investor's call rises only slightly when the stock rebounds. Panic has faded and implied volatility has dropped. Which explanation best fits?", "Delta contributed to the gain, but a vega loss from falling implied volatility and theta decay offset much of it.", ["The rebound proves that the option's intrinsic value is zero.", "Implied volatility and vega do not affect call prices.", "Realized volatility must equal the call's delta."], "A post-crash volatility contraction can reduce an option's premium even when the stock moves favorably.", "evaluation"),
    subject("A stock's options imply 90% volatility while its realized volatility over the past month was 50%. What is the most careful conclusion?", "The option is priced for more movement than occurred recently, but past realized volatility does not guarantee what happens next.", ["Future realized volatility must be exactly 50%.", "The option seller has a guaranteed profit.", "The implied volatility is the stock's realized movement."], "IV is forward-looking and RV is backward-looking; the gap informs price but does not guarantee an outcome.", "inference"),
  ],
  after: [
    subject("A trader sells options and collects small premiums for several months, then suffers a very large loss during a sudden market shock. Which course idea best accounts for this pattern?", "The volatility risk premium can reward sellers on average while leaving them exposed to rare, severe volatility spikes.", ["A positive delta guarantees that selling options is profitable.", "Implied volatility always remains below realized volatility.", "The loss proves that option premiums have no pricing logic."], "Option sellers may collect premium frequently but carry crash risk that can outweigh many smaller gains.", "induction"),
    subject("An investor says a strategy must be safe because it earned a premium in each of the last six months. What is the strongest evaluation?", "Six calm periods do not rule out rare losses; the conclusion ignores the seller's exposure to a sudden volatility spike.", ["The strategy is safe because every month was profitable.", "The strategy cannot be assessed without knowing the trader's age.", "A crash would affect buyers only, not option sellers."], "A short run of small gains is weak evidence about a strategy with infrequent, potentially large losses.", "evaluation"),
    subject("A call buyer sees IV at 110% and recent RV around 70% for a leveraged fund. Which conclusion follows most carefully?", "The option premium reflects more movement than the recent month delivered, but the gap is not a guarantee that future volatility will stay low.", ["The call is certain to lose money.", "The next month's realized volatility must be 70%.", "The option seller cannot lose while IV exceeds RV."], "The comparison is useful for assessing the price of movement but is not a forecast guarantee.", "deduction"),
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
    ? "Reason from each concrete options or volatility case; distinguish the observed price changes, the relevant Greeks, and what remains uncertain"
    : "Reason from the information supplied rather than relying on recall";
  const action = format === "mcq"
    ? "select the single best option"
    : format === "hybrid"
      ? "select the best option and optionally add a short justification"
      : "write a brief reasoned answer in your own words";
  return `${stem}: ${action}. This is unlimited, ungraded practice and never affects the course grade.`;
}

const BASE_CONTENT = PHASE_ORDER.flatMap((phase) => [
  { instrument: "subject" as const, phase, baseTitle: `Options and Volatility Check — ${PHASE_LABEL[phase]}`, items: SUBJECT_ITEMS[phase] },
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