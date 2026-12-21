import { courseApi } from "@/lib/course";
import { useState } from "react";
import { Layout } from "@/components/layout/Layout";
import { CheckCircle2, XCircle, Loader2, PlayCircle, Activity, ShieldCheck, FileCheck2 } from "lucide-react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type Step = {
  name: string;
  ok: boolean;
  ms: number;
  detail?: string;
  error?: string;
};
type RunResult = {
  ok: boolean;
  generatedAt: string;
  steps: Step[];
};

type AssignmentProofEvent = {
  type: string;
  ok?: boolean;
  problemId?: number;
  index?: number;
  prompt?: string;
  answer?: string;
  expectedAnswer?: string;
  responseType?: string;
  gradingPath?: string;
  source?: string;
  chars?: number;
  paragraphs?: number;
  hash?: string;
  detail?: string;
  error?: string;
  generatedChars?: number;
  storedChars?: number;
  gradedChars?: number;
  generatedHash?: string;
  storedHash?: string;
  gradedHash?: string;
  exactStoredMatch?: boolean;
  exactGradedMatch?: boolean;
  gradedCorrect?: boolean;
  gradePercent?: number;
  graderExplanation?: string;
  detectionBypassed?: boolean;
  detectionProof?: string;
  score?: number;
  total?: number;
  percent?: number;
};

const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`.replace(
  /^\/api/,
  "/api",
);

function apiUrl(path: string): string {
  // The api-server is mounted at /api at the proxy level, not under the artifact path.
  return `${courseApi}${path}`;
}

function StepRow({ s }: { s: Step }) {
  return (
    <div className="flex items-start gap-3 py-2 border-b border-border last:border-0">
      {s.ok ? (
        <CheckCircle2 className="w-5 h-5 text-green-700 mt-0.5 shrink-0" />
      ) : (
        <XCircle className="w-5 h-5 text-red-700 mt-0.5 shrink-0" />
      )}
      <div className="flex-1 min-w-0">
        <div className="font-medium text-sm">{s.name}</div>
        {s.detail && (
          <div className="text-xs text-muted-foreground mt-0.5 break-words">{s.detail}</div>
        )}
        {s.error && (
          <div className="text-xs text-red-700 mt-0.5 break-words font-mono">{s.error}</div>
        )}
      </div>
      <div className="text-xs text-muted-foreground tabular-nums shrink-0">{s.ms} ms</div>
    </div>
  );
}

function ResultCard({ title, result }: { title: string; result: RunResult | null }) {
  if (!result) return null;
  const passed = result.steps.filter((s) => s.ok).length;
  const total = result.steps.length;
  return (
    <div className="border border-border rounded-lg bg-card">
      <div className="px-5 py-3 border-b border-border flex items-center justify-between">
        <div className="font-serif text-lg">{title}</div>
        <div
          className={`text-sm font-medium ${
            result.ok ? "text-green-700" : "text-red-700"
          }`}
        >
          {passed}/{total} passed
        </div>
      </div>
      <div className="px-5 py-2">
        {result.steps.map((s, i) => (
          <StepRow key={i} s={s} />
        ))}
      </div>
    </div>
  );
}

export default function Diagnostics() {
  const [sysBusy, setSysBusy] = useState(false);
  const [synthBusy, setSynthBusy] = useState(false);
  const [qcBusy, setQcBusy] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const [sysResult, setSysResult] = useState<RunResult | null>(null);
  const [synthResult, setSynthResult] = useState<RunResult | null>(null);
  const [qcResult, setQcResult] = useState<RunResult | null>(null);
  const [sysError, setSysError] = useState<string | null>(null);
  const [synthError, setSynthError] = useState<string | null>(null);
  const [qcError, setQcError] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [proofEvents, setProofEvents] = useState<AssignmentProofEvent[]>([]);

  async function runSystem() {
    setSysBusy(true);
    setSysError(null);
    setSysResult(null);
    try {
      const r = await fetch(apiUrl("/diagnostics/system"));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setSysResult(await r.json());
    } catch (e) {
      setSysError(e instanceof Error ? e.message : String(e));
    } finally {
      setSysBusy(false);
    }
  }

  async function runSynthetic() {
    setSynthBusy(true);
    setSynthError(null);
    setSynthResult(null);
    try {
      const r = await fetch(apiUrl("/diagnostics/synthetic-run"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setSynthResult(await r.json());
    } catch (e) {
      setSynthError(e instanceof Error ? e.message : String(e));
    } finally {
      setSynthBusy(false);
    }
  }

  async function runQualityControl() {
    setQcBusy(true);
    setQcError(null);
    setQcResult(null);
    try {
      const r = await fetch(apiUrl("/diagnostics/quality-control"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setQcResult(await r.json());
    } catch (e) {
      setQcError(e instanceof Error ? e.message : String(e));
    } finally {
      setQcBusy(false);
    }
  }

  async function runAssignmentProof() {
    setProofBusy(true);
    setProofError(null);
    setProofEvents([]);
    try {
      const response = await fetch(apiUrl("/diagnostics/assignment-answer-proof"), {
        method: "POST",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!response.body) throw new Error("The diagnostic stream did not open");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as AssignmentProofEvent;
          setProofEvents((previous) => [...previous, event]);
          if (event.type === "failed") {
            setProofError(event.error ?? "The proof test failed");
          }
        }
        if (done) break;
      }
      if (buffer.trim()) {
        const event = JSON.parse(buffer) as AssignmentProofEvent;
        setProofEvents((previous) => [...previous, event]);
      }
    } catch (error) {
      setProofError(error instanceof Error ? error.message : String(error));
    } finally {
      setProofBusy(false);
    }
  }

  const proofAnswers = proofEvents.filter((event) => event.type === "answer");
  const proofComplete = proofEvents.findLast((event) => event.type === "complete");

  return (
    <Layout>
      <div className="max-w-4xl mx-auto p-8 space-y-8">
        <div>
          <h1 className="font-serif text-3xl mb-1">Diagnostics</h1>
          <p className="text-muted-foreground">
            Three self-tests to verify the course app is healthy end-to-end.
          </p>
        </div>

        <section className="space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl flex items-center gap-2">
                <Activity className="w-5 h-5" /> Diagnostic 1 — System check
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Verifies database connectivity, content seed, OpenAI integration (chat + JSON
                mode), detection pipeline, and the grader. Takes a few seconds.
              </p>
            </div>
            <button
              onClick={runSystem}
              disabled={sysBusy}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60"
            >
              {sysBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {sysBusy ? "Running…" : "Run system check"}
            </button>
          </div>
          {sysError && (
            <div className="text-sm text-red-700 font-mono">{sysError}</div>
          )}
          <ResultCard title="System check results" result={sysResult} />
        </section>

        <section className="space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl flex items-center gap-2">
                <Activity className="w-5 h-5" /> Diagnostic 2 — Synthetic student
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Walks a synthetic student through the whole course: reads every lecture,
                starts and submits every assignment (homework, tests, midterm, final), runs
                adaptive practice, asks the AI tutor, and triggers AI + diachronic detection.
                This exercises every endpoint a real student would touch and can take
                several minutes (each grade and generation is an LLM call). The AI detector
                will fire on the synthetic answers — that is the intended behavior.
              </p>
            </div>
            <button
              onClick={runSynthetic}
              disabled={synthBusy}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60"
            >
              {synthBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {synthBusy ? "Running…" : "Run synthetic student"}
            </button>
          </div>
          {synthError && (
            <div className="text-sm text-red-700 font-mono">{synthError}</div>
          )}
          <ResultCard title="Synthetic student results" result={synthResult} />
        </section>

        <section className="space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl flex items-center gap-2">
                <FileCheck2 className="w-5 h-5" /> Diagnostic 3 — Live answer and grading proof
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Writes substantive answers for a real assignment in real time, including a
                flexibly graded written answer and a deterministically graded multiple-choice
                answer. It displays the question, expected answer, numerical grade, feedback,
                and proof that each saved answer was the text graded. The isolated test attempt
                is deleted automatically.
              </p>
            </div>
            <button
              onClick={runAssignmentProof}
              disabled={proofBusy}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60"
              data-testid="button-run-assignment-proof"
            >
              {proofBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {proofBusy ? "Writing and grading…" : "Run live answer proof"}
            </button>
          </div>

          {proofError && (
            <div className="rounded-md border border-red-700/40 bg-red-50 p-4 text-sm text-red-700 font-mono">
              FAIL: {proofError}
            </div>
          )}

          {proofEvents.length > 0 && (
            <div className="space-y-4" aria-live="polite">
              <div className="rounded-lg border border-border bg-card p-4 space-y-2">
                <div className="font-medium">Live activity</div>
                {proofEvents
                  .filter((event) => !["answer", "verification"].includes(event.type))
                  .map((event, index) => (
                    <div key={index} className="flex items-start gap-2 text-sm">
                      {event.type === "failed" || event.ok === false ? (
                        <XCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                      ) : event.type === "complete" ? (
                        <CheckCircle2 className="w-4 h-4 text-green-700 mt-0.5 shrink-0" />
                      ) : (
                        <Loader2 className={`w-4 h-4 mt-0.5 shrink-0 ${proofBusy ? "animate-spin" : ""}`} />
                      )}
                      <span>{event.detail ?? event.type}</span>
                    </div>
                  ))}
              </div>

              {proofAnswers.map((answerEvent) => {
                const verification = proofEvents.find(
                  (event) =>
                    event.type === "verification" &&
                    event.problemId === answerEvent.problemId,
                );
                return (
                  <div
                    key={answerEvent.problemId}
                    className="rounded-lg border border-border bg-card overflow-hidden"
                    data-testid={`assignment-proof-${answerEvent.problemId}`}
                  >
                    <div className="border-b border-border px-5 py-3">
                      <div className="font-serif text-lg">
                        Live answer {(answerEvent.index ?? 0) + 1}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">
                         {answerEvent.responseType?.replace("_", " ")} · {answerEvent.gradingPath} · {answerEvent.chars} characters · {answerEvent.paragraphs} paragraphs ·
                        hash {answerEvent.hash} · {answerEvent.source}
                      </div>
                    </div>
                    <div className="p-5 space-y-4">
                      <div>
                        <div className="text-sm font-semibold mb-1">Real assignment question</div>
                        <div className="text-sm">
                          <MarkdownRenderer content={answerEvent.prompt ?? ""} />
                        </div>
                      </div>
                      <div>
                        <div className="text-sm font-semibold mb-1">
                          Answer written on the spot
                        </div>
                        <div className="whitespace-pre-wrap text-sm leading-relaxed rounded-md bg-secondary/40 border border-border p-4">
                          {answerEvent.answer}
                        </div>
                      </div>
                      <div>
                        <div className="text-sm font-semibold mb-1">Expected answer</div>
                        <div className="whitespace-pre-wrap text-sm leading-relaxed rounded-md bg-secondary/40 border border-border p-4">
                          {answerEvent.expectedAnswer}
                        </div>
                      </div>
                      {verification ? (
                        <div
                          className={`rounded-md border p-4 ${
                            verification.exactStoredMatch && verification.exactGradedMatch
                              ? "border-green-700/40 bg-green-50"
                              : "border-red-700/40 bg-red-50"
                          }`}
                        >
                          <div className="font-semibold flex items-center gap-2">
                            {verification.exactStoredMatch && verification.exactGradedMatch ? (
                              <CheckCircle2 className="w-5 h-5 text-green-700" />
                            ) : (
                              <XCircle className="w-5 h-5 text-red-700" />
                            )}
                            Character-for-character verification
                          </div>
                          <div className="grid sm:grid-cols-3 gap-3 mt-3 text-sm">
                            <div>
                              Generated: <strong>{verification.generatedChars}</strong> chars
                              <div className="font-mono text-xs">{verification.generatedHash}</div>
                            </div>
                            <div>
                              Stored: <strong>{verification.storedChars}</strong> chars
                              <div className="font-mono text-xs">{verification.storedHash}</div>
                            </div>
                            <div>
                              Graded: <strong>{verification.gradedChars}</strong> chars
                              <div className="font-mono text-xs">{verification.gradedHash}</div>
                            </div>
                          </div>
                          <div className="mt-3 text-sm">
                            Database match: <strong>{verification.exactStoredMatch ? "PASS" : "FAIL"}</strong>
                            {" · "}
                            Grader-input match: <strong>{verification.exactGradedMatch ? "PASS" : "FAIL"}</strong>
                            {" · "}
                            Graded result: <strong>{verification.gradedCorrect ? "PASS (correct)" : "FAIL (incorrect)"}</strong>
                            {" · "}
                            Numerical grade: <strong>{verification.gradePercent}%</strong>
                          </div>
                          <div className="mt-2 text-sm text-muted-foreground">
                            Grader explanation: {verification.graderExplanation}
                          </div>
                          {verification.responseType === "multiple_choice" && (
                            <div
                              className={`mt-3 text-sm font-medium ${
                                verification.detectionBypassed ? "text-green-800" : "text-red-700"
                              }`}
                            >
                              {verification.detectionProof}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Waiting for storage and grading verification…
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {proofComplete && (
                <div
                  className={`rounded-lg border p-5 text-lg font-semibold ${
                    proofComplete.ok
                      ? "border-green-700/40 bg-green-50 text-green-900"
                      : "border-red-700/40 bg-red-50 text-red-900"
                  }`}
                  data-testid="assignment-proof-result"
                >
                  {proofComplete.detail} Score: {proofComplete.score}/{proofComplete.total}.
                </div>
              )}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl flex items-center gap-2">
                <ShieldCheck className="w-5 h-5" /> Diagnostic 4 — Answer-key quality control
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Uses OpenAI to independently re-derive the answer to a sample of course
                problems across the entire course and verify that each seeded answer key is a
                legitimate, correct, and unambiguous answer to its prompt. Any key the model
                judges wrong, off-topic, or ambiguous is flagged before a student is ever
                graded against it. Each review is an LLM call, so this can take a minute.
              </p>
            </div>
            <button
              onClick={runQualityControl}
              disabled={qcBusy}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60"
            >
              {qcBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {qcBusy ? "Running…" : "Run quality control"}
            </button>
          </div>
          {qcError && (
            <div className="text-sm text-red-700 font-mono">{qcError}</div>
          )}
          <ResultCard title="Answer-key quality-control results" result={qcResult} />
        </section>
      </div>
    </Layout>
  );
}
