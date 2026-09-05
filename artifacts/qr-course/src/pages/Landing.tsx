import { useEffect, useState } from "react";
import { Link } from "wouter";
import { trackVisitor } from "@workspace/api-client-react";
import {
  BarChart3,
  BookOpen,
  MessagesSquare,
  Target,
  ClipboardCheck,
  ShieldCheck,
  Download,
  UsersRound,
} from "lucide-react";
import TopicsRail, {
  COURSE_TOPIC_TITLES,
  pdfUrl,
  txtUrl,
} from "@/components/TopicsRail";
import { PaymentButton } from "@/components/PaymentButton";
import { AuthButton } from "@/components/AuthButton";

const features = [
  {
    icon: BookOpen,
    title: "Three-Depth Lessons",
    body: "Read any topic Short, Medium, or Long — same ideas, your pace.",
  },
  {
    icon: MessagesSquare,
    title: "Section-Scoped Tutor",
    body: "Ask about the exact passage you're on and get a live, grounded answer.",
  },
  {
    icon: Target,
    title: "Adaptive Practice",
    body: "Questions that get harder on a streak and ease off after a miss.",
  },
  {
    icon: ClipboardCheck,
    title: "AI-Graded Work",
    body: "Homework, a course test, and a final — each with written feedback.",
  },
  {
    icon: ShieldCheck,
    title: "Built-In Integrity",
    body: "Every submission is screened for AI authorship, with a clear verdict.",
  },
  {
    icon: BarChart3,
    title: "A Focused 4–6 Hour Course",
    body: "Thirty topics from unconscious conflict and dreams to transference and contemporary listening—designed as preparation for Nano Evolutionary Psychology.",
  },
];

const topics = COURSE_TOPIC_TITLES.map((title) => ({
  session: "Topic",
  title,
}));

function CourseEntryButton({
  label,
  className,
  testId,
}: {
  label: string;
  className: string;
  testId: string;
}) {
  return (
    <Link href="/dashboard">
      <button className={className} data-testid={testId}>
        {label}
      </button>
    </Link>
  );
}

export default function Landing() {
  const [visitorCount, setVisitorCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    trackVisitor()
      .then((result) => {
        if (active) setVisitorCount(result.visitors);
      })
      .catch(() => {
        // The course remains usable if the counter service is temporarily unavailable.
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-3">
          <a
            href="https://zhisystems.ai/"
            aria-label="Visit ZHI Systems"
            className="shrink-0 rounded-md ring-1 ring-border shadow-sm transition-transform hover:scale-105"
          >
            <img
              src={`${import.meta.env.BASE_URL}zhi-logo.png`}
              alt="ZHI Systems logo"
              className="w-8 h-8 rounded-md object-cover"
            />
          </a>
          <span className="font-serif font-semibold text-lg tracking-tight">
            Basic Tenets of Psychoanalysis
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-2 text-sm text-muted-foreground"
            aria-live="polite"
            data-testid="visitor-counter"
          >
            <UsersRound className="h-4 w-4" aria-hidden="true" />
            {visitorCount === null
              ? "Counting…"
              : `${visitorCount.toLocaleString()} ${
                  visitorCount === 1 ? "visitor" : "visitors"
                }`}
          </span>
          <a
            href="mailto:contact@zhisystems.ai"
            className="inline-flex items-center px-4 py-2 rounded-md text-sm font-medium border border-border hover:bg-secondary transition-colors"
          >
            CONTACT@ZHISYSTEMS.AI
          </a>
          <PaymentButton className="px-4 py-2 rounded-md text-sm font-medium border border-border hover:bg-secondary transition-colors" />
          <AuthButton className="px-4 py-2 rounded-md text-sm font-medium border border-border hover:bg-secondary transition-colors" />
          <Link href="/dashboard">
            <button
              className="inline-flex items-center px-4 py-2 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
              data-testid="button-enter-course"
            >
              Enter the course
            </button>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-start">
        <div className="hidden lg:block pl-6 pt-6">
          <TopicsRail />
        </div>
        <div className="flex-1 min-w-0">
        <section className="max-w-4xl mx-auto px-6 pt-20 pb-16 text-center">
          <h1 className="text-4xl md:text-5xl font-serif font-bold text-primary leading-tight mb-8">
            A focused 4–6 hour course in psychoanalytic theory, technique, and clinical interpretation.
          </h1>
          <p className="mx-auto mb-8 max-w-2xl text-base text-muted-foreground">
            Build the core principles with select clinical illustrations, then carry
            that foundation into the later Nano Evolutionary Psychology course.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href="/dashboard">
              <button
                className="inline-flex items-center px-6 py-3 rounded-md text-base font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                data-testid="button-cta-start"
              >
                Start the course
              </button>
            </Link>
            <a
              href={pdfUrl}
              download="basic-tenets-of-psychoanalysis.pdf"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-md text-base font-medium border border-border hover:bg-secondary transition-colors"
              data-testid="button-download-pdf"
            >
              <Download className="w-5 h-5" />
              Download Psychoanalysis (PDF)
            </a>
            <a
              href={txtUrl}
              download="basic-tenets-of-psychoanalysis.txt"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-md text-base font-medium border border-border hover:bg-secondary transition-colors"
              data-testid="button-download-txt"
            >
              <Download className="w-5 h-5" />
              Psychoanalysis (TXT)
            </a>
          </div>
        </section>

        <section className="max-w-5xl mx-auto px-6 pb-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {features.map((f) => (
              <div
                key={f.title}
                className="rounded-lg border border-border bg-card p-6 flex flex-col gap-3"
              >
                <div className="w-10 h-10 rounded-md bg-secondary flex items-center justify-center text-primary">
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="font-serif font-semibold text-lg">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-6 pb-24">
          <h2 className="text-center font-serif font-semibold text-xl mb-2">
            Topics Covered in This Course
          </h2>
          <p className="text-center text-sm text-muted-foreground mb-6">
             A complete 4–6 hour course across 30 topics — every lecture readable free online, or{" "}
            <a href={pdfUrl} download="basic-tenets-of-psychoanalysis.pdf" className="underline hover:text-foreground" data-testid="link-download-pdf">
              download the course as a PDF
            </a>{" "}
             (the complete curriculum plus scenario-based analysis guidance).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {topics.map((t) => (
              <div
                key={t.title}
                className="rounded-lg border border-border bg-card p-5"
              >
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
                  {t.session}
                </div>
                <div className="font-medium">{t.title}</div>
              </div>
            ))}
          </div>
        </section>
        </div>
      </main>

      <footer className="border-t border-border px-6 py-6 text-center text-sm text-muted-foreground">
        Basic Tenets of Psychoanalysis
      </footer>
    </div>
  );
}
