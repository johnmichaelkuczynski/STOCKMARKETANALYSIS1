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
import {
  seedOptionsCourseIfNeeded,
  seedOptionsReasoningPrimers,
} from "./stockMarketCourse";

// Existing databases are never replaced automatically. A version mismatch is
// logged so a targeted, non-destructive content migration can be applied.
const SEED_CONTENT_VERSION = "2026-09-05-four-to-six-hours-distribution-v13";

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
  { slug: "the-unconscious", title: "The unconscious: most of the mind is hidden from the mind", thesis: "Psychoanalysis understands much of mental life as unconscious: wishes, conflicts, memories, and fantasies remain outside awareness while organizing thought, feeling, and action.", distinctions: "The dynamic unconscious differs from unattended information or ordinary forgetting because conflict and resistance keep its contents from awareness.", caseStudy: "Elena repeatedly overlooks invitations from a colleague she consciously admires. Her omissions express an unconscious conflict between longing for recognition and fear of the intimacy and rivalry that accepting would bring.", criticalNote: "The analyst listens to Elena's associations and repetitions so the unconscious conflict can acquire words and become thinkable." },
  { slug: "psychic-determinism", title: "Psychic determinism: nothing mental is accidental", thesis: "Psychic determinism treats mental events as meaningful outcomes of prior associations, motives, and conflicts; even apparently accidental acts occupy a place in psychic life.", distinctions: "Mental events are often overdetermined, with several wishes, defenses, memories, and circumstances converging in one act rather than a single cause producing a single effect.", caseStudy: "Marcus misses only the meetings at which his promotion will be discussed. The timing links the lapses to ambition, fear of judgment, and guilt about surpassing colleagues, all condensed in the missed appointment.", criticalNote: "Tracing the chain of associations reveals how multiple meanings cooperate in a single event." },
  { slug: "repression", title: "Repression: the mind actively keeps knowledge from itself", thesis: "Repression is the defensive process by which conflict-laden wishes, memories, or ideas are kept unconscious while their derivatives return in affect, symptoms, dreams, and displaced thoughts.", distinctions: "Unlike deliberate suppression, repression operates unconsciously; unlike ordinary forgetting, it actively binds a memory or wish to conflict and resistance.", caseStudy: "After a painful rivalry, Noor cannot recall a decisive quarrel yet becomes tense whenever the rival's name arises. The absent memory returns indirectly as bodily tension and avoidance, marking the continued activity of the repressed conflict.", criticalNote: "Analysis follows derivatives of the repressed material until the wish, defense, and affect can be connected." },
  { slug: "drives", title: "Drives: wish, want, and the engine of mental life", thesis: "Drive theory describes the persistent bodily demands made upon psychic life through a source, pressure, aim, and object.", distinctions: "A drive is not a fixed instinct: its object and route of satisfaction can change, combine with other drives, reverse direction, or undergo sublimation.", caseStudy: "Sam's competitive energy moves from direct confrontation into exacting artistic work. Sublimation changes the drive's aim and object, allowing aggressive intensity to animate valued creation.", criticalNote: "Drive vicissitudes explain how one enduring pressure can appear in strikingly different forms." },
  { slug: "pleasure-reality-principles", title: "The pleasure principle and the reality principle", thesis: "The pleasure principle presses for immediate reduction of tension, while the reality principle permits delay, detour, and frustration so satisfaction can be achieved under external conditions.", distinctions: "The reality principle serves rather than abolishes pleasure by reorganizing the route, timing, and acceptable form of satisfaction.", caseStudy: "A child wants to open a birthday gift immediately but waits after imagining the consequences and the later celebration. The ego tolerates present tension in order to secure fuller, socially possible satisfaction.", criticalNote: "Maturity involves negotiating these principles through workable compromises, not eliminating desire." },
  { slug: "structural-model", title: "Id, ego, superego: the structural model", thesis: "The structural model organizes psychic conflict among id, ego, and superego functions: drive pressure, mediation with reality, and internalized prohibitions and ideals.", distinctions: "Id, ego, and superego are interacting psychic agencies, not anatomical brain regions, personality types, or three separate persons.", caseStudy: "Dana wants to claim a colleague's idea, fears discovery, and then condemns even having the wish. Id desire meets the ego's realistic calculation and the superego's punitive judgment, producing inhibition and guilt.", criticalNote: "The model shows how one person can simultaneously desire, restrain, and punish the same impulse." },
  { slug: "topographic-model", title: "Conscious, preconscious, unconscious: the topographic model", thesis: "The topographic model distinguishes conscious, preconscious, and unconscious systems according to the accessibility of their contents and the processes governing them.", distinctions: "Preconscious material becomes conscious through attention, whereas dynamically unconscious material encounters resistance and follows primary-process modes such as condensation and displacement.", caseStudy: "Ravi retrieves an acquaintance's name after a cue but cannot readily articulate the hostile fantasy linked to forgetting it. The name was preconscious; the conflictual fantasy remains dynamically unconscious.", criticalNote: "The topographic model maps different forms of accessibility and the thresholds between them." },
  { slug: "infantile-sexuality-stages", title: "Infantile sexuality and the stages of development", thesis: "Classical theory understands bodily pleasure, attachment, and conflict as developing from infancy through oral, anal, phallic, latency, and genital organizations.", distinctions: "Infantile sexuality means the broad pursuit of bodily and relational pleasure, not adult genital sexuality; each stage names a dominant organization of satisfaction and conflict rather than a rigid calendar.", caseStudy: "A caregiver turns toilet training into a struggle over control and approval. The anal organization links retention and release with autonomy, obedience, gift-giving, and the emotional terms of the relationship.", criticalNote: "Later character and symptoms may preserve or reactivate these early modes of satisfaction." },
  { slug: "oedipus-complex-conscience", title: "The Oedipus complex and the formation of conscience", thesis: "The Oedipal complex organizes triangular desire, rivalry, prohibition, identification, and the formation of conscience or superego.", distinctions: "Its central issue is not one literal family script but the child's encounter with exclusivity, generational limits, competing attachments, and identification across varied family structures.", caseStudy: "Leo alternates between competing with and imitating one parent while seeking exclusive closeness with the other. Renouncing exclusivity and identifying with admired parental qualities transforms rivalry into ideals and conscience.", criticalNote: "Oedipal resolution internalizes relational limits while widening the child's field of love and identification." },
  { slug: "fixation-regression", title: "Fixation and regression", thesis: "Fixation is an enduring investment in an earlier mode of satisfaction or conflict; regression is a return to earlier modes of functioning when later organization comes under strain.", distinctions: "Regression can be temporary, restorative, adaptive, or creative and need not involve deterioration of the whole personality.", caseStudy: "During an exhausting relocation, an otherwise independent adult seeks childlike reassurance and resumes an old ritual. Stress prompts regression to familiar forms of soothing anchored by earlier fixation.", criticalNote: "The concepts identify which earlier organization is reactivated and what protective function it serves." },
  { slug: "defense-mechanisms", title: "Defense mechanisms: denial, projection, reaction formation, sublimation, rationalization", thesis: "Defenses manage conflict and affect: denial refuses an intolerable reality; projection locates a disowned impulse in another; reaction formation adopts its exaggerated opposite; sublimation redirects it into valued work; and rationalization supplies acceptable reasons after the fact.", distinctions: "A defense is defined by its function in context. The same behavior may defend against different affects, and defenses range from rigid and costly to flexible and adaptive.", caseStudy: "After criticism, Imani insists the supervisor is envious and then becomes excessively complimentary. Projection relocates Imani's hostility in the supervisor, while reaction formation converts the remaining hostility into conspicuous admiration.", criticalNote: "A full formulation connects the threatening wish or affect, the defensive operation, and the relief or cost that follows." },
  { slug: "symptom-formation", title: "Symptom formation: the symptom as compromise", thesis: "A symptom is a compromise formation that simultaneously expresses and disguises a forbidden wish while serving defensive and relational functions.", distinctions: "The symptom is neither a direct declaration of desire nor only a disease signal; it is often overdetermined and can bring suffering, protection, gratification, and secondary gain.", caseStudy: "Kai loses his voice before presentations that could bring recognition and rivalry. After medical evaluation, analysis shows how the symptom expresses a wish to be heard while preventing the exposure, competition, and guilt attached to speaking.", criticalNote: "Relief comes from understanding and working through the conflict whose competing demands the symptom has held together." },
  { slug: "dreams-wish-fulfillment", title: "Dreams as wish fulfillment: manifest content and latent content", thesis: "Classical dream theory understands dreams as disguised wish fulfillments and distinguishes remembered manifest content from the latent dream thoughts transformed by conflict.", distinctions: "An unpleasant dream can fulfill a wish through punishment, anxiety, reversal, or failed disguise; manifest content is the transformed surface rather than a literal statement of latent thought.", caseStudy: "Before an award decision, Mei dreams that she arrives after the ceremony and feels relieved. Her associations connect the missed award with release from scrutiny and rivalry, revealing the wish organized beneath the apparent disappointment.", criticalNote: "The dreamer's associations lead from manifest images to the personal wishes and conflicts composing the dream." },
  { slug: "dream-work", title: "Dream work: condensation, displacement, symbolization, secondary revision", thesis: "Dream work transforms latent thoughts into a manifest narrative through condensation, displacement, symbolization or representability, and secondary revision.", distinctions: "Condensation fuses several thoughts in one image; displacement transfers intensity; symbolization renders thought perceptible; and secondary revision gives the remembered dream narrative coherence.", caseStudy: "Omar dreams of a stern teacher whose face combines two relatives, while a lost key carries intense dread and the recalled story feels unusually smooth. The composite face shows condensation, the key bears displaced affect, and the polished sequence reflects secondary revision.", criticalNote: "Interpretation moves from these transformations through Omar's associations toward the latent network they disguise." },
  { slug: "parapraxes", title: "Parapraxes: slips, errors, and forgetting", thesis: "Parapraxes—slips, errors, forgetting, misreading, and bungled actions—occur when an intended act is disrupted by a competing unconscious tendency.", distinctions: "The conscious intention remains active, but an excluded wish or affect interferes with its execution and leaves a compromise in speech or action.", caseStudy: "At a farewell dinner, Priya thanks everyone for attending the 'relief' instead of the 'reception' after privately resenting the departing manager. The slip lets relief enter the ceremonial gratitude from which it had been excluded.", criticalNote: "Associations to the error disclose the competing intention and its relation to the conscious act." },
  { slug: "free-association", title: "Free association and the fundamental rule", thesis: "Free association follows the fundamental rule that the patient reports thoughts without selecting for relevance, propriety, or coherence, allowing unconscious connections and resistances to emerge.", distinctions: "Association is shaped by shame, censorship, transference, language, and the analyst's interventions; interruptions and dismissals are therefore meaningful parts of the associative sequence.", caseStudy: "Asked what comes to mind about a missed appointment, Tessa moves from traffic to a childhood punishment and then abruptly calls the material silly. The sequence links absence with anticipated punishment, while the dismissal enacts resistance to that connection.", criticalNote: "Even pauses, detours, and objections belong to the chain through which unconscious meaning becomes audible." },
  { slug: "transference", title: "Transference: the past replayed on the analyst", thesis: "Transference is the repetition and reorganization of earlier expectations, affects, wishes, and relationship patterns within the relationship with the analyst.", distinctions: "Transference joins past templates to the real features of the analyst and setting; it is a living relationship in which old conflicts acquire a present form.", caseStudy: "When the analyst reschedules once, Andre becomes certain he is being discarded and withdraws before asking why. The event activates an abandonment expectation, and the withdrawal repeats his familiar attempt to leave before being left.", criticalNote: "Working in the here-and-now allows Andre to recognize and transform a pattern that otherwise governs relationships automatically." },
  { slug: "countertransference", title: "Countertransference", thesis: "Countertransference comprises the analyst's emotional, imaginative, and embodied responses arising from personal history, the patient's communications, and the jointly created analytic situation.", distinctions: "Personal countertransference reflects the analyst's own conflicts, while responsive countertransference can register affects the patient communicates or induces; reflection and supervision help differentiate them.", caseStudy: "A usually alert analyst repeatedly feels sleepy with one highly animated patient. Examining the response reveals how the patient's relentless animation evacuates exhaustion and recruits the analyst to carry it.", criticalNote: "When contained rather than enacted, countertransference becomes an instrument for understanding the analytic field." },
  { slug: "resistance-working-through", title: "Resistance and working through", thesis: "Resistance comprises the processes opposing awareness or change; working through is the repeated examination of those processes across situations and over time.", distinctions: "Resistance protects an established psychic equilibrium rather than expressing simple stubbornness, and intellectual agreement alone does not reorganize an unconscious pattern.", caseStudy: "Nadia agrees that criticism evokes old humiliation, yet repeatedly cancels after supportive sessions. The cancellations protect her from dependency and anticipated disappointment; working through follows this protection as it recurs in treatment.", criticalNote: "Change develops as the patient experiences, recognizes, and revises the same conflict in multiple forms." },
  { slug: "interpretation-insight", title: "Interpretation and insight as the mechanism of cure", thesis: "Interpretation connects present material with defense, affect, transference, and unconscious meaning; insight is the emotionally usable recognition of that connection.", distinctions: "Verbal assent is not yet insight. An interpretation becomes therapeutic when its timing and wording permit the patient to feel, associate to, and work through the conflict it names.", caseStudy: "An analyst tells Ben that joking wards off grief. Ben can repeat the idea but continues laughing whenever loss appears, so treatment attends to the laughter in the moment until grief becomes affectively available.", criticalNote: "Insight changes psychic organization when understanding is joined to lived affect and repeated relational experience." },
  { slug: "anxiety", title: "Anxiety: signal anxiety and its sources", thesis: "Psychoanalytic theory understands anxiety as affect tied to danger, conflict, helplessness, loss, or anticipated punishment; signal anxiety warns the ego and mobilizes defense.", distinctions: "Signal anxiety is a manageable anticipation that initiates defense, whereas automatic anxiety overwhelms the ego when excitation cannot be bound or regulated.", caseStudy: "Before asking for a raise, Sofia develops dread and lists reasons she does not deserve one. Anxiety signals anticipated retaliation, and self-criticism protects her by suppressing the ambitious wish before she can act.", criticalNote: "Following anxiety to the danger it represents clarifies both the underlying wish and the defenses recruited against it." },
  { slug: "narcissism-object-relations", title: "Narcissism and object relations", thesis: "Theories of narcissism and object relations examine investment in self and others, internalized relationship patterns, self-esteem regulation, dependency, and the need for recognition.", distinctions: "An object is a person as psychically represented, not an inert thing; healthy narcissism supports cohesion and self-regard, while disturbed regulation makes esteem dependent on rigid relational arrangements.", caseStudy: "After mild disagreement, Victor shifts from idealizing a mentor to describing her as worthless. Splitting protects him from a narcissistic injury by separating gratifying and disappointing versions of the mentor rather than integrating both.", criticalNote: "Treatment supports a more stable self-esteem and the capacity to experience self and others as complex wholes." },
  { slug: "mourning-melancholia-identification", title: "Mourning, melancholia, and identification", thesis: "Classical theory contrasts mourning's gradual reorganization after loss with melancholic self-attack, in which identification with the lost object turns ambivalence against the self.", distinctions: "In mourning, libidinal ties are gradually revised as reality of the loss is faced; in melancholia, the lost object is taken into the ego and reproaches aimed at it become self-reproaches.", caseStudy: "After a painful breakup, Grace moves from criticizing her former partner to condemning herself in the partner's exact phrases. Identification brings the lost relationship inside, where anger at the partner is redirected as self-attack.", criticalNote: "Analytic work separates the self from the internalized object and gives grief, love, and anger distinct expression." },
  { slug: "ambivalence", title: "Ambivalence and the conflict of opposed wishes", thesis: "Ambivalence is the coexistence of opposed wishes—love and hate, dependence and protest—toward the same person or aim.", distinctions: "Ambivalence is more than indecision between external options; simultaneous investments create guilt, reversal, inhibition, and compromise formations.", caseStudy: "Eli cares devotedly for an ill parent yet repeatedly forgets minor errands and feels disproportionate guilt. The omissions give indirect expression to resentment, while guilt answers the clash between resentment and genuine love.", criticalNote: "Holding both sides together makes conflict intelligible without reducing the relationship to either devotion or hostility." },
  { slug: "death-drive-repetition-compulsion", title: "The death drive and repetition compulsion", thesis: "Repetition compulsion is the drive to recreate painful situations beyond the pursuit of conscious pleasure; Freud linked it to a death drive tending toward unbinding, discharge, and a return to an inorganic state.", distinctions: "Repetition compulsion names the enacted recurrence, while the death drive names the deeper metapsychological force that pulls organized psychic life toward dissolution and binds destructiveness to repetition.", caseStudy: "Although June wants stable friendships, she provokes rejection whenever closeness develops. By actively producing the feared ending, she repeats an early relational trauma and converts passive abandonment into an event she controls.", criticalNote: "Analysis brings the repetition into transference, where compulsion can become recollection, mourning, and a new capacity to choose." },
  { slug: "civilization-renunciation", title: "Civilization and the cost of instinctual renunciation", thesis: "Psychoanalytic social theory holds that civilization requires instinctual renunciation—limits on aggression and immediate satisfaction—and thereby produces security, cooperation, guilt, and discontent.", distinctions: "Civilization does not merely impose repression from outside: authority is internalized as superego, restrictions are unequally distributed, and renunciation both constrains and enables collective life.", caseStudy: "A research group gains trust through authorship rules, yet members resent limits on individual credit and police one another harshly. External rules become internal demands, turning rivalry into guilt and severe mutual judgment.", criticalNote: "Civilized achievement and civilized discontent arise together from the redirection and internalization of instinctual life." },
  { slug: "unconscious-everyday-life", title: "The unconscious in everyday life: jokes, art, and religion", thesis: "Habits, jokes, art, religion, humor, choices, omissions, and recurring interactions display unconscious wishes and conflicts beyond conscious intention.", distinctions: "Jokes permit disguised expression, art sublimates and stages conflict, and religion organizes wish, authority, guilt, and consolation; each formation combines personal meaning with social and cultural forms.", caseStudy: "Lina repeatedly chooses a seat nearest the exit only in meetings with one senior colleague while denying concern. The spatial choice enacts a wish for escape and safety in response to authority before that anxiety can be spoken.", criticalNote: "Attending to context and association reveals how unconscious life inhabits ordinary cultural practices without stripping them of richness." },
  { slug: "post-freudian-revisions", title: "Post-Freudian revisions: Jung, Adler, Klein, Lacan", thesis: "Post-Freudian schools extend psychoanalysis through Jung's archetypes and collective unconscious, Adler's inferiority and social interest, Klein's early object relations and phantasy, and Lacan's language, desire, and symbolic order.", distinctions: "The schools differ in their accounts of motivation, development, technique, neutrality, and the analyst's participation; each reorganizes rather than simply replaces Freud's conceptual inheritance.", caseStudy: "A patient fears abandonment after inconsistent care. Jung may explore an activated abandonment complex, Adler a style shaped by inferiority, Klein persecutory internal objects, and Lacan the patient's position in the desire of the Other.", criticalNote: "Comparing formulations shows how distinct psychoanalytic traditions select and organize different dimensions of the same clinical material." },
  { slug: "scientific-status", title: "The psychoanalytic setting and analytic frame", thesis: "The analytic frame provides the stable conditions in which unconscious patterns emerge: regular sessions, consistent boundaries, privacy, attention to time and payment, and a clear division of roles.", distinctions: "The setting is the practical arrangement of treatment, while the frame is its psychic function: continuity contains anxiety and makes departures, demands, and reactions available for analytic understanding.", caseStudy: "When an analyst announces a planned break, Darius arrives late, questions the fee, and insists that the treatment never mattered. The stable frame allows these reactions to reveal his conflict around dependence, separation, anger, and loss.", criticalNote: "Consistency in the frame gives transference and resistance a dependable place to appear, be interpreted, and be worked through." },
  { slug: "psychoanalysis-modern-mind-sciences", title: "Psychoanalytic listening in contemporary practice", thesis: "Psychoanalytic listening attends simultaneously to spoken content, affect, silence, repetition, contradiction, fantasy, defense, transference, and countertransference.", distinctions: "Ordinary listening follows the declared story, while psychoanalytic listening also follows form: where speech breaks, which images recur, what affect disappears, and how the relationship in the room organizes meaning.", caseStudy: "Mara describes a painful separation with polished detail but repeatedly changes the subject whenever anger appears and then worries that the analyst is bored. The sequence joins defense, displaced affect, and transference in the immediate session.", criticalNote: "The analyst listens across words, omissions, timing, affect, and relationship so unconscious meaning can become speakable and available for working through." },
];

function makeTopic(source: TopicSource): SeedTopic {
  const body = `# ${source.title}

${source.thesis}

## A concrete case

${source.caseStudy}

## Required distinction

${source.distinctions}

## Clinical focus

${source.criticalNote}`;
  const bodyMedium = `# ${source.title}

## Central proposition

${source.thesis} The concept organizes sequence, conflict, affect, fantasy, defense, and relationship into a coherent psychoanalytic formulation.

## Conceptual boundaries

${source.distinctions} A formal formulation connects the observed material with the operative unconscious mechanism and its place in the person's psychic economy.

## Worked case

${source.caseStudy} A strong analysis follows the person's associations, identifies the relevant defense or wish, and shows how the concept organizes the full sequence.

## Psychoanalytic method

Psychoanalytic method joins close observation, free association, interpretation, developmental theory, transference analysis, and comparison across cases into cumulative clinical knowledge. ${source.criticalNote}`;
  const bodyLong = `# ${source.title}

## Place in psychoanalytic theory

${source.thesis} In formal psychoanalytic reasoning, the task is not merely to assign a term. It is to reconstruct a pattern: what precipitates an event, which wishes and prohibitions conflict, how affect is managed, what repeats, and what consequences preserve the arrangement.

## Necessary distinctions

${source.distinctions} This distinction sharpens interpretation by locating each concept within the sequence of wish, conflict, defense, affect, relationship, and consequence.

## Case analysis

${source.caseStudy}

The disciplined next step is to ask for the person's associations, examine recurrences across settings, attend to changes in affect, and connect manifest material with unconscious wishes and defenses. This process deepens the formulation without diagnosing a real person from a brief vignette.

## Technique and clinical knowledge

Interpretation is collaborative, tactful, and timed to what the person can examine. It links present experience with unconscious meaning and uses transference, countertransference, and working through to support insight. ${source.criticalNote}

## Questions for psychoanalytic use

When applying this tenet, ask: Which wish and prohibition are in conflict? What defense manages the resulting affect? How does the pattern appear in fantasy, symptom, dream, or relationship? How might transference and working through make the pattern available to insight? These questions sustain psychoanalysis as disciplined clinical inquiry.`;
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
    responseType: "essay" | "short_answer" | "multiple_choice";
    options?: string[];
    prompt: string;
    correctAnswer: string;
    explanation: string;
    hint?: string;
  }>;
};

type SeedResponseFormat =
  | "multiple_choice"
  | "one_sentence"
  | "one_to_three_sentences"
  | "one_paragraph";

function buildSeedProblems(
  topicOffset: number,
  formats: SeedResponseFormat[],
  correctOptionOffset: number,
): SeedAssignment["problems"] {
  let multipleChoiceIndex = 0;
  return formats.map((format, index) => {
    const source = TOPIC_SOURCES[(topicOffset + index) % TOPIC_SOURCES.length]!;
    const application =
      `${source.title} best explains the case because the observed sequence reflects the concept's operative unconscious conflict, defense, affect, or relationship pattern.`;
    const common = {
      topicSlug: source.slug,
      explanation:
        "Full credit accurately applies the named psychoanalytic concept to the concrete details of the case.",
      hint: "Connect the observed sequence to the concept's operative wish, conflict, defense, affect, or relationship pattern.",
    };

    if (format === "multiple_choice") {
      const distractors = [
        "The behavior is fully explained by conscious intention, so unconscious conflict and defense are irrelevant.",
        "The concept can be assigned from one isolated detail without examining sequence, affect, context, or relationship.",
        "Because the person does not explicitly name the process, no psychoanalytic formulation can be made.",
      ];
      const options = [...distractors];
      options.splice(
        (correctOptionOffset + multipleChoiceIndex) % 4,
        0,
        application,
      );
      multipleChoiceIndex += 1;
      return {
        ...common,
        responseType: "multiple_choice" as const,
        prompt: `${source.caseStudy} Which answer best applies “${source.title}” to this case?`,
        options,
        correctAnswer: application,
      };
    }

    if (format === "one_sentence") {
      return {
        ...common,
        responseType: "short_answer" as const,
        prompt: `${source.caseStudy} In exactly one sentence, apply “${source.title}” to the decisive details of this case.`,
        correctAnswer: source.thesis,
      };
    }

    if (format === "one_to_three_sentences") {
      return {
        ...common,
        responseType: "essay" as const,
        prompt: `${source.caseStudy} In one to three sentences, explain how “${source.title}” organizes the sequence and identify the most important conceptual distinction.`,
        correctAnswer: `${source.thesis} ${source.distinctions}`,
      };
    }

    return {
      ...common,
      responseType: "essay" as const,
      prompt: `${source.caseStudy} Write one paragraph of five to seven sentences applying “${source.title}” to the case, distinguishing observation from inference, identifying the operative process, and explaining what further psychoanalytic inquiry would examine.`,
      correctAnswer: `${source.thesis} ${source.distinctions} ${source.caseStudy} ${source.criticalNote}`,
    };
  });
}

const ASSIGNMENTS: SeedAssignment[] = [
  {
    kind: "homework",
    title: "Homework 1 — Foundations and conflict",
    weekNumber: 1,
    isTimed: false,
    timeLimitMinutes: null,
    instructions:
      "Complete 12 scenario-based questions using the response length stated in each prompt.",
    problems: buildSeedProblems(0, [
      ...Array<SeedResponseFormat>(7).fill("multiple_choice"),
      ...Array<SeedResponseFormat>(4).fill("one_sentence"),
      "one_to_three_sentences",
    ], 0),
  },
  {
    kind: "homework",
    title: "Homework 2 — Dreams, defenses, and development",
    weekNumber: 1,
    isTimed: false,
    timeLimitMinutes: null,
    instructions:
      "Complete 12 scenario-based questions using the response length stated in each prompt.",
    problems: buildSeedProblems(12, [
      ...Array<SeedResponseFormat>(7).fill("multiple_choice"),
      ...Array<SeedResponseFormat>(4).fill("one_sentence"),
      "one_to_three_sentences",
    ], 7),
  },
  {
    kind: "test",
    title: "Course Test — Basic Tenets of Psychoanalysis",
    weekNumber: 1,
    isTimed: false,
    timeLimitMinutes: null,
    instructions:
      "Complete 13 scenario-based questions using the response length stated in each prompt.",
    problems: buildSeedProblems(24, [
      ...Array<SeedResponseFormat>(8).fill("multiple_choice"),
      ...Array<SeedResponseFormat>(4).fill("one_sentence"),
      "one_to_three_sentences",
    ], 14),
  },
  {
    kind: "final",
    title: "Final — Basic Tenets of Psychoanalysis",
    weekNumber: 1,
    isTimed: false,
    timeLimitMinutes: null,
    instructions:
      "Complete 13 scenario-based questions using the response length stated in each prompt.",
    problems: buildSeedProblems(37, [
      ...Array<SeedResponseFormat>(8).fill("multiple_choice"),
      ...Array<SeedResponseFormat>(3).fill("one_sentence"),
      "one_to_three_sentences",
      "one_paragraph",
    ], 22),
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

Connect observation and interpretation in sequence. A slip expresses conflict when its wording, affect, associations, and place in a recurring pattern reveal the interfering unconscious intention.

Use the person's associations rather than a fixed-symbol dictionary, and show how wish, defense, affect, and repetition form a coherent psychoanalytic account.`,
  },
  {
    slug: "reasoning-primer-general",
    title: "Core reasoning skills",
    weekNumber: 1,
    blurb: "Diagnostic primer: analysis, inference, evaluation, deduction, and induction.",
    lectureTitle: "Primer: Core reasoning skills",
    body: `# Core reasoning skills

The General Reasoning diagnostic examines analysis, inference, evaluation, deduction, and induction. Separate claims from evidence, ask what necessarily follows, evaluate source quality, and distinguish association from causation.

In a psychoanalytic case, organize the observed sequence through the relevant concepts of unconscious wish, conflict, defense, repetition, and relationship. Choose the formulation that most clearly applies those concepts to the concrete details.`,
  },
];

async function legacySeedReasoningPrimersIfMissing(): Promise<void> {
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

async function legacySeedIfEmpty(): Promise<void> {
  const markerTopic = await db.select({ id: topicsTable.id }).from(topicsTable).where(eq(topicsTable.slug, "the-unconscious"));
  let currentVersion: string | null = null;
  try {
    const storedVersion = await db.select({ value: seedMetaTable.value }).from(seedMetaTable).where(eq(seedMetaTable.key, "content_version"));
    currentVersion = storedVersion[0]?.value ?? null;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "Seed: seed_meta unavailable, treating version as unset");
  }
  if (markerTopic.length > 0) {
    if (currentVersion === SEED_CONTENT_VERSION) {
      logger.info("Seed: course content present and current, skipping");
    } else {
      logger.warn(
        { storedVersion: currentVersion, expected: SEED_CONTENT_VERSION },
        "Seed: existing course content has a different version; preserving learner data and skipping destructive reseed",
      );
    }
    return;
  }

  await db.transaction(async (tx) => {
    const existing = await tx.execute(sql`select count(*)::int as n from topics`);
    const row = (existing.rows[0] ?? {}) as { n?: number };
    if ((row.n ?? 0) > 0) {
      throw new Error("Refusing to seed a non-empty database without a non-destructive migration");
    }
    logger.info("Seed: populating course content");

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
          responseType: prob.responseType, options: prob.options ?? null,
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

export async function seedReasoningPrimersIfMissing(): Promise<void> {
  await seedOptionsReasoningPrimers();
}

export async function seedIfEmpty(): Promise<void> {
  await seedOptionsCourseIfNeeded();
}