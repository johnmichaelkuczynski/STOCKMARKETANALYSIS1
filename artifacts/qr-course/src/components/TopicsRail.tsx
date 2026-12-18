import { Download } from "lucide-react";

export const COURSE_TOPIC_TITLES = [
  "Option pricing and the Greeks",
  "Implied vs. realized volatility",
];
export function useCourseTopicTitles() { return COURSE_TOPIC_TITLES; }
export const pdfUrl = `${import.meta.env.BASE_URL}api/course/download-pdf`;
export const txtUrl = `${import.meta.env.BASE_URL}api/course/download-txt`;

/**
 * Small, unobtrusive vertical list of every topic covered in the course,
 * meant to sit at the top-left of the Landing page and Dashboard.
 * No unit/week meta-markers — just the plain topic titles.
 */
export default function TopicsRail() {
  const titles = useCourseTopicTitles();
  if (titles.length === 0) return null;

  return (
    <aside
      className="w-56 shrink-0 rounded-lg border border-border bg-card p-4"
      data-testid="topics-rail"
    >
      <h2 className="font-serif font-bold text-base mb-0.5">
        Topics Covered in This Course
      </h2>
      <p className="text-[11px] text-muted-foreground mb-3">
        {titles.length} topics
      </p>
      <ul className="space-y-2.5">
        {titles.map((t) => (
          <li
            key={t}
            className="text-sm font-medium leading-snug text-foreground"
            data-testid={`topics-rail-item`}
          >
            {t}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col gap-1.5">
        <a
          href={pdfUrl}
          download="stock-market-analysis-1.pdf"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          data-testid="rail-download-pdf"
        >
          <Download className="w-3.5 h-3.5" />
          Download Course Reader (PDF)
        </a>
        <a
          href={txtUrl}
          download="stock-market-analysis-1.txt"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-border hover:bg-secondary transition-colors"
          data-testid="rail-download-txt"
        >
          <Download className="w-3.5 h-3.5" />
          Download Course Reader (TXT)
        </a>
        <p className="text-[10px] text-muted-foreground leading-snug mt-0.5">
          Both sessions, two reasoning primers, and sample homework and exam questions.
        </p>
      </div>
    </aside>
  );
}
