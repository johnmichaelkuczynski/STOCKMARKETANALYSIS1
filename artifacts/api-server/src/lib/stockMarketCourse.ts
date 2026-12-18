import { eq, inArray, sql } from "drizzle-orm";
import {
  assignmentsTable,
  db,
  lecturesTable,
  problemsTable,
  seedMetaTable,
  topicsTable,
} from "@workspace/db";
import { logger } from "./logger";

export const OPTIONS_COURSE_VERSION =
  "2026-12-17-stock-market-analysis-options-volatility-v1";

type CourseTopic = {
  slug: string;
  title: string;
  blurb: string;
  body: string;
  bodyMedium: string;
  bodyLong: string;
};

const pricingBody = `# Option pricing and the Greeks

## Option pricing: what you are really paying for

An option looks like a simple bet: you pay a small amount now for the right to buy or sell a stock at a fixed price later. But the price of that right is not a guess pulled from the air. It comes from a handful of measurable inputs combined by a precise formula, and once you see what goes into it, you can tell whether a given option is a reasonable bet or an overpriced lottery ticket. This first session covers what an option's price is made of and the four numbers, called the Greeks, that tell you how that price will move.

## Intrinsic value and time value

Every option price splits into two parts. Intrinsic value is what the option would be worth if you used it right now: a call with a $50 strike on a stock trading at $60 has $10 of intrinsic value, because you could buy at $50 and immediately sell at $60. Time value is everything above that, and it is the price of possibility — the chance that the stock moves further your way before the option expires. An option with no intrinsic value at all is pure time value: you are paying entirely for what might happen. Time value shrinks as expiration approaches, because there is less time left for anything to happen, and at expiration it is zero. What is left then is only intrinsic value, or nothing.

## The five inputs

An option's fair price depends on five things: the stock's current price, the strike price, the time left until expiration, the interest rate, and volatility — how violently the stock tends to swing. Four of these you can simply look up. Volatility is the odd one out: nobody knows how much the stock will swing in the future. So the market works backward. It takes the option's actual trading price, plugs in the four known inputs, and solves for the volatility that would make the formula produce that price. The result is called implied volatility (IV): the market's collective guess about future swings, hidden inside the option's price. More expected swinging means a more valuable option, because bigger swings mean a bigger chance of a big payoff, while the most you can lose as a buyer is what you paid.

## Black-Scholes in one line

The standard pricing formula, Black-Scholes, sounds intimidating but rests on one idea: an option's fair price is its expected payoff, assuming the stock moves randomly with swings of a given size. Imagine running thousands of possible futures for the stock, each one jittering up and down by the assumed volatility, then averaging what the option would pay across all of them and adjusting for the interest rate. That average is the price. Everything else in options pricing is a refinement of that picture — which also tells you its weakness: the formula is only as good as its volatility assumption, and real markets sometimes swing far more wildly than any assumption allowed.

## The Greeks: delta and gamma

The Greeks are sensitivity measures: each tells you how much the option's price changes when one input changes. Delta measures how much the option moves for each $1 move in the stock. A call with a delta of 0.50 gains about 50 cents when the stock rises $1. Delta also works as a rough estimate of the probability that the option finishes in the money: an at-the-money option, sitting right at its strike, has a delta near 0.50 — roughly a coin flip. Gamma measures how fast delta itself changes as the stock moves. It is highest for at-the-money options close to expiration, where a small stock move can swing the option from nearly worthless to valuable. Gamma helps the owner of an option, because the option gains faster and faster as the stock moves the right way, and hurts the seller, who faces losses that accelerate.

## The Greeks: theta and vega

Theta is time decay: the dollars an option loses each day simply because time passes, with nothing else changing. Buyers pay theta and sellers collect it, and the decay is not steady — it accelerates sharply in roughly the last 30 days before expiration. Vega measures how much the option gains or loses for each one-point change in implied volatility. It is largest on long-dated options. Vega produces one of the most surprising experiences in trading: the stock moves your way, yet your option loses money, because implied volatility fell at the same time. This is common after a crash. Fear drives IV up, so options bought then are expensive, and as calm returns IV drops and eats part of the gain. Traders call this a vol crush.

## Long-dated vs. short-dated options

The Greeks explain why options of different lengths behave like different instruments. A long-dated option, a year or more out, decays slowly and is mainly a bet on direction and on volatility — its value is driven by delta and vega. A short-dated option, a few weeks out, is dominated by gamma and theta: it can explode in value on a sharp move, but if the move does not come quickly, time decay grinds it to zero. Short-dated options behave much like lottery tickets — small cost, high chance of total loss, occasional huge payoff. The practical rule that ties it all together: buying an option makes money only if the stock moves more than implied volatility predicted, in the right direction, before time decay eats the option.

## In the real world

Picture a trader who buys calls on a leveraged semiconductor fund the day after a sharp selloff, convinced it will bounce. It does bounce — up 8% over the next week. Yet the calls are barely up. Nothing is broken: the selloff had driven implied volatility to extreme levels, so the calls were expensive, and as the market calmed, IV fell and vega losses offset most of the delta gains, while theta took its daily cut. The trader was right about direction and still barely profited, because the price paid already assumed a big move. Reading the Greeks before buying would have shown that buying the shares themselves was the cleaner bet.`;

const volatilityBody = `# Implied vs. realized volatility

## Implied vs. realized volatility: why options are usually overpriced

The first session showed that implied volatility is the one input to an option's price that nobody can observe, and that it largely decides whether an option is cheap or expensive. This closing session asks the obvious next question: is the market's guess any good? Comparing the volatility options predict with the volatility that actually follows reveals one of the most reliable patterns in markets — and explains who usually wins and loses when options change hands.

## Two kinds of volatility

Implied volatility (IV) looks forward: it is the swing the market expects, worked backward from option prices. Realized volatility (RV) looks backward: it is the swing that actually happened, measured from the stock's past daily price moves. One is a forecast; the other is the outcome. Because both are expressed in the same units — typically an annualized percentage — they can be compared directly. If an option was priced with an IV of 60% and the stock then swung at a realized volatility of 45%, the buyer paid for more movement than they got.

## The volatility risk premium

Measured over many years, implied volatility runs a few points above the realized volatility that follows. Options, in other words, are usually overpriced relative to the movement that actually occurs. That gap is called the volatility risk premium. It exists for the same reason insurance premiums exceed average claims: buyers want protection against crashes and will pay extra for it, and sellers demand extra pay for carrying the risk of a sudden, catastrophic loss. Nobody would sell crash insurance at a price that merely breaks even on average, because the rare disaster can wipe the seller out.

## Who wins, and when

The premium shapes outcomes on both sides. Option buyers, on average, lose a little — they pay for volatility that usually does not show up. Option sellers win small amounts most of the time, collecting premium month after month, but occasionally suffer an enormous loss, as in 2008 and March 2020. The exception is the crash itself: in a crash, realized volatility spikes far above what options had implied, and that is when buyers win big. Selling options is a steady income with a hidden cliff; buying them is a steady drain with an occasional windfall. Neither side gets a free lunch.

## Using the comparison

Because IV and RV can be compared, a buyer can check whether an option is expensive before paying for it. Look up the stock's current implied volatility and its recent realized volatility. If IV sits far above RV, the market is charging for much more movement than the stock has lately delivered — the option is expensive, and buying shares or waiting may be the better choice. Brokers also show IV rank or IV percentile, which places today's IV within its own past range. The rule of thumb: buy options when IV is low relative to its own history, and sell them when it is high.

## The crash paradox

One consequence catches many investors off guard. Right after a crash, implied volatility is at its highest, which means call options are most expensive at exactly the moment the stock is cheapest. Someone who wants to buy the bottom with calls pays a fear-inflated price, and as the panic fades and IV falls back, that premium drains away even if the rebound comes. That is why, for buying a bottom, the shares themselves often beat the options: shares have no time decay and no vega, so all of the rebound goes to the owner.

## In the real world

Suppose a leveraged ETF has realized a volatility of about 70% over the past month, while its options are priced at an implied volatility of 110% after a frightening week. A buyer of those options needs the fund to swing far more violently than it recently has just to break even on the volatility paid for. An options seller, on the other hand, is being paid an unusually rich premium — but takes on the risk that the frightening week turns into a frightening month. Reading the gap between implied and realized volatility turns "should I buy calls here?" from a gut feeling into a measurable question.`;

const COURSE_TOPICS: CourseTopic[] = [
  {
    slug: "option-pricing",
    title: "Option pricing and the Greeks",
    blurb:
      "Understand what an option premium buys, the five pricing inputs, and how delta, gamma, theta, and vega change risk.",
    body: pricingBody,
    bodyMedium: `${pricingBody}

## A practical reading of the Greeks

In the semiconductor-fund example, separate the stock move from the option's other exposures. Delta describes the gain from the 8% rebound; vega describes the loss as implied volatility contracts; theta describes the daily loss from time passing. A correct directional call does not cancel the price paid for volatility or the time the position consumes.`,
    bodyLong: `${pricingBody}

## A practical reading of the Greeks

In the semiconductor-fund example, separate the stock move from the option's other exposures. Delta describes the gain from the 8% rebound; vega describes the loss as implied volatility contracts; theta describes the daily loss from time passing. A correct directional call does not cancel the price paid for volatility or the time the position consumes.

When evaluating a position, first identify the stock price, strike, expiration, interest rate, and implied volatility reflected in the premium. Then ask how much of the premium is intrinsic value versus time value. Estimate the effect of a plausible stock move with delta, note how that sensitivity may change through gamma, and account for theta and vega rather than treating direction as the only variable. These measures describe sensitivities, not guarantees: the pricing model depends on assumptions, and actual market moves can exceed them.`,
  },
  {
    slug: "implied-vs-realized",
    title: "Implied vs. realized volatility",
    blurb:
      "Compare the market's volatility forecast with realized movement and understand the volatility risk premium and crash paradox.",
    body: volatilityBody,
    bodyMedium: `${volatilityBody}

## A practical comparison

For the leveraged ETF example, IV is 110% while recent RV is about 70%. That gap shows that the option price reflects substantially more movement than the recent month delivered. It does not prove future volatility will stay low: the seller receives a larger premium while accepting the possibility that a frightening week becomes a frightening month.`,
    bodyLong: `${volatilityBody}

## A practical comparison

For the leveraged ETF example, IV is 110% while recent RV is about 70%. That gap shows that the option price reflects substantially more movement than the recent month delivered. It does not prove future volatility will stay low: the seller receives a larger premium while accepting the possibility that a frightening week becomes a frightening month.

Keep the time windows and units aligned when comparing IV and RV. A recent realized-volatility estimate describes a past interval; implied volatility embeds a market price for uncertainty over the option's remaining life. IV rank or percentile adds historical context for the same underlying, but neither measure removes tail risk or predicts the next move. Treat the gap as evidence about the price of movement, not as a promise that a trade will profit.`,
  },
];

const SUBJECT_PRIMER = `# How to reason about options cases

This short primer prepares you for the Stock Market Analysis diagnostic. That check is ungraded practice — it never affects your course grade. It is drawn from the two sessions of this one-day course and asks you to apply what you have learned to a specific situation, not to recite a definition.

## It tests application, not memorization

A diagnostic question gives you a small, concrete scene — a trader whose calls lost money even though the stock rose, an option seller collecting steady premium for months, an investor buying calls the day after a crash — and asks what the course's ideas tell you about it. Knowing the words "theta" or "implied volatility" is not enough; the question wants you to recognize when you are looking at one and why it matters here.

## What the questions reward

- Naming the right idea — match the situation to the concept that fits it: intrinsic vs. time value, the five pricing inputs, implied volatility, delta, gamma, theta, vega, vol crush, the volatility risk premium, or the IV-vs-RV comparison.
- Using evidence from the scene — point to the detail in the situation that supports your answer (the time to expiration, the level of IV, whether a crash just happened) rather than answering from a general impression.
- Avoiding the "right direction means profit" story — the course replaces "I was right about the stock, so I should have made money" with careful accounting of what the option price already assumed. The best answers stay grounded in the numbers that drive the price.

## How to do this activity well

1. Read the situation first, then ask which topic it belongs to.
2. Find the detail that decides it — what in the scene makes one answer better than another.
3. For written items, give the core idea in a sentence or two — clear and correct beats long and padded.

Take it as often as you like; the questions are freshly generated every time, and there is no penalty for any answer.`;

const GENERAL_PRIMER = `# Core reasoning skills

This short primer prepares you for the General Reasoning diagnostic — an ungraded check that tests five genuine reasoning skills. These are the same skills you use to decide what a set of facts really shows, so they matter directly for judging trades, price charts, and claims about the market.

## The five skills

- Analysis — break an argument into parts: find its point (the conclusion), the reasons given for it, and any hidden assumption it leans on. Ask: "What is this trying to convince me of, and what does it take for granted?"

- Inference — work out what follows from what you're told, and how strongly. Tell apart what must be true, what is likely, and what is only possible.

- Evaluation — judge how much the reasons actually support the point. Notice when evidence is beside the point, a source isn't trustworthy, or a step doesn't really connect.

- Deduction — reasoning where true starting facts guarantee the conclusion. If the starting facts are true, the conclusion can't be false. Watch for sneaky forms that only look airtight.

- Induction — reasoning from a few examples to a probable general rule or prediction. Strong induction uses many fair examples; weak induction over-generalizes from too few — as when a strategy that worked in three past crashes is declared a sure thing.

## A recurring trap: things that move together

Most wrong answers are statements that sound reasonable but are not actually backed up by what you were told. The discipline this check rewards is the same one careful market analysis demands: keep apart what the facts show, what you're assuming, and what only sounds right. Two prices moving together does not prove one causes the other.

## How to do this activity well

1. Find the point (conclusion) first, then the reasons.
2. Ask which of the five skills the question is testing (a hidden-assumption question is analysis; a "what follows" question is inference or deduction; a "how good is this reasoning" question is evaluation).
3. Pick the option that follows only from what you were given — not the one that merely sounds true or appealing.

Take it as often as you like; the questions are freshly generated every time, and it never affects your grade.`;

type Problem = {
  topicSlug: string;
  prompt: string;
  correctAnswer: string;
  explanation: string;
  hint: string;
};

type CourseAssignment = {
  kind: "homework" | "test" | "final";
  title: string;
  instructions: string;
  problems: Problem[];
};

const HOMEWORK_1 = [
  {
    topicSlug: "option-pricing",
    prompt:
      "A friend bought a call option and is puzzled: the stock hasn't moved at all in three weeks, yet the option has lost a third of its value. Using the ideas of time value and theta, explain what happened. (3–5 sentences.)",
    correctAnswer:
      "With the stock unchanged, the option's intrinsic value may not have changed, but its time value declined because three weeks of the remaining opportunity to move have passed. Theta measures this loss from time passing, and decay becomes more pronounced as expiration approaches. The option can therefore lose value even when the stock price does not move.",
    explanation:
      "The answer should distinguish time value from intrinsic value and explain theta as the effect of time passing.",
    hint: "Separate the option's intrinsic value from its remaining time value.",
  },
  {
    topicSlug: "option-pricing",
    prompt:
      "A stock rose 5% after earnings, but an investor's call option on it lost money. Using delta and vega, explain how this is possible. (3–5 sentences.)",
    correctAnswer:
      "Delta gave the call a gain from the stock's rise, but that gain was not the only force changing its price. If implied volatility fell after earnings, vega produced a loss that could exceed the delta gain. The stock can move in the expected direction while the option loses value because its volatility premium contracted.",
    explanation:
      "The answer should balance the directional effect measured by delta against a possible implied-volatility decline measured by vega.",
    hint: "Account for both the stock-price change and the implied-volatility change.",
  },
];

const HOMEWORK_2 = [
  {
    topicSlug: "implied-vs-realized",
    prompt:
      "An investor notices that the people selling options on a stock seem to make a little money almost every month. Using the volatility risk premium, explain why this happens — and what risk those sellers are carrying. (3–5 sentences.)",
    correctAnswer:
      "Implied volatility often exceeds the realized volatility that follows, so option sellers can collect more premium than the average movement ultimately costs. That volatility risk premium compensates sellers for taking the other side of buyers seeking protection or exposure. The income is not safe or steady in every period: a sudden crash can make realized volatility surge and create losses large enough to erase many smaller gains.",
    explanation:
      "The answer should explain the average premium and the rare, potentially severe losses borne by sellers.",
    hint: "Explain why the premium exists, then describe what happens in a volatility spike.",
  },
  {
    topicSlug: "implied-vs-realized",
    prompt:
      "A stock's options show an implied volatility of 90%, while its realized volatility over the past month was 50%. Explain what this comparison tells a would-be option buyer, and what they might do instead. (3–5 sentences.)",
    correctAnswer:
      "The option price implies a much larger future swing than the stock delivered over the recent month, so the buyer is paying a substantial volatility premium. This comparison does not prove future volatility will remain at 50%, but it is evidence that the options are expensive relative to recent movement. The investor could wait, compare IV with its historical rank or percentile, or consider shares instead of paying for elevated option volatility.",
    explanation:
      "The answer should interpret IV versus past RV without treating recent volatility as a certain forecast.",
    hint: "Treat the comparison as a price signal, not a guarantee about future volatility.",
  },
];

const COURSE_TEST: Problem[] = [
  {
    topicSlug: "option-pricing",
    prompt:
      'A skeptical colleague objects: "Options prices are just whatever traders feel like paying — there\'s no logic to them." Using the course\'s ideas, respond: explain the five inputs to an option\'s price, what implied volatility is and how it is extracted from the price, and what the Black-Scholes idea of "expected payoff" means. (4–6 sentences.)',
    correctAnswer:
      "An option's price depends on the stock price, strike, time to expiration, interest rate, and volatility. Because future volatility cannot be directly observed, implied volatility is found by taking the market price and solving backward for the volatility that makes the pricing formula produce that price. Black-Scholes frames fair value as the discounted expected payoff across possible stock-price paths under an assumed volatility. The model gives a structure for pricing, but its result is only as good as its assumptions about future movement.",
    explanation:
      "The response should name all five inputs, define implied volatility as a value inferred from the market price, and summarize expected payoff under an assumed volatility.",
    hint: "Explain which four inputs are observable and which one the market price lets you infer.",
  },
  {
    topicSlug: "implied-vs-realized",
    prompt:
      "Right after a market crash, an investor wants to buy the bottom and is choosing between buying shares and buying call options. Explain why calls are especially expensive at that moment, what will likely happen to implied volatility as the panic fades, and why shares may be the better choice. (4–6 sentences.)",
    correctAnswer:
      "A crash drives fear and implied volatility higher, and that elevated IV is embedded in the price of calls. If panic fades, IV may fall and reduce option value through vega even if the stock rebounds. Shares have no expiration, theta decay, or vega exposure, so the investor receives the rebound without first overcoming those option-specific costs. This explains why shares can be a cleaner way to express a view about recovery, though neither choice guarantees a profit.",
    explanation:
      "The response should connect crash-related IV to call premiums, explain a possible volatility contraction, and contrast shares with options' time and volatility exposure.",
    hint: "Track the call premium both at the crash and as volatility normalizes.",
  },
];

const FINAL: Problem[] = [
  {
    topicSlug: "option-pricing",
    prompt:
      "Someone insists, \"If I'm right about which way a stock is going, buying options is the best way to profit from it.\" Using the course's ideas about time value, theta, vega, and implied volatility, argue why being right about direction is not enough. Use a concrete example. (5–7 sentences.)",
    correctAnswer:
      "An option buyer must be right about more than direction: the stock must move far enough, soon enough, to overcome the premium paid. The premium includes time value, which theta erodes as expiration approaches. It also reflects implied volatility, so a buyer can lose through vega if volatility falls even while the stock rises. For example, after a sharp selloff, calls on a semiconductor fund may be expensive because IV is extreme; an 8% rebound can still produce little option profit when vega and theta offset delta. Shares avoid expiration, theta, and vega, although they still carry market risk. The Greeks show why a directional forecast alone does not establish that an option is attractively priced.",
    explanation:
      "The answer should combine time value, theta, vega, implied volatility, and a concrete example to show why direction alone is insufficient.",
    hint: "Use the post-selloff rebound case and account for all the forces changing the option premium.",
  },
];

export const readerSamples = [
  {
    title: "Practice Homework (Sampler)",
    questions: [...HOMEWORK_1, ...HOMEWORK_2].map((q, i) => ({
      label: `Problem ${i + 1} (Topic ${q.topicSlug})`,
      prompt: q.prompt,
    })),
  },
  {
    title: "Sample Exam Questions",
    questions: [...FINAL, ...COURSE_TEST].map((q, i) => ({
      label: `Question ${i + 1} (${i === 0 ? "Final" : "Course Test"} — Stock Market Analysis 1: Options and Volatility)`,
      prompt: q.prompt,
    })),
  },
];

const ASSIGNMENTS: CourseAssignment[] = [
  {
    kind: "homework",
    title: "Homework 1 — Option pricing and the Greeks",
    instructions:
      "Complete 12 case-based questions using the response length in each prompt.",
    problems: HOMEWORK_1,
  },
  {
    kind: "homework",
    title: "Homework 2 — Implied and realized volatility",
    instructions:
      "Complete 12 case-based questions using the response length in each prompt.",
    problems: HOMEWORK_2,
  },
  {
    kind: "test",
    title: "Course Test — Options and Volatility",
    instructions:
      "Apply both sessions to 13 cases. Follow the response length in each prompt.",
    problems: COURSE_TEST,
  },
  {
    kind: "final",
    title: "Final — Options and Volatility",
    instructions:
      "Complete 13 cumulative cases, including a final written analysis.",
    problems: [...COURSE_TEST, ...FINAL],
  },
];

const PRIMERS = [
  {
    slug: "reasoning-primer-subject",
    title: "How to reason about options cases",
    blurb:
      "Ungraded practice applying the course's options and volatility ideas to concrete cases.",
    lectureTitle: "Primer: How to reason about options cases",
    body: SUBJECT_PRIMER,
  },
  {
    slug: "reasoning-primer-general",
    title: "Core reasoning skills",
    blurb:
      "Ungraded practice with analysis, inference, evaluation, deduction, and induction.",
    lectureTitle: "Primer: Core reasoning skills",
    body: GENERAL_PRIMER,
  },
];

async function writeCourseContent(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
): Promise<void> {
  const current = await tx.select().from(topicsTable);
  const activeTopicSlugs = COURSE_TOPICS.map((topic) => topic.slug);
  const existingBySlug = new Map(current.map((topic) => [topic.slug, topic]));

  if (current.length > 0) {
    const legacyCourse = existingBySlug.has("the-unconscious");
    const alreadyHasMarketCourse = activeTopicSlugs.some((slug) =>
      existingBySlug.has(slug),
    );
    if (!legacyCourse && !alreadyHasMarketCourse) {
      throw new Error(
        "Refusing to replace an unrecognized non-empty course database.",
      );
    }

    if (legacyCourse) {
      const archiveIds = current
        .filter(
          (topic) =>
            topic.weekNumber === 1 && !activeTopicSlugs.includes(topic.slug),
        )
        .map((topic) => topic.id);
      if (archiveIds.length > 0) {
        await tx
          .update(topicsTable)
          .set({ position: 1000, weekNumber: 999 })
          .where(inArray(topicsTable.id, archiveIds));
        for (const old of current.filter(
          (t) =>
            archiveIds.includes(t.id) && t.slug.startsWith("reasoning-primer-"),
        )) {
          await tx
            .update(topicsTable)
            .set({ slug: `archived-${old.id}-${old.slug}` })
            .where(eq(topicsTable.id, old.id));
          existingBySlug.delete(old.slug);
        }
        await tx
          .update(lecturesTable)
          .set({ weekNumber: 999 })
          .where(inArray(lecturesTable.topicId, archiveIds));
        await tx
          .update(assignmentsTable)
          .set({ weekNumber: 999 })
          .where(eq(assignmentsTable.weekNumber, 1));
      }
    }
  }

  const topicIds = new Map<string, number>();
  for (let i = 0; i < COURSE_TOPICS.length; i++) {
    const topic = COURSE_TOPICS[i]!;
    const existing = existingBySlug.get(topic.slug);
    let topicId: number;
    if (existing) {
      topicId = existing.id;
      await tx
        .update(topicsTable)
        .set({
          title: topic.title,
          blurb: topic.blurb,
          weekNumber: 1,
          position: i,
        })
        .where(eq(topicsTable.id, topicId));
      await tx
        .update(lecturesTable)
        .set({
          weekNumber: 1,
          title: topic.title,
          body: topic.body,
          bodyMedium: topic.bodyMedium,
          bodyLong: topic.bodyLong,
        })
        .where(eq(lecturesTable.topicId, topicId));
    } else {
      const [inserted] = await tx
        .insert(topicsTable)
        .values({
          slug: topic.slug,
          title: topic.title,
          blurb: topic.blurb,
          weekNumber: 1,
          position: i,
        })
        .returning();
      if (!inserted) throw new Error(`Failed to insert topic ${topic.slug}`);
      topicId = inserted.id;
      await tx.insert(lecturesTable).values({
        topicId,
        weekNumber: 1,
        title: topic.title,
        body: topic.body,
        bodyMedium: topic.bodyMedium,
        bodyLong: topic.bodyLong,
      });
    }
    topicIds.set(topic.slug, topicId);
  }

  const activeAssignments = await tx
    .select()
    .from(assignmentsTable)
    .where(eq(assignmentsTable.weekNumber, 1));
  if (activeAssignments.length > 0) {
    if (
      activeAssignments.length === ASSIGNMENTS.length &&
      activeAssignments.every((a) => ASSIGNMENTS[a.position]?.title === a.title)
    )
      return;
    throw new Error(
      "Unrecognized active assignments; refusing to mix courses.",
    );
  }

  for (let i = 0; i < ASSIGNMENTS.length; i++) {
    const assignment = ASSIGNMENTS[i]!;
    const [inserted] = await tx
      .insert(assignmentsTable)
      .values({
        kind: assignment.kind,
        title: assignment.title,
        weekNumber: 1,
        position: i,
        isTimed: false,
        timeLimitMinutes: null,
        instructions: assignment.instructions,
      })
      .returning();
    if (!inserted) throw new Error(`Failed to insert ${assignment.title}`);
    // Preserve the original mixed-format distribution. These are structural
    // references only; attempts always receive freshly generated questions.
    const homework = assignment.kind === "homework";
    const size = homework ? 12 : 13;
    for (let position = 0; position < size; position++) {
      const last = position === size - 1;
      const multiple = position < (homework ? 7 : 8);
      const paragraph = last && assignment.kind === "final";
      const brief =
        !paragraph &&
        (last || (position === 11 && assignment.kind === "final"));
      const problem = paragraph
        ? FINAL[0]!
        : assignment.problems[position % assignment.problems.length]!;
      const topicId = topicIds.get(problem.topicSlug);
      if (!topicId) throw new Error(`Unknown topic slug ${problem.topicSlug}`);
      await tx.insert(problemsTable).values({
        assignmentId: inserted.id,
        topicId,
        position,
        prompt: problem.prompt,
        responseType: multiple
          ? "multiple_choice"
          : paragraph || brief
            ? "essay"
            : "short_answer",
        options: multiple
          ? [
              problem.correctAnswer,
              problem.topicSlug === "option-pricing"
                ? "Only the direction of the stock move matters, regardless of time or volatility."
                : "Recent realized volatility determines future movements with certainty.",
            ]
          : null,
        correctAnswer: problem.correctAnswer,
        explanation: problem.explanation,
        hint: problem.hint,
      });
    }
  }
}

export async function seedOptionsCourseIfNeeded(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(824921)`);
    const version = await tx
      .select({ value: seedMetaTable.value })
      .from(seedMetaTable)
      .where(eq(seedMetaTable.key, "content_version"));
    if (version[0]?.value === OPTIONS_COURSE_VERSION) {
      logger.info("Options course content is current; skipping seed");
      return;
    }

    await writeCourseContent(tx);
    await seedOptionsReasoningPrimers(tx);
    await tx
      .insert(seedMetaTable)
      .values({ key: "content_version", value: OPTIONS_COURSE_VERSION })
      .onConflictDoUpdate({
        target: seedMetaTable.key,
        set: { value: OPTIONS_COURSE_VERSION, updatedAt: new Date() },
      });
  });
  logger.info(
    { topics: COURSE_TOPICS.length, assignments: ASSIGNMENTS.length },
    "Options course content seeded without deleting learner history",
  );
}

async function seedOptionsReasoningPrimers(
  tx: Parameters<typeof writeCourseContent>[0],
): Promise<void> {
  for (let index = 0; index < PRIMERS.length; index++) {
    const primer = PRIMERS[index]!;
    const [existing] = await tx
      .select()
      .from(topicsTable)
      .where(eq(topicsTable.slug, primer.slug));
    if (!existing) {
      const [inserted] = await tx
        .insert(topicsTable)
        .values({
          slug: primer.slug,
          title: primer.title,
          weekNumber: 1,
          blurb: primer.blurb,
          position: 900 + index,
        })
        .returning();
      if (!inserted) throw new Error(`Failed to insert primer ${primer.slug}`);
      await tx.insert(lecturesTable).values({
        topicId: inserted.id,
        weekNumber: 1,
        title: primer.lectureTitle,
        body: primer.body,
      });
      continue;
    }

    await tx
      .update(topicsTable)
      .set({
        title: primer.title,
        blurb: primer.blurb,
        weekNumber: 1,
        position: 900 + index,
      })
      .where(eq(topicsTable.id, existing.id));
    await tx
      .update(lecturesTable)
      .set({ weekNumber: 1, title: primer.lectureTitle, body: primer.body })
      .where(eq(lecturesTable.topicId, existing.id));
  }
}
