import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "wouter";
import {
  useStartPracticeSession,
  useNextPracticeProblem,
  useGradePracticeAnswer,
  useGetTopicAnalytics,
  type PracticeProblem,
  type PracticeGrade,
  type KeystrokeTrace,
} from "@workspace/api-client-react";
import { Layout } from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { AnswerInput } from "@/components/AnswerInput";
import { ArrowLeft, CheckCircle2, XCircle, RefreshCw } from "lucide-react";

function difficultyFromAccuracy(attempts: number, accuracy: number): {
  value: number;
  label: string;
  rationale: string;
} {
  if (attempts === 0) {
    return {
      value: 2.0,
      label: "easy",
      rationale: "You haven't practiced this topic yet — starting at an easy level.",
    };
  }
  if (accuracy < 40) {
    return {
      value: 1.5,
      label: "very easy",
      rationale: `Your accuracy on this topic is ${accuracy}% — starting with foundational problems.`,
    };
  }
  if (accuracy < 70) {
    return {
      value: 2.5,
      label: "easy-medium",
      rationale: `Your accuracy on this topic is ${accuracy}% — starting at a comfortable level to build confidence.`,
    };
  }
  if (accuracy < 90) {
    return {
      value: 3.5,
      label: "medium-hard",
      rationale: `You're doing well on this topic (${accuracy}%) — pushing into harder problems.`,
    };
  }
  return {
    value: 4.5,
    label: "challenging",
    rationale: `You've mastered the basics here (${accuracy}%) — going to challenging problems.`,
  };
}

export default function TopicPractice() {
  const params = useParams<{ topicId: string }>();
  const topicId = parseInt(params.topicId ?? "", 10);

  const { data: topics, isLoading: topicsLoading } = useGetTopicAnalytics();
  const topic = topics?.find((t) => t.topicId === topicId);

  const [sessionId, setSessionId] = useState<number | null>(null);
  const [problem, setProblem] = useState<PracticeProblem | null>(null);
  const [answer, setAnswer] = useState("");
  const [grade, setGrade] = useState<PracticeGrade | null>(null);
  const [trace, setTrace] = useState<KeystrokeTrace>({
    keystrokeCount: 0,
    eraseCount: 0,
    durationMs: 0,
  });
  const [history, setHistory] = useState<{ correct: boolean; difficulty: number }[]>([]);

  const start = useStartPracticeSession();
  const next = useNextPracticeProblem();
  const grader = useGradePracticeAnswer();

  const tuning = useMemo(() => {
    if (!topic) return null;
    return difficultyFromAccuracy(topic.attempts, topic.accuracy);
  }, [topic]);

  useEffect(() => {
    if (sessionId != null) return;
    if (Number.isNaN(topicId)) return;
    if (topicsLoading) return;
    if (!tuning) return;
    start.mutate(
      {
        data: {
          tutorEnabled: true,
          focusOnWeaknesses: false,
          topicId,
          initialDifficulty: tuning.value,
        },
      },
      {
        onSuccess: (s) => {
          setSessionId(s.id);
          loadNext(s.id);
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId, topicsLoading, tuning]);

  function loadNext(sid: number) {
    setAnswer("");
    setGrade(null);
    setTrace({ keystrokeCount: 0, eraseCount: 0, durationMs: 0 });
    setProblem(null);
    next.mutate(
      { sessionId: sid, data: { topicId } },
      { onSuccess: (p) => setProblem(p) },
    );
  }

  function submit() {
    if (!sessionId || !problem) return;
    grader.mutate(
      { sessionId, data: { problemId: problem.id, answer, trace } },
      {
        onSuccess: (r) => {
          setGrade(r);
          setHistory((h) => [
            ...h,
            { correct: r.correct, difficulty: problem.difficulty ?? 0 },
          ]);
        },
      },
    );
  }

  if (Number.isNaN(topicId)) {
    return (
      <Layout>
        <div className="p-8 max-w-3xl mx-auto">
          <div className="text-red-700">Invalid topic.</div>
          <Link href="/analytics" className="text-primary underline">
            Back to analytics
          </Link>
        </div>
      </Layout>
    );
  }

  const sessionCorrect = history.filter((h) => h.correct).length;

  return (
    <Layout>
      <div className="p-6 md:p-8 max-w-3xl mx-auto w-full flex flex-col gap-5">
        <div>
          <Link
            href="/analytics"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to analytics
          </Link>
        </div>

        <div className="flex flex-col gap-1">
          <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
            Topic practice
          </div>
          <h1 className="font-serif text-3xl">
            {topic?.topicTitle ?? (topicsLoading ? "Loading…" : `Topic ${topicId}`)}
          </h1>
          {topic && (
            <div className="text-sm text-muted-foreground">
              Day {topic.weekNumber} · {topic.attempts} prior attempt
              {topic.attempts === 1 ? "" : "s"} · {topic.accuracy}% accuracy ·{" "}
              <span className="uppercase tracking-wider font-semibold">
                {topic.strengthLabel}
              </span>
            </div>
          )}
          {tuning && (
            <div className="mt-2 text-sm bg-secondary/60 border rounded-md p-3">
              <span className="font-semibold">Starting at {tuning.label}</span> ·{" "}
              {tuning.rationale} Difficulty will adapt as you go — right answers push it
              up, wrong ones bring it down.
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-b pb-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {problem?.difficulty != null && (
              <>Current difficulty {problem.difficulty.toFixed(1)}/5</>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="text-xs text-muted-foreground">
              Session score: {sessionCorrect}/{history.length}
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => sessionId && loadNext(sessionId)}
              disabled={next.isPending || grader.isPending || !sessionId}
            >
              <RefreshCw className="w-4 h-4 mr-1" />
              New problem
            </Button>
          </div>
        </div>

        <div className="bg-card border rounded-lg p-4 min-h-[120px]">
          {next.isPending || start.isPending || !problem ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : (
            <MarkdownRenderer content={problem.prompt} />
          )}
        </div>

        {problem?.responseType === "multiple_choice" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Choose one answer</legend>
          {(problem?.options ?? []).map((option, optionIndex) => {
            const selected = answer === option;
            return (
              <label
                key={option}
                className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer ${
                  selected ? "border-primary bg-primary/5" : "hover:bg-secondary/40"
                }`}
              >
                <input
                  type="radio"
                  name={`practice-${problem?.id}`}
                  checked={selected}
                  disabled={!!grade || !problem}
                  onChange={() => {
                    setAnswer(option);
                    setTrace({ keystrokeCount: 1, eraseCount: 0, bulkInsertCount: 0, longestBulkInsertChars: 0, rewriteSegments: 0, durationMs: 0 });
                  }}
                  className="mt-1"
                />
                <span><strong className="mr-2">{String.fromCharCode(65 + optionIndex)}.</strong>{option}</span>
              </label>
            );
          })}
        </fieldset>
        ) : (
          <AnswerInput
            value={answer}
            onChange={(value, nextTrace) => {
              setAnswer(value);
              setTrace(nextTrace);
            }}
            compact={!/five to seven sentences/i.test(problem?.prompt ?? "")}
            disabled={!!grade || !problem}
            placeholder={
              /five to seven sentences/i.test(problem?.prompt ?? "")
                ? "Write one paragraph of five to seven sentences."
                : /one to three sentences/i.test(problem?.prompt ?? "")
                  ? "Write one to three sentences."
                  : "Write exactly one sentence."
            }
          />
        )}

        {grade ? (
          <div
            className={`rounded-md border p-3 ${
              grade.correct
                ? "bg-emerald-50 border-emerald-300"
                : "bg-red-50 border-red-300"
            }`}
          >
            <div
              className={`flex items-center gap-2 font-semibold mb-2 ${
                grade.correct ? "text-emerald-800" : "text-red-800"
              }`}
            >
              {grade.correct ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <XCircle className="w-4 h-4" />
              )}
              {grade.correct ? "Correct" : "Not quite"} — {grade.percent}%
            </div>
            <div className="text-sm prose prose-sm max-w-none">
              <MarkdownRenderer content={grade.explanation} />
            </div>
            {grade.tutorTip && (
              <div className="mt-2 pt-2 border-t border-border/60 text-sm italic text-muted-foreground">
                Tutor tip: {grade.tutorTip}
              </div>
            )}
            <div className="mt-3 flex justify-end">
              <Button
                onClick={() => sessionId && loadNext(sessionId)}
                disabled={next.isPending}
              >
                Next problem
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button
              onClick={submit}
              disabled={!answer.trim() || grader.isPending || !problem}
            >
              {grader.isPending ? "Grading…" : "Submit answer"}
            </Button>
          </div>
        )}
      </div>
    </Layout>
  );
}
