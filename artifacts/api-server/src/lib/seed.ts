import { db } from "@workspace/db";
import {
  topicsTable,
  lecturesTable,
  assignmentsTable,
  problemsTable,
  seedMetaTable,
} from "@workspace/db";
import { eq, sql, and, like, notInArray } from "drizzle-orm";
import { logger } from "./logger";

// Bump whenever curriculum content changes. A mismatch transactionally replaces
// stale course and diagnostic rows, allowing existing databases to self-heal.
const SEED_CONTENT_VERSION = "2026-08-25-basic-tenets-psychoanalysis-v2";

type SeedTopic = {
  slug: string;
  title: string;
  weekNumber: number;
  blurb: string;
  lectureTitle: string;
  body: string;
  bodyMedium: string;
  bodyLong: string;
};

type TopicSource = {
  slug: string;
  title: string;
  thesis: string;
  distinctions: string;
  caseStudy: string;
  criticalNote: string;
};

const TOPIC_SOURCES: TopicSource[] = [
  { slug: "the-unconscious", title: "The unconscious: most of the mind is hidden from the mind", thesis: "Psychoanalysis proposes that most of the mind is hidden from the mind: wishes, conflicts, memories, and fantasies can remain outside awareness while shaping thought and action.", distinctions: "The dynamic unconscious is not merely information that is unattended or temporarily forgotten; it is defined by conflict and resistance to becoming conscious.", caseStudy: "Elena repeatedly overlooks invitations from a colleague whom she consciously admires. Inquiry would examine the pattern, its emotional context, and competing wishes rather than treating the omission as transparent proof of one hidden cause.", criticalNote: "An unconscious interpretation is a hypothesis constrained by recurring evidence, not a license to disregard the person's account." },
  { slug: "psychic-determinism", title: "Psychic determinism: nothing mental is accidental", thesis: "Psychic determinism approaches mental events as intelligible products of prior associations, motives, and conflicts: nothing mental is accidental in the sense of being beyond inquiry.", distinctions: "Intelligibility does not entail simple one-to-one causation: an act may be overdetermined by several converging meanings, and physical or social causes remain relevant.", caseStudy: "Marcus misses only the meetings at which his promotion will be discussed. The analytic question is why this selective pattern occurs now, while ordinary explanations such as scheduling and fatigue are also tested.", criticalNote: "The principle organizes inquiry; it does not prove that every detail has a recoverable symbolic meaning." },
  { slug: "repression", title: "Repression: the mind actively keeps knowledge from itself", thesis: "Repression names the process by which the mind actively keeps conflict-laden knowledge from itself while derivatives may return in affect, symptoms, dreams, or displaced ideas.", distinctions: "It differs from conscious suppression, which is a deliberate decision to postpone a thought, and from ordinary forgetting without evidence of conflict.", caseStudy: "After a painful rivalry, Noor cannot recall a decisive quarrel yet becomes tense whenever the rival's name arises. An analyst would study the link while avoiding the circular claim that every memory gap proves repression.", criticalNote: "A defensible formulation depends on convergent patterns and must remain revisable." },
  { slug: "drives", title: "Drives: wish, want, and the engine of mental life", thesis: "Drive theory models wish, want, and the engine of mental life as persistent bodily demands upon psychic life through a source, pressure, aim, and object.", distinctions: "A drive is not identical to a fixed biological instinct: its object and route of satisfaction may vary, combine, reverse, or become sublimated.", caseStudy: "Sam's competitive energy moves from direct confrontation into exacting artistic work. The case invites analysis of transformed aims and objects rather than a moral division between good and bad impulses.", criticalNote: "Drive language is a metapsychological model whose explanatory reach and biological status remain contested." },
  { slug: "pleasure-reality-principles", title: "The pleasure principle and the reality principle", thesis: "The pleasure principle describes pressure toward immediate tension reduction, whereas the reality principle permits delay, detour, and frustration in view of external conditions.", distinctions: "Reality does not abolish pleasure; it reorganizes the route and timing by which satisfaction is pursued.", caseStudy: "A child wants to open a birthday gift immediately but waits after imagining the consequences and the later celebration. The delay illustrates mediated satisfaction, not the disappearance of desire.", criticalNote: "Clinical reasoning should identify the conflict and compromise rather than label all impulsivity as domination by one principle." },
  { slug: "structural-model", title: "Id, ego, superego: the structural model", thesis: "The structural model represents conflict among id, ego, and superego functions: pressure for satisfaction, mediation with reality, and internalized prohibition or ideals.", distinctions: "These are theoretical agencies or functions, not anatomical brain regions, fixed personality types, or three independently acting persons.", caseStudy: "Dana wants to claim a colleague's idea, fears discovery, and then condemns even having the wish. The model maps desire, realistic constraint, and punitive self-judgment within one conflict.", criticalNote: "Structural terms are useful only when they clarify a case more precisely than ordinary description." },
  { slug: "topographic-model", title: "Conscious, preconscious, unconscious: the topographic model", thesis: "The topographic model distinguishes conscious, preconscious, and unconscious systems according to accessibility and the processes governing mental contents.", distinctions: "Preconscious material can ordinarily become conscious with attention; dynamically unconscious material encounters resistance and follows primary-process transformations.", caseStudy: "Ravi retrieves an acquaintance's name after a cue but cannot readily articulate the hostile fantasy linked to forgetting it. The two absences call for different accounts of accessibility.", criticalNote: "The map is conceptual rather than a literal geography of the brain." },
  { slug: "infantile-sexuality-stages", title: "Infantile sexuality and the stages of development", thesis: "Classical theory holds that bodily pleasure, attachment, and conflict develop from infancy and are organized in oral, anal, phallic, latency, and genital formulations.", distinctions: "Infantile sexuality refers broadly to pleasure and attachment, not adult genital sexuality; stages are theoretical organizations rather than rigid calendars.", caseStudy: "A caregiver turns toilet training into a struggle over control and approval. A careful formulation may examine autonomy, retention, and relationship patterns without predicting a fixed adult character from one episode.", criticalNote: "Stage theory is historically influential and culturally contested; contemporary use requires developmental evidence and caution." },
  { slug: "oedipus-complex-conscience", title: "The Oedipus complex and the formation of conscience", thesis: "The Oedipal formulation links triangular desire, rivalry, prohibition, identification, and the formation of conscience or superego.", distinctions: "It should not be reduced to a literal wish or one universal family arrangement; its broader concern is how a child negotiates exclusivity, limits, and identification.", caseStudy: "Leo alternates between competing with and imitating a parent while seeking exclusive closeness with the other. Analysis would consider how prohibition and identification organize guilt and ideals.", criticalNote: "Claims of universality have been revised in light of varied kinship, gender, and cultural structures." },
  { slug: "fixation-regression", title: "Fixation and regression", thesis: "Fixation denotes enduring investment in an earlier mode of satisfaction or conflict; regression denotes a return to earlier modes under strain.", distinctions: "Regression may be temporary, adaptive, or creative and does not necessarily imply global deterioration.", caseStudy: "During an exhausting relocation, an otherwise independent adult seeks unusually childlike reassurance and resumes an old ritual. The temporal link supports a hypothesis of regression, while its function must still be assessed.", criticalNote: "Developmental labels should explain a change in organization, not demean the person." },
  { slug: "defense-mechanisms", title: "Defense mechanisms: denial, projection, reaction formation, sublimation, rationalization", thesis: "Defenses are operations that manage conflict and affect: denial refuses an intolerable aspect of reality; projection attributes a disowned impulse to another; reaction formation adopts an exaggerated opposite; sublimation redirects an aim into valued work; and rationalization supplies acceptable reasons after the fact.", distinctions: "A defense is inferred from what it does in context; the same outward behavior can serve different functions, and defenses range from costly to adaptive.", caseStudy: "After receiving criticism, Imani insists the supervisor is secretly envious and then becomes excessively complimentary. Projection and reaction formation are possibilities to test against the wider pattern; a separate case might show denial of a loss, sublimation into art, or rationalization of a withdrawal.", criticalNote: "Naming a defense is not an explanation unless the threatening wish or affect and the defensive consequence are shown." },
  { slug: "symptom-formation", title: "Symptom formation: the symptom as compromise", thesis: "A symptom may be understood as a compromise formation that both expresses and disguises a forbidden wish while also serving defensive and relational functions.", distinctions: "The symptom is neither pure disease signal nor direct wish fulfillment; it can be overdetermined and can bring both suffering and secondary gain.", caseStudy: "Kai loses his voice before presentations that could bring recognition and rivalry. A formulation examines bodily causes first, then how the symptom avoids exposure while expressing a conflict about being heard.", criticalNote: "Psychodynamic meaning complements rather than replaces appropriate medical assessment." },
  { slug: "dreams-wish-fulfillment", title: "Dreams as wish fulfillment: manifest content and latent content", thesis: "Classical dream theory treats dreams as disguised fulfillments of wishes, distinguishing remembered manifest content from latent dream thoughts, including wishes transformed by anxiety, punishment, or conflict.", distinctions: "An unpleasant dream may stage punishment or failed disguise rather than straightforward gratification; manifest content is not a literal transcription of latent content.", caseStudy: "Before an award decision, Mei dreams that she arrives after the ceremony and feels relieved. Her own associations might reveal relief from rivalry or scrutiny, but the image alone does not settle the wish.", criticalNote: "Interpretation must follow the dreamer's associations rather than a universal symbol dictionary." },
  { slug: "dream-work", title: "Dream work: condensation, displacement, symbolization, secondary revision", thesis: "Dream work describes transformations from latent thoughts to manifest narrative through condensation, displacement, symbolization or representability, and secondary revision.", distinctions: "Condensation fuses several thoughts in one image; displacement transfers intensity; symbolization makes thought representable; and secondary revision gives the remembered dream a smoother narrative. Interpretation attempts the reverse movement but cannot simply decode fixed symbols.", caseStudy: "Omar dreams of one stern teacher whose face combines two relatives, while a minor lost key carries intense dread and the recalled story is unusually coherent. Condensation, displacement, symbolization, and secondary revision organize questions for association.", criticalNote: "Formal mechanisms suggest lines of inquiry but do not independently validate a latent interpretation." },
  { slug: "parapraxes", title: "Parapraxes: slips, errors, and forgetting as evidence", thesis: "Slips of speech, errors, forgetting, misreading, and bungled actions may be evidence of interference between an intended act and a competing tendency.", distinctions: "A parapraxis is not established merely because an error occurred; fatigue, language frequency, attention, and chance are rival explanations.", caseStudy: "At a farewell dinner, Priya thanks everyone for attending the 'relief' instead of the 'reception' after privately resenting the departing manager. The contextual convergence makes conflict worth exploring, not proven.", criticalNote: "Responsible inference weighs repetition, association, and alternatives." },
  { slug: "free-association", title: "Free association and the fundamental rule", thesis: "Free association follows the fundamental rule that the patient should report thoughts without selecting for relevance, propriety, or coherence so that patterns and resistances can emerge.", distinctions: "It is not literally association without constraint: shame, censorship, transference, language, and the analyst's interventions shape what can be said.", caseStudy: "Asked what comes to mind about a missed appointment, Tessa moves from traffic to a childhood punishment and then abruptly calls the material silly. Both the chain and the dismissal become data.", criticalNote: "The method requires attentive listening, not extraction of a predetermined hidden answer." },
  { slug: "transference", title: "Transference: the past replayed on the analyst", thesis: "Transference is the replay and reorganization of expectations, affects, and relationship patterns from the past on the analyst within the analytic relationship.", distinctions: "It is not simply mistaken projection onto a blank analyst; current features of the analyst and setting also contribute to the interaction.", caseStudy: "When the analyst reschedules once, Andre becomes certain he is being discarded and withdraws before asking why. The intensity and recurring pattern support exploration of abandonment expectations in the here-and-now.", criticalNote: "Interpretation must acknowledge actual events and the analyst's role rather than attributing everything to the patient." },
  { slug: "countertransference", title: "Countertransference", thesis: "Countertransference comprises the analyst's emotional and embodied responses, arising from personal history, the patient's communications, and the jointly created situation.", distinctions: "It may provide information but is never self-validating; supervision and reflection distinguish possible clinical signal from the analyst's unresolved conflict.", caseStudy: "A usually punctual analyst repeatedly feels sleepy only with one highly animated patient. Before interpreting the sleepiness, the analyst examines fatigue, medication, boredom, induced affect, and personal associations.", criticalNote: "The response becomes useful through disciplined scrutiny, not enactment." },
  { slug: "resistance-working-through", title: "Resistance and working through", thesis: "Resistance names processes that oppose awareness or change; working through is the repeated examination of those processes across situations and time.", distinctions: "Resistance is not mere stubbornness, and intellectual agreement with one interpretation is not equivalent to durable change.", caseStudy: "Nadia agrees that criticism evokes old humiliation, yet repeatedly cancels after supportive sessions. Working through traces the pattern, its protective purpose, and its recurrence in the treatment relationship.", criticalNote: "The concept should not be used to immunize the analyst from disagreement or criticism." },
  { slug: "interpretation-insight", title: "Interpretation and insight as the mechanism of cure", thesis: "Interpretation links present material, defense, affect, and possible unconscious meaning; insight involves affectively usable recognition and has classically been treated as a mechanism of cure rather than verbal assent alone.", distinctions: "A technically plausible interpretation can be mistimed, overly certain, or therapeutically inert; explanation and change are related but not identical.", caseStudy: "An analyst tells Ben that his joking wards off grief. Ben can repeat the idea but continues laughing whenever loss is mentioned. The sequence calls for closer work with affect and timing rather than declaring insight complete.", criticalNote: "Interpretations are proposals evaluated by fit, subsequent associations, and clinical effect." },
  { slug: "anxiety", title: "Anxiety: signal anxiety and its sources", thesis: "Psychoanalytic theories treat anxiety as affect tied to danger, conflict, helplessness, loss, or anticipated punishment; signal anxiety warns of these sources and mobilizes defense.", distinctions: "Signal anxiety anticipates danger and prompts defense, whereas overwhelming automatic anxiety reflects a breakdown in binding or regulation.", caseStudy: "Before asking for a raise, Sofia develops dread and begins listing reasons she does not deserve one. The sequence may show anxiety signaling anticipated retaliation and recruiting self-criticism as defense.", criticalNote: "Psychodynamic formulation should coexist with assessment of medical, situational, and other psychological contributors." },
  { slug: "narcissism-object-relations", title: "Narcissism and object relations", thesis: "Theories of narcissism and object relations examine investment in self and others, internalized relationship patterns, self-esteem regulation, dependency, and recognition.", distinctions: "An object is a person as psychically represented, not an inert thing; healthy narcissistic investment differs from a categorical insult or diagnosis.", caseStudy: "After mild disagreement, Victor shifts from idealizing a mentor to describing her as entirely worthless. The pattern invites inquiry into splitting, self-esteem injury, and difficulty integrating mixed qualities.", criticalNote: "Contemporary formulations avoid using narcissism as a moral label." },
  { slug: "mourning-melancholia-identification", title: "Mourning, melancholia, and identification", thesis: "Classical theory contrasts mourning's gradual reorganization after loss with melancholic self-attack in which identification with the lost object turns ambivalence against the self.", distinctions: "Ordinary grief is not pathology, and the historical concept of melancholia does not map exactly onto every modern depressive diagnosis.", caseStudy: "After a painful breakup, Grace moves from criticizing her former partner to condemning herself in the partner's exact phrases. Identification and redirected ambivalence may clarify the shift without replacing diagnostic assessment.", criticalNote: "Culture, attachment, duration, impairment, and safety must be considered." },
  { slug: "ambivalence", title: "Ambivalence and the conflict of opposed wishes", thesis: "Ambivalence is the conflict of opposed wishes: the coexistence of love and hate, dependence and protest, or other opposed attitudes toward the same person or aim.", distinctions: "It is more than indecision between external options; the conflict concerns simultaneous investments that can generate guilt, reversal, or compromise.", caseStudy: "Eli cares devotedly for an ill parent yet repeatedly forgets minor errands and feels disproportionate guilt. The formulation can hold affection and resentment together instead of choosing one as the whole truth.", criticalNote: "Acknowledging mixed feeling avoids both moral condemnation and sentimental simplification." },
  { slug: "death-drive-repetition-compulsion", title: "The death drive and repetition compulsion", thesis: "Repetition compulsion describes the recurrence of painful patterns that do not fit a simple search for pleasure; the death drive was Freud's speculative account of a tendency toward unbinding or return to an inorganic state.", distinctions: "Observed repetition and the metaphysical drive proposed to explain it are not the same claim, and repetition may also reflect mastery, attachment, learning, or environmental constraint.", caseStudy: "Despite consciously wanting stable friendships, June repeatedly provokes rejection just as closeness develops. Analysis studies the enacted pattern and alternatives before invoking a universal drive.", criticalNote: "The death drive remains among psychoanalysis's most controversial hypotheses." },
  { slug: "civilization-renunciation", title: "Civilization and the cost of instinctual renunciation", thesis: "Psychoanalytic social theory examines how civilization requires instinctual renunciation—limits on aggression and immediate satisfaction—producing security, cooperation, guilt, and discontent.", distinctions: "Civilization is not simply repression imposed from outside: prohibitions are internalized, unequally distributed, contested, and partly enabling.", caseStudy: "A research group gains trust through authorship rules, yet members resent restrictions on individual credit and police one another harshly. The case shows both cooperative gain and psychic cost.", criticalNote: "Social arrangements and power relations cannot be reduced to intrapsychic conflict." },
  { slug: "unconscious-everyday-life", title: "The unconscious in everyday life: jokes, art, and religion", thesis: "Everyday habits, jokes, art, religion, humor, choices, omissions, and recurring interactions can display meanings and conflicts that exceed conscious intention.", distinctions: "Jokes may permit disguised expression, art may sublimate and stage conflict, and religion may organize wish, authority, guilt, and consolation; none should be reduced to one hidden meaning. An analytic stance seeks patterns across context and association rather than treating every preference or mistake as a symptom.", caseStudy: "Lina repeatedly chooses seats nearest the exit only in meetings with one senior colleague, while denying any concern. The selective pattern supports curiosity about safety and authority but not a predetermined interpretation.", criticalNote: "Ordinary-life interpretation should preserve uncertainty and respect privacy and culture." },
  { slug: "post-freudian-revisions", title: "Post-Freudian revisions: Jung, Adler, Klein, Lacan", thesis: "Post-Freudian revisions include Jung's analytical psychology and collective-unconscious formulations, Adler's individual psychology and concern with inferiority and social interest, Klein's object relations and early phantasy, and Lacan's account of language, desire, and the symbolic order.", distinctions: "These schools overlap and disagree about motivation, development, technique, neutrality, and the analyst's participation; they are not one linear replacement for Freud.", caseStudy: "A patient fears abandonment after inconsistent care. A Jungian, Adlerian, Kleinian, and Lacanian formulation may each foreground different evidence, concepts, and interventions.", criticalNote: "Rigorous comparison states what each model explains, what evidence it uses, and where it risks reduction." },
  { slug: "scientific-status", title: "The scientific status of psychoanalysis: evidence, testability, critique", thesis: "Debate over the scientific status of psychoanalysis concerns evidence, testability, causal inference, operationalization, replication, clinical evidence, hermeneutic understanding, outcome research, and philosophical critique.", distinctions: "Claims about therapeutic efficacy, developmental mechanisms, and metapsychology require different evidence; confirming an outcome does not validate every theoretical explanation.", caseStudy: "A clinic reports improvement after analytic therapy without a comparison group and concludes that repression theory is proven. The outcome observation cannot by itself establish causation or validate the proposed mechanism.", criticalNote: "Fair appraisal treats critique seriously while avoiding both blanket dismissal and insulation from disconfirming evidence." },
  { slug: "psychoanalysis-modern-mind-sciences", title: "Psychoanalysis and the modern mind sciences", thesis: "Dialogue with cognitive science, affective neuroscience, developmental psychology, memory research, and computational approaches compares accounts of nonconscious processing, prediction, emotion, attachment, and change.", distinctions: "A shared term such as unconscious does not guarantee that disciplines refer to the same construct, level of explanation, or evidence.", caseStudy: "An experiment finds subliminal priming, and a commentator claims it proves dynamic repression. The finding supports nonconscious influence but additional evidence is needed for conflict, defense, and motivated exclusion.", criticalNote: "Productive integration specifies bridges, mismatches, and tests rather than retrofitting new findings as automatic confirmation." },
];

function makeTopic(source: TopicSource): SeedTopic {
  const body = `# ${source.title}

${source.thesis}

## A concrete case

${source.caseStudy}

## Required distinction

${source.distinctions}

## Critical discipline

${source.criticalNote}`;
  const bodyMedium = `# ${source.title}

## Central proposition

${source.thesis} The concept should be used to organize evidence about sequence, conflict, affect, and relationship—not as a free-standing label.

## Conceptual boundaries

${source.distinctions} A formal formulation states the observed material first, identifies the proposed mechanism second, and names plausible alternatives.

## Worked case

${source.caseStudy} A strong analysis explains which details support the hypothesis, what would count against it, and what further associations or observations are needed.

## Method and limits

Psychoanalytic claims vary in level: some describe clinical patterns, some propose developmental mechanisms, and some are broad metapsychological hypotheses. They should not all be treated as if they had the same evidential status. ${source.criticalNote}`;
  const bodyLong = `# ${source.title}

## Place in psychoanalytic theory

${source.thesis} In formal psychoanalytic reasoning, the task is not merely to assign a term. It is to reconstruct a pattern: what precipitates an event, which wishes and prohibitions conflict, how affect is managed, what repeats, and what consequences preserve the arrangement.

## Necessary distinctions

${source.distinctions} This distinction prevents circular interpretation. If every possible response were counted as confirmation, the concept would explain nothing. The analyst therefore compares hypotheses and remains attentive to biological, cognitive, interpersonal, social, and cultural explanations.

## Case analysis

${source.caseStudy}

The case does not authorize a diagnosis from one incident. The disciplined next step is to ask for the person's associations, examine recurrences across settings, attend to changes in affect, and test whether an interpretation integrates more evidence with fewer unsupported assumptions. A useful formulation also notes what remains unknown.

## Technique, ethics, and evidence

Interpretation is collaborative and fallible. It should be timed to what the person can examine, distinguish actual events from transferred expectations, and avoid converting disagreement into supposed proof of resistance. ${source.criticalNote}

## Questions for rigorous use

When applying this tenet, ask: What is directly observed? What process is inferred? Which competing account fits the same facts? What further evidence would discriminate among them? What clinical or ethical cost would follow from getting the interpretation wrong? These questions preserve psychoanalysis as disciplined inquiry rather than symbolic guesswork.`;
  return {
    slug: source.slug,
    title: source.title,
    weekNumber: 1,
    blurb: source.thesis,
    lectureTitle: source.title,
    body,
    bodyMedium,
    bodyLong,
  };
}

const TOPICS: SeedTopic[] = TOPIC_SOURCES.map(makeTopic);

type SeedAssignment = {
  kind: "homework" | "test" | "midterm" | "final";
  title: string;
  weekNumber: number;
  isTimed: boolean;
  timeLimitMinutes: number | null;
  instructions: string;
  problems: Array<{
    topicSlug: string;
    prompt: string;
    correctAnswer: string;
    explanation: string;
    hint?: string;
  }>;
};

const ASSIGNMENTS: SeedAssignment[] = [
  {
    kind: "homework",
    title: "Homework 1 — Unconscious conflict and defense",
    weekNumber: 1,
    isTimed: false,
    timeLimitMinutes: null,
    instructions: "Analyze each concrete case in 3–5 reasoned sentences. Distinguish observation from inference and consider at least one alternative; definitions and unsupported labels do not receive credit.",
    problems: [
      {
        topicSlug: "repression",
        prompt: "After a bitter dispute with her sister, Amara cannot recall the final conversation, yet develops marked tension whenever the sister's neighborhood is mentioned. Her clinician immediately declares the memory repressed. Assess that inference and explain what additional evidence would make a repression formulation more defensible. (3–5 sentences.)",
        correctAnswer: "The selective tension makes conflict-linked exclusion a reasonable hypothesis, but a memory gap alone does not prove repression. The clinician should elicit Amara's associations, examine whether related derivatives recur in dreams, slips, avoidance, or treatment, and consider ordinary forgetting, trauma-related processes, and medical factors. Repression becomes more defensible if converging evidence shows motivated exclusion and derivative return rather than merely absent recall.",
        explanation: "Full credit treats repression as a testable formulation, uses the case evidence, and names meaningful alternatives.",
      },
      {
        topicSlug: "defense-mechanisms",
        prompt: "When Chen receives mild criticism, he says his supervisor is unbearably hostile and then spends the day praising her judgment to colleagues. Formulate how projection and reaction formation might work together here, and state why the behavior alone cannot establish either defense. (3–5 sentences.)",
        correctAnswer: "Chen may disown his own hostility by locating it in the supervisor, while exaggerated praise may transform an unacceptable negative attitude into its opposite. The sequence and disproportion support those hypotheses, but the supervisor may actually have behaved harshly and praise may serve another interpersonal purpose. Repetition, Chen's associations, affect, and the wider relationship are needed before assigning the defenses.",
        explanation: "Full credit links each proposed defense to a function and preserves uncertainty about actual events and alternatives.",
      },
    ],
  },
  {
    kind: "homework",
    title: "Homework 2 — Dreams, treatment, and relationship",
    weekNumber: 1,
    isTimed: false,
    timeLimitMinutes: null,
    instructions: "Analyze each treatment vignette in 3–5 sentences. Use the patient's associations and the interactional sequence rather than fixed-symbol decoding or terminology recall.",
    problems: [
      {
        topicSlug: "dream-work",
        prompt: "On the night before a promotion decision, Leila dreams that a teacher with her father's voice locks a tiny trophy in an enormous cupboard. She associates the teacher with humiliation, her father with demanding achievement, and the cupboard with relief that nobody can inspect the trophy. Explain how condensation and displacement organize the dream without claiming a final decoding. (3–5 sentences.)",
        correctAnswer: "The composite teacher with the father's voice condenses figures connected with judgment and achievement. The dream displaces intense conflict onto the small trophy and oversized cupboard, shifting attention from promotion and scrutiny into representable objects. Leila's relief suggests that concealment may fulfill a wish to escape evaluation, but further associations are required because the images do not carry fixed meanings.",
        explanation: "Full credit uses the supplied associations to explain at least two dream-work operations and keeps the interpretation provisional.",
      },
      {
        topicSlug: "transference",
        prompt: "After her analyst reschedules one appointment with notice, Rosa becomes certain she is unwanted, stops asking questions, and says she will leave before she can be dismissed. The analyst knows that Rosa has described similar departures from close friendships. Formulate the transference while also accounting for the analyst's real action. (3–5 sentences.)",
        correctAnswer: "The rescheduling is a real disappointment, so the analyst should acknowledge its impact rather than call Rosa's response imaginary. Its intensity and repetition suggest that an expectation of rejection has reorganized the present event and prompted a protective withdrawal. The analyst can explore the here-and-now sequence collaboratively, including whether features of the treatment contributed to it.",
        explanation: "Full credit integrates repetition with present reality and avoids treating transference as a unilateral error.",
      },
    ],
  },
  {
    kind: "test",
    title: "Course Test — Basic Tenets of Psychoanalysis",
    weekNumber: 1,
    isTimed: true,
    timeLimitMinutes: 20,
    instructions: "Timed. Analyze each concrete case in 4–6 sentences. Explain the evidential path from observation to psychoanalytic formulation and its limits. Pasting is disabled; keystrokes are screened for AI use.",
    problems: [
      {
        topicSlug: "symptom-formation",
        prompt: "Mateo repeatedly loses his voice before public lectures that could bring recognition over a senior colleague. Medical examination finds no current organic cause. He reports wanting the recognition, fearing retaliation, and feeling relieved when the lecture is cancelled. Analyze the symptom as a possible compromise formation without reducing it to a single wish. (4–6 sentences.)",
        correctAnswer: "The lost voice may express the wish to be heard while simultaneously preventing the act that would provoke rivalry and feared retaliation. Cancellation reduces anxiety and supplies secondary relief, so the symptom serves both expressive and defensive functions. The timing and Mateo's associations support a compromise formulation, but they do not establish one exclusive cause. Recurrent patterns, transference material, and continued attention to medical change would test and refine it.",
        explanation: "Full credit integrates wish, prohibition, defense, and consequence while preserving medical and causal caution.",
      },
      {
        topicSlug: "countertransference",
        prompt: "A normally alert analyst repeatedly becomes sleepy while an energetic patient describes crises in a flat, detail-heavy manner. The analyst is tempted to tell the patient that he is making others unconscious. Evaluate how countertransference can be used responsibly in this moment. (4–6 sentences.)",
        correctAnswer: "The sleepiness is data about the analyst's response, not proof that the patient causes unconsciousness in others. The analyst should first examine sleep, health, medication, boredom, personal associations, and the timing of the response, preferably with supervision. If the pattern remains specific, it may suggest that unrepresented affect is being communicated or jointly enacted. Any intervention should return tentatively to the patient's experience rather than impose the analyst's reaction as fact.",
        explanation: "Full credit treats countertransference as scrutinized evidence and rejects immediate enactment or certainty.",
      },
      {
        topicSlug: "scientific-status",
        prompt: "A clinic reports that 70 percent of patients improved after a year of analytic treatment, but it has no comparison group, uses therapist ratings, and concludes that the result proves both treatment efficacy and the theory of repression. Assess the conclusion and propose a stronger research design. (4–6 sentences.)",
        correctAnswer: "The report describes improvement but cannot isolate treatment effects from selection, expectancy, natural change, or rater bias. Even a credible efficacy result would not by itself validate repression as the mechanism. A stronger study would use prespecified outcomes, independent or blinded assessment where feasible, an appropriate comparison condition, attrition reporting, and replication. Mechanism claims require separate operational measures and analyses that distinguish repression from competing explanations.",
        explanation: "Full credit separates outcome from mechanism and identifies concrete controls for causal inference.",
      },
    ],
  },
  {
    kind: "final",
    title: "Final — Basic Tenets of Psychoanalysis",
    weekNumber: 1,
    isTimed: true,
    timeLimitMinutes: 30,
    instructions: "Timed cumulative final. Analyze each case in 5–7 sentences by integrating multiple tenets, competing explanations, and evidential limits. Unsupported labels do not receive credit. Pasting is disabled; keystrokes are screened for AI use.",
    problems: [
      {
        topicSlug: "resistance-working-through",
        prompt: "Mina seeks treatment after repeatedly leaving collaborations just as her work receives recognition. She freely agrees that success evokes rivalry with her mother, but after supportive sessions she arrives late, calls the interpretation obvious, and begins idealizing a new mentor while devaluing her team. Build an integrated formulation using resistance, working through, ambivalence, transference, and object relations. (5–7 sentences.)",
        correctAnswer: "Mina's intellectual agreement is not yet affective insight, because the conflict recurs in lateness and changing relationships. Calling the interpretation obvious may protect against experiencing rivalry, dependency, guilt, or fear associated with recognition. The movement between idealizing the mentor and devaluing the team suggests difficulty integrating loving and hostile attitudes toward valued objects. Similar expectations may enter the transference after supportive sessions make dependence or achievement more salient. Working through would revisit these linked patterns across work, family associations, and treatment without treating disagreement as automatic resistance. The formulation remains provisional and should be compared with actual conditions in her collaborations.",
        explanation: "Full credit connects repeated process, mixed affect, relationship organization, and gradual therapeutic work without circularity.",
      },
      {
        topicSlug: "psychoanalysis-modern-mind-sciences",
        prompt: "A neuroscientist finds that threatening words presented below awareness alter reaction times. A commentator says the study proves Freud's dynamic unconscious, repression, and dream theory. Compare what the experiment establishes with what those psychoanalytic claims additionally require, and outline a productive interdisciplinary response. (5–7 sentences.)",
        correctAnswer: "The experiment supports nonconscious processing of threat-related information under its specific conditions. It does not by itself show motivated exclusion from awareness, conflict between wishes and prohibitions, derivative return, or the dream-work mechanisms proposed by psychoanalysis. Dynamic repression would require measures that distinguish defensive exclusion from weak perception or ordinary attention, ideally with convergent behavioral, experiential, and longitudinal evidence. Dream theory requires separate evidence about dreaming and association rather than inference from priming. A productive dialogue defines constructs at each level, states possible bridge hypotheses, and designs tests that could disconfirm them. Shared vocabulary should not substitute for shared mechanisms.",
        explanation: "Full credit distinguishes constructs and levels of evidence while proposing testable interdisciplinary bridges.",
      },
    ],
  },
];

type SeedPrimer = Omit<SeedTopic, "bodyMedium" | "bodyLong">;

const REASONING_PRIMERS: SeedPrimer[] = [
  {
    slug: "reasoning-primer-subject",
    title: "How to reason about psychoanalytic cases",
    weekNumber: 1,
    blurb: "Diagnostic primer: disciplined inference from concrete psychoanalytic cases.",
    lectureTitle: "Primer: How to reason about psychoanalytic cases",
    body: `# How to reason about psychoanalytic cases

The subject diagnostic tests application rather than definition recall. Begin with what is observed: sequence, words, affect, omission, repetition, and relationship context. Then state the psychoanalytic process you infer and explain exactly which details support it.

Keep observation and interpretation separate. A slip may express conflict, but fatigue and language frequency remain alternatives. A strong answer identifies what further associations or recurrences would strengthen or weaken the formulation.

Avoid fixed-symbol decoding, retrospective certainty, and the claim that disagreement proves resistance. Psychoanalytic concepts are most rigorous when used as revisable hypotheses constrained by evidence, ethics, and competing explanations.`,
  },
  {
    slug: "reasoning-primer-general",
    title: "Core reasoning skills",
    weekNumber: 1,
    blurb: "Diagnostic primer: analysis, inference, evaluation, deduction, and induction.",
    lectureTitle: "Primer: Core reasoning skills",
    body: `# Core reasoning skills

The General Reasoning diagnostic examines analysis, inference, evaluation, deduction, and induction. Separate claims from evidence, ask what necessarily follows, evaluate source quality, and distinguish association from causation.

In a psychoanalytic case, an observed pattern may support several formulations. One successful interpretation does not establish a universal mechanism, and one shared term across disciplines does not prove conceptual identity. Choose the conclusion licensed by the evidence, not the answer that merely sounds theoretically sophisticated.`,
  },
];

export async function seedReasoningPrimersIfMissing(): Promise<void> {
  const currentSlugs = REASONING_PRIMERS.map((p) => p.slug);
  const stale = await db
    .delete(topicsTable)
    .where(and(like(topicsTable.slug, "reasoning-primer-%"), notInArray(topicsTable.slug, currentSlugs)))
    .returning({ slug: topicsTable.slug });
  if (stale.length > 0) logger.info({ removed: stale.map((s) => s.slug) }, "Reasoning primers: removed obsolete primers");
  let added = 0;
  for (let i = 0; i < REASONING_PRIMERS.length; i++) {
    const t = REASONING_PRIMERS[i]!;
    const existing = await db.select({ id: topicsTable.id }).from(topicsTable).where(eq(topicsTable.slug, t.slug));
    if (existing.length > 0) continue;
    const [inserted] = await db.insert(topicsTable).values({
      slug: t.slug, title: t.title, weekNumber: t.weekNumber, blurb: t.blurb, position: 900 + i,
    }).returning();
    if (!inserted) throw new Error(`Failed to insert primer ${t.slug}`);
    await db.insert(lecturesTable).values({
      topicId: inserted.id, weekNumber: t.weekNumber, title: t.lectureTitle, body: t.body,
    });
    added += 1;
  }
  logger.info(added > 0 ? { added } : {}, added > 0 ? "Reasoning primers seeded" : "Reasoning primers: already present, skipping");
}

export async function seedIfEmpty(): Promise<void> {
  const markerTopic = await db.select({ id: topicsTable.id }).from(topicsTable).where(eq(topicsTable.slug, "the-unconscious"));
  let currentVersion: string | null = null;
  try {
    const storedVersion = await db.select({ value: seedMetaTable.value }).from(seedMetaTable).where(eq(seedMetaTable.key, "content_version"));
    currentVersion = storedVersion[0]?.value ?? null;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "Seed: seed_meta unavailable, treating version as unset");
  }
  if (markerTopic.length > 0 && currentVersion === SEED_CONTENT_VERSION) {
    logger.info("Seed: course content present and current, skipping");
    return;
  }
  if (markerTopic.length > 0) {
    logger.warn({ storedVersion: currentVersion, expected: SEED_CONTENT_VERSION }, "Seed: course content present but out of date — re-seeding with the current curriculum");
  }

  await db.transaction(async (tx) => {
    const existing = await tx.execute(sql`select count(*)::int as n from topics`);
    const row = (existing.rows[0] ?? {}) as { n?: number };
    if ((row.n ?? 0) > 0) {
      logger.warn("Seed: stale course content detected — replacing with Basic Tenets of Psychoanalysis");
      await tx.execute(sql`TRUNCATE TABLE answers, attempts, practice_attempts, practice_problems, practice_sessions, problems, assignments, lectures, topics, diagnostic_responses, diagnostic_attempts, diagnostic_items, diagnostic_assessments RESTART IDENTITY CASCADE`);
    } else {
      logger.info("Seed: populating course content");
    }

    const slugToTopicId = new Map<string, number>();
    for (let i = 0; i < TOPICS.length; i++) {
      const t = TOPICS[i]!;
      const [inserted] = await tx.insert(topicsTable).values({
        slug: t.slug, title: t.title, weekNumber: t.weekNumber, blurb: t.blurb, position: i,
      }).returning();
      if (!inserted) throw new Error(`Failed to insert topic ${t.slug}`);
      slugToTopicId.set(t.slug, inserted.id);
      await tx.insert(lecturesTable).values({
        topicId: inserted.id, weekNumber: t.weekNumber, title: t.lectureTitle,
        body: t.body, bodyMedium: t.bodyMedium, bodyLong: t.bodyLong,
      });
    }

    for (let i = 0; i < ASSIGNMENTS.length; i++) {
      const a = ASSIGNMENTS[i]!;
      const [inserted] = await tx.insert(assignmentsTable).values({
        kind: a.kind, title: a.title, weekNumber: a.weekNumber, position: i,
        isTimed: a.isTimed, timeLimitMinutes: a.timeLimitMinutes, instructions: a.instructions,
      }).returning();
      if (!inserted) throw new Error(`Failed to insert assignment ${a.title}`);
      for (let p = 0; p < a.problems.length; p++) {
        const prob = a.problems[p]!;
        const topicId = slugToTopicId.get(prob.topicSlug);
        if (!topicId) throw new Error(`Unknown topic slug ${prob.topicSlug}`);
        await tx.insert(problemsTable).values({
          assignmentId: inserted.id, topicId, position: p, prompt: prob.prompt,
          correctAnswer: prob.correctAnswer, explanation: prob.explanation, hint: prob.hint ?? null,
        });
      }
    }

    await tx.insert(seedMetaTable).values({ key: "content_version", value: SEED_CONTENT_VERSION }).onConflictDoUpdate({
      target: seedMetaTable.key,
      set: { value: SEED_CONTENT_VERSION, updatedAt: new Date() },
    });
  });

  logger.info({ topics: TOPICS.length, assignments: ASSIGNMENTS.length, version: SEED_CONTENT_VERSION }, "Seed complete");
}