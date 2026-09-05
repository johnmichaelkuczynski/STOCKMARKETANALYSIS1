import React, { useState, useEffect, useRef } from "react";
import { Layout } from "@/components/layout/Layout";
import { useParams, Link } from "wouter";
import { 
  useGetAssignment, 
  useStartAssignmentAttempt, 
  useGetAttempt, 
  useSaveAnswer, 
  useGradeAttemptProblem,
  useSubmitAttempt,
  AttemptResult,
  ImmediateProblemGrade,
  KeystrokeTrace
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AnswerInput } from "@/components/AnswerInput";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { isAdminMode } from "@/lib/adminMode";

type AnswerSaveState = {
  state: "device" | "saving" | "saved" | "error";
  chars: number;
  message: string;
};

function draftKey(attemptId: number, problemId: number): string {
  return `assignment-draft:${attemptId}:${problemId}`;
}

export default function AssignmentRunner() {
  const params = useParams();
  const assignmentId = Number(params.id);
  
  const { data: assignment, isLoading: isLoadingAssignment } = useGetAssignment(assignmentId);
  const startAttempt = useStartAssignmentAttempt();
  const submitAttempt = useSubmitAttempt();
  
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const { data: attempt, refetch: refetchAttempt } = useGetAttempt(attemptId || 0, {
    query: { enabled: !!attemptId, queryKey: ['attempt', attemptId] }
  });
  
  const saveAnswer = useSaveAnswer();
  const gradeProblem = useGradeAttemptProblem();

  const [currentProblemIdx, setCurrentProblemIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const answersRef = useRef<Record<number, string>>({});
  const tracesRef = useRef<Record<number, KeystrokeTrace>>({});
  const saveTimersRef = useRef<Record<number, number>>({});
  const saveChainsRef = useRef<Record<number, Promise<unknown>>>({});
  const submittingRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveStates, setSaveStates] = useState<Record<number, AnswerSaveState>>({});
  const [navigationPending, setNavigationPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [questionGrades, setQuestionGrades] = useState<Record<number, ImmediateProblemGrade>>({});

  useEffect(() => {
    if (assignment && assignmentId && !attemptId && !startAttempt.isPending && !result) {
      startAttempt.mutate({ assignmentId }, {
        onSuccess: (data) => {
          setAttemptId(data.id);
          const initialAnswers: Record<number, string> = {};
          const serverAnswers = new Map(data.answers.map((answer) => [answer.problemId, answer]));
          const initialTraces: Record<number, KeystrokeTrace> = {};
          const initialSaveStates: Record<number, AnswerSaveState> = {};
          for (const problem of assignment?.problems ?? []) {
            const serverAnswer = serverAnswers.get(problem.id);
            let answer = serverAnswer?.answer ?? "";
            let trace: KeystrokeTrace = {
              keystrokeCount: serverAnswer?.keystrokeCount ?? 0,
              eraseCount: serverAnswer?.eraseCount ?? 0,
              bulkInsertCount: serverAnswer?.bulkInsertCount ?? 0,
              longestBulkInsertChars: serverAnswer?.longestBulkInsertChars ?? 0,
              rewriteSegments: serverAnswer?.rewriteSegments ?? 0,
              durationMs: serverAnswer?.durationMs ?? 0,
            };
            const localDraft = window.localStorage.getItem(draftKey(data.id, problem.id));
            if (localDraft) {
              try {
                const parsed = JSON.parse(localDraft) as {
                  answer?: string;
                  trace?: KeystrokeTrace;
                };
                if (typeof parsed.answer === "string") answer = parsed.answer;
                if (parsed.trace) trace = parsed.trace;
              } catch {
                answer = localDraft;
              }
            }
            initialAnswers[problem.id] = answer;
            initialTraces[problem.id] = trace;
            initialSaveStates[problem.id] = {
              state: localDraft ? "device" : "saved",
              chars: answer.length,
              message: localDraft
                ? `${answer.length} characters recovered from this device; waiting for server save.`
                : `${answer.length} characters loaded from the server.`,
            };
          }
          data.answers.forEach(a => {
            if (initialAnswers[a.problemId] == null) initialAnswers[a.problemId] = a.answer;
            if (initialTraces[a.problemId] == null) initialTraces[a.problemId] = {
              keystrokeCount: a.keystrokeCount,
              eraseCount: a.eraseCount,
              bulkInsertCount: a.bulkInsertCount,
              longestBulkInsertChars: a.longestBulkInsertChars,
              rewriteSegments: a.rewriteSegments,
              durationMs: a.durationMs,
            };
          });
          answersRef.current = initialAnswers;
          tracesRef.current = initialTraces;
          setAnswers(initialAnswers);
          setSaveStates(initialSaveStates);
        }
      });
    }
  }, [assignment, assignmentId, attemptId, startAttempt, result]);

  useEffect(() => {
    return () => {
      Object.values(saveTimersRef.current).forEach(window.clearTimeout);
    };
  }, []);

  const flushAnswerSave = async (problemId: number) => {
    if (!attemptId || submittingRef.current) return;
    window.clearTimeout(saveTimersRef.current[problemId]);
    const answer = answersRef.current[problemId] ?? "";
    const trace = tracesRef.current[problemId] ?? {
      keystrokeCount: 0,
      eraseCount: 0,
      bulkInsertCount: 0,
      longestBulkInsertChars: 0,
      rewriteSegments: 0,
      durationMs: 0,
    };
    setSaveStates((previous) => ({
      ...previous,
      [problemId]: {
        state: "saving",
        chars: answer.length,
        message: `Saving all ${answer.length} characters to the server…`,
      },
    }));

    const previous = saveChainsRef.current[problemId] ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(() =>
        saveAnswer.mutateAsync({
          attemptId,
          data: { problemId, answer, trace },
        }),
      );
    saveChainsRef.current[problemId] = next;
    try {
      await next;
      if (answersRef.current[problemId] === answer) {
        window.localStorage.removeItem(draftKey(attemptId, problemId));
        setSaveStates((previousStates) => ({
          ...previousStates,
          [problemId]: {
            state: "saved",
            chars: answer.length,
            message: `Server confirmed all ${answer.length} characters saved.`,
          },
        }));
      }
    } catch (error) {
      const message = `Your answer could not be saved to the server: ${(error as Error).message}`;
      setSaveError(message);
      setSaveStates((previousStates) => ({
        ...previousStates,
        [problemId]: {
          state: "error",
          chars: answer.length,
          message: `${answer.length} characters remain safe on this device. Server save failed.`,
        },
      }));
      throw error;
    }
  };

  const scheduleAnswerSave = (problemId: number) => {
    window.clearTimeout(saveTimersRef.current[problemId]);
    saveTimersRef.current[problemId] = window.setTimeout(() => {
      void flushAnswerSave(problemId).catch(() => undefined);
    }, 500);
  };

  const handleAnswerChange = (problemId: number, val: string, trace: KeystrokeTrace) => {
    const nextAnswers = { ...answersRef.current, [problemId]: val };
    answersRef.current = nextAnswers;
    tracesRef.current = { ...tracesRef.current, [problemId]: trace };
    if (attemptId) {
      window.localStorage.setItem(
        draftKey(attemptId, problemId),
        JSON.stringify({ answer: val, trace }),
      );
    }
    setAnswers(nextAnswers);
    setQuestionGrades((previous) => {
      const nextGrades = { ...previous };
      delete nextGrades[problemId];
      return nextGrades;
    });
    setSaveError(null);
    setSaveStates((previous) => ({
      ...previous,
      [problemId]: {
        state: "device",
        chars: val.length,
        message: `${val.length} characters saved immediately on this device.`,
      },
    }));
    scheduleAnswerSave(problemId);
  };

  const handleGradeProblem = async (problemId: number) => {
    if (!attemptId || !(answersRef.current[problemId] ?? "").trim()) return;
    setSubmitError(null);
    try {
      await flushAnswerSave(problemId);
      const grade = await gradeProblem.mutateAsync({ attemptId, problemId });
      setQuestionGrades((previous) => ({ ...previous, [problemId]: grade }));
    } catch (error) {
      setSubmitError(`This answer could not be graded: ${(error as Error).message}`);
    }
  };

  const handleProblemNavigation = async (nextIndex: number) => {
    const currentProblem = assignment?.problems[currentProblemIdx];
    if (!currentProblem) return;
    setNavigationPending(true);
    try {
      await flushAnswerSave(currentProblem.id);
      setCurrentProblemIdx(nextIndex);
    } catch {
      // Keep the student on the current answer until the server confirms it.
    } finally {
      setNavigationPending(false);
    }
  };

  const handleSubmit = () => {
    if (!attemptId || !assignment) return;
    submittingRef.current = true;
    setSubmitError(null);
    Object.values(saveTimersRef.current).forEach(window.clearTimeout);
    saveTimersRef.current = {};

    const finalAnswers = assignment.problems.map((problem) => ({
      problemId: problem.id,
      answer: answersRef.current[problem.id] ?? "",
      trace: tracesRef.current[problem.id] ?? {
        keystrokeCount: 0,
        eraseCount: 0,
        bulkInsertCount: 0,
        longestBulkInsertChars: 0,
        rewriteSegments: 0,
        durationMs: 0,
      },
    }));
    submitAttempt.mutate({ attemptId, data: {
      answers: finalAnswers,
      skipDetection: isAdminMode(),
    } }, {
      onSuccess: (data) => {
        for (const problem of assignment.problems) {
          window.localStorage.removeItem(draftKey(attemptId, problem.id));
        }
        setResult(data);
      },
      onError: (error) => {
        submittingRef.current = false;
        setSubmitError(`The assignment could not be submitted: ${error.message}`);
      },
    });
  };

  if (startAttempt.isError) {
    return (
      <Layout>
        <div className="p-8 max-w-4xl mx-auto w-full">
          <div className="rounded-md border border-destructive/50 bg-destructive/5 p-5 text-destructive">
            The assignment could not be opened safely, so the answer box was not
            enabled. Reload the page to try again.
          </div>
        </div>
      </Layout>
    );
  }

  if (isLoadingAssignment || !assignment || !attemptId) {
    return (
      <Layout>
        <div className="p-8 max-w-4xl mx-auto w-full flex flex-col gap-8">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
          <p className="text-sm text-muted-foreground">
            Opening a protected answer draft…
          </p>
        </div>
      </Layout>
    );
  }

  if (result) {
    return (
      <Layout>
        <div className="p-8 max-w-4xl mx-auto w-full flex flex-col gap-8">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-3xl font-serif font-bold text-primary mb-2">{assignment.title} - Results</h1>
              <p className="text-muted-foreground">Score: {result.percent}% ({result.score}/{result.total})</p>
            </div>
            <Link href={`/assignments`}>
              <Button variant="outline">Back to Assignments</Button>
            </Link>
          </div>
          
          <div className="flex flex-col gap-6">
            {result.perProblem.map((pr, idx) => (
              <div key={pr.problemId} className={`p-6 rounded-lg border ${pr.correct ? 'border-chart-2/50 bg-chart-2/5' : 'border-destructive/50 bg-destructive/5'}`}>
                <h3 className="font-medium mb-2">Problem {idx + 1}</h3>
                <div className="mb-4">
                  <span className="text-sm font-semibold">Your Answer:</span>
                  <div className="mt-1 whitespace-pre-wrap leading-relaxed">
                    {pr.userAnswer || "No answer"}
                  </div>
                </div>
                {!pr.correct && pr.correctAnswer && (
                  <div className="mb-4 text-primary">
                    <span className="text-sm font-semibold">Correct Answer:</span>
                    <div className="font-mono mt-1">{pr.correctAnswer}</div>
                  </div>
                )}
                <div>
                  <span className="text-sm font-semibold">Explanation:</span>
                  <div className="mt-1 text-sm"><MarkdownRenderer content={pr.explanation} /></div>
                </div>
                
                {/* AI Flags */}
                {result.detection.find(d => d.problemId === pr.problemId)?.aiFlagged && (
                  <div className="mt-4 p-3 bg-secondary rounded-md text-sm border border-secondary-border">
                    <strong className="text-chart-4">Flagged content accepted — no penalty during initial phase.</strong>
                    <p className="text-muted-foreground mt-1">{result.detection.find(d => d.problemId === pr.problemId)?.rationale}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </Layout>
    );
  }

  const currentProblem = assignment.problems[currentProblemIdx];

  return (
    <Layout>
      <div className="p-8 max-w-4xl mx-auto w-full flex flex-col gap-6 pb-24">
        <div className="flex justify-between items-center border-b pb-4">
          <div>
            <h1 className="text-2xl font-serif font-bold text-primary">{assignment.title}</h1>
            <p className="text-sm text-muted-foreground">Problem {currentProblemIdx + 1} of {assignment.problems.length}</p>
          </div>
          {attempt?.deadlineAt && (
            <div className="text-destructive font-mono font-bold px-3 py-1 rounded bg-destructive/10 border border-destructive/20">
              Deadline: {new Date(attempt.deadlineAt).toLocaleTimeString()}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-chart-2/40 bg-chart-2/5 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-foreground">
            <strong>This is the graded {assignment.kind} — the tutor is off and your work is scored.</strong>{" "}
            Want to warm up first? Run an unlimited practice version that gives
            feedback and keeps the tutor with you.
          </div>
          <Link href={`/assignments/${assignmentId}/practice`}>
            <Button variant="outline" className="shrink-0">
              ✨ Practice this first
            </Button>
          </Link>
        </div>

        {currentProblem ? (
          <div className="flex flex-col gap-8">
            <div className="prose prose-slate dark:prose-invert max-w-none text-lg">
              <MarkdownRenderer content={currentProblem.prompt} />
            </div>
            <div className="text-sm font-medium text-muted-foreground">
              {currentProblem.responseType === "multiple_choice"
                ? "Choose one answer."
                : currentProblem.responseType === "short_answer"
                  ? "Answer in exactly one sentence."
                  : "Follow the response length stated in the question."}
            </div>
            
            <div className="flex flex-col gap-4">
              {saveError && (
                <div className="rounded-md border border-destructive/50 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {saveError}
                </div>
              )}
              {submitError && (
                <div className="rounded-md border border-destructive/50 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {submitError}
                </div>
              )}
              {currentProblem.responseType === "multiple_choice" ? (
                <fieldset className="flex flex-col gap-3">
                  <legend className="sr-only">Choose one answer</legend>
                  {(currentProblem.options ?? []).map((option, optionIndex) => {
                    const selected = answers[currentProblem.id] === option;
                    return (
                      <label
                        key={option}
                        className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer ${
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card hover:bg-secondary/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`problem-${currentProblem.id}`}
                          value={option}
                          checked={selected}
                          onChange={() =>
                            handleAnswerChange(currentProblem.id, option, {
                              keystrokeCount: 1,
                              eraseCount: 0,
                              bulkInsertCount: 0,
                              longestBulkInsertChars: 0,
                              rewriteSegments: 0,
                              durationMs: 0,
                            })
                          }
                          className="mt-1"
                        />
                        <span>
                          <span className="font-semibold mr-2">
                            {String.fromCharCode(65 + optionIndex)}.
                          </span>
                          {option}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              ) : (
                <AnswerInput
                  value={answers[currentProblem.id] || ""}
                  onChange={(val, trace) => handleAnswerChange(currentProblem.id, val, trace)}
                  compact={currentProblem.responseType === "short_answer"}
                  placeholder={
                    currentProblem.responseType === "essay"
                      ? "Follow the required sentence or paragraph length."
                      : "Write exactly one sentence."
                  }
                />
              )}
              {saveStates[currentProblem.id] && (
                <div
                  className={`rounded-md border px-3 py-2 text-sm ${
                    saveStates[currentProblem.id].state === "error"
                      ? "border-destructive/50 bg-destructive/5 text-destructive"
                      : saveStates[currentProblem.id].state === "saved"
                        ? "border-chart-2/40 bg-chart-2/5 text-foreground"
                        : "border-border bg-secondary/40 text-muted-foreground"
                  }`}
                  data-testid="answer-save-receipt"
                >
                  {saveStates[currentProblem.id].message}
                </div>
              )}
              <Button
                onClick={() => void handleGradeProblem(currentProblem.id)}
                disabled={
                  gradeProblem.isPending ||
                  !(answers[currentProblem.id] ?? "").trim() ||
                  !!questionGrades[currentProblem.id]
                }
                className="self-start"
              >
                {gradeProblem.isPending
                  ? "Grading…"
                  : questionGrades[currentProblem.id]
                    ? "Answer graded"
                    : "Submit answer for grade"}
              </Button>
              {questionGrades[currentProblem.id] && (
                <div
                  className={`rounded-lg border p-4 ${
                    questionGrades[currentProblem.id].correct
                      ? "border-emerald-300 bg-emerald-50"
                      : "border-amber-300 bg-amber-50"
                  }`}
                  data-testid="immediate-question-grade"
                >
                  <div className="text-xl font-bold">
                    Grade: {questionGrades[currentProblem.id].percent}%
                  </div>
                  <div className="mt-1 text-sm">
                    {questionGrades[currentProblem.id].explanation}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-between mt-8 pt-4 border-t">
              <Button 
                variant="outline" 
                  onClick={() => void handleProblemNavigation(Math.max(0, currentProblemIdx - 1))}
                  disabled={currentProblemIdx === 0 || navigationPending}
              >
                  {navigationPending ? "Saving…" : "Previous"}
              </Button>
              
              {currentProblemIdx < assignment.problems.length - 1 ? (
                <Button 
                  onClick={() => void handleProblemNavigation(Math.min(assignment.problems.length - 1, currentProblemIdx + 1))}
                  disabled={navigationPending || !questionGrades[currentProblem.id]}
                >
                  {navigationPending ? "Saving…" : "Next"}
                </Button>
              ) : (
                <Button 
                  onClick={handleSubmit}
                  className="bg-chart-2 hover:bg-chart-2/90 text-white"
                  disabled={submitAttempt.isPending || !questionGrades[currentProblem.id]}
                >
                  {submitAttempt.isPending ? "Submitting..." : "Submit Assignment"}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div>Problem not found.</div>
        )}
      </div>
    </Layout>
  );
}
