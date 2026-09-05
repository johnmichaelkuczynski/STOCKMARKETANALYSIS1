import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, lecturesTable } from "@workspace/db";
import { AskTutorBody, AskTutorResponse } from "@workspace/api-zod";
import { chatText, chatJson, FAST_MODEL } from "../lib/ai";
import { requireAiAllowance } from "../lib/usage";

const router: IRouter = Router();

router.get("/tutor/suggestions/:lectureId", async (req, res): Promise<void> => {
  const lectureId = Number(req.params.lectureId);
  if (!Number.isFinite(lectureId)) {
    res.status(400).json({ error: "invalid lectureId" });
    return;
  }
  const [lecture] = await db
    .select()
    .from(lecturesTable)
    .where(eq(lecturesTable.id, lectureId));
  if (!lecture) {
    res.status(404).json({ error: "lecture not found" });
    return;
  }

  const SYSTEM_PROMPT =
    'You are a rigorous psychoanalytic theory tutor writing study questions. Reply as strict JSON of the form {"questions": string[]} with NO other keys.';
  const buildUserPrompt = (extra: string) =>
    extra +
    `From the lecture below, write 6 starter questions that make the student APPLY the lecture's ideas to a CONCRETE NAMED SCENARIO. Every question must name a person, organization, product, or deployed feature and ask the student to reason about that case.\n\n` +
    `THE SINGLE MOST IMPORTANT RULE: every question must contain an explicit, realistic psychoanalytic situation (for example, "After one rescheduled session, Rosa becomes certain her analyst will abandon her" or "Noor becomes tense whenever a forgotten quarrel is indirectly recalled"). Ask the student to identify and apply the relevant psychoanalytic process to THAT named scenario. Reuse concrete lecture cases when available; otherwise invent a tasteful, non-graphic case consistent with the lecture.\n\n` +
    `ABSOLUTELY FORBIDDEN — never produce any of these:\n` +
    `- Questions that ask for a definition ("What is X?", "What does X mean?", "Define X").\n` +
    `- Questions that ask to distinguish or compare concepts in the abstract ("How do X and Y differ?", "What is the difference between X and Y?", "How does X relate to Y?").\n` +
    `- Questions about terminology, labels, or what something is "called".\n` +
    `- Any question that could be answered without referring to a specific named case.\n` +
    `- One-word, terminology-recall, or bare yes/no questions; every answer must require exactly one reasoned sentence.\n\n` +
    `If a question does not name a concrete example and ask the student to reason about it, REWRITE it until it does.\n\n` +
    `GOOD vs BAD:\n` +
    `- BAD: "What's the difference between vertical and horizontal scaling?"\n` +
    `- GOOD: "After one rescheduled session, Rosa expects abandonment; explain how transference replays her earlier pattern with the analyst."\n` +
    `- BAD: "What is repression?"\n` +
    `- GOOD: "Noor cannot recall a conflict-laden exchange but becomes tense around related cues; explain how repression and the return of the repressed organize this sequence."\n\n` +
    `Cover several different major ideas from the reading across the 6 questions. One clear sentence each (roughly 18–35 words), no compound double-questions. Each must require exactly one reasoned sentence as the answer.\n\n` +
    `Return exactly 6 questions.\n\nLECTURE TITLE: ${lecture.title}\n\nLECTURE BODY:\n"""\n${lecture.body}\n"""`;

  // Reject abstract / definition / comparison questions so none reach the UI.
  // Kept precise to avoid false-positives on valid case questions (e.g. "What
  // should Alex do after lying?"), since the prompt + retry do the heavy lifting.
  const isAbstract = (q: string): boolean => {
    const t = q.toLowerCase().trim();
    const capitalized = q.match(/\b[A-Z][A-Za-z]*(?:['’]s)?\b/g) ?? [];
    const questionWords = new Set([
      "A",
      "An",
      "At",
      "For",
      "How",
      "In",
      "The",
      "What",
      "When",
      "Where",
      "Which",
      "Why",
    ]);
    const hasNamedScenario = capitalized.some(
      (word) => !questionWords.has(word.replace(/['’]s$/, "")),
    );
    const requiresReasoning =
      /\b(analy[sz]e|explain|judge|decide|predict|recommend|diagnose|justify|reason|evaluate|should)\b/.test(
        t,
      );
    return (
      !hasNamedScenario ||
      !requiresReasoning ||
      /\bdefine\b/.test(t) ||
      /\bwhat does .+\bmean\b/.test(t) ||
      /\bwhat (is|are) (the )?(meaning|definition)\b/.test(t) ||
      /\bdifference between\b/.test(t) ||
      /\bhow (do|does) .+ (differ|relate)\b/.test(t) ||
      /\bwhat (distinguishes|makes) .+ (from|rather than)\b/.test(t) ||
      /\bwhat (is|are) .+ called\b/.test(t)
    );
  };

  const generate = async (extra: string): Promise<string[]> => {
    const out = await chatJson<{ questions: string[] }>(
      SYSTEM_PROMPT,
      buildUserPrompt(extra),
      FAST_MODEL,
    );
    return Array.isArray(out?.questions)
      ? out.questions.filter((q) => typeof q === "string" && q.trim().length > 0)
      : [];
  };

  try {
    const good: string[] = [];
    const seen = new Set<string>();
    const retryNote =
      "Your previous attempt included abstract, definition-style, or unnamed questions, which are unacceptable. EVERY question MUST name a specific person, organization, product, or deployed feature and require exactly one reasoned sentence about its concrete situation. ";
    // Refill loop: regenerate until we have 6 concrete questions.
    for (let attempt = 0; attempt < 3 && good.length < 6; attempt++) {
      const batch = (await generate(attempt === 0 ? "" : retryNote)).filter(
        (q) => !isAbstract(q),
      );
      for (const q of batch) {
        if (good.length >= 6) break;
        const key = q.toLowerCase().trim();
        if (!seen.has(key)) {
          good.push(q);
          seen.add(key);
        }
      }
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ questions: good.slice(0, 6) });
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.json({ questions: [] });
  }
});

router.post("/tutor/ask", async (req, res): Promise<void> => {
  const parsed = AskTutorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { message, selectedLectureText } = parsed.data;

  const sys =
    "You are an encouraging, rigorous tutor for Basic Tenets of Psychoanalysis. Teach psychoanalytic concepts as accurate and operative, explaining them step by step through tasteful concrete cases. Show how observations disclose unconscious wishes, conflicts, defenses, dream-work, transference, and other named psychoanalytic processes. Keep discussion within psychoanalytic theory, respect the person's dignity, and never diagnose a real person from limited material. Keep replies short (3-6 sentences) unless the student asks for more detail. Never just give the answer—guide the student toward accurate psychoanalytic application.";
  const user = selectedLectureText
    ? `Context from the lecture the student is reading:\n"""\n${selectedLectureText}\n"""\n\nStudent question: ${message}`
    : message;

  if (!(await requireAiAllowance(req, res, "ai_feedback"))) return;

  let text = "";
  try {
    text = await chatText(sys, user);
  } catch {
    text =
      "I'm having trouble reaching the tutor service right now. Try again in a moment, and consider re-reading the relevant section of the lecture.";
  }
  res.json(AskTutorResponse.parse({ text, audioUrl: null }));
});

export default router;
