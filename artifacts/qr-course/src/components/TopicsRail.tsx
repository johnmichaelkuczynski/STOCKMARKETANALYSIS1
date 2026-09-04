import { Download } from "lucide-react";

export const COURSE_TOPIC_TITLES = [
  "The unconscious: most of the mind is hidden from the mind",
  "Psychic determinism: nothing mental is accidental",
  "Repression: the mind actively keeps knowledge from itself",
  "Drives: wish, want, and the engine of mental life",
  "The pleasure principle and the reality principle",
  "Id, ego, superego: the structural model",
  "Conscious, preconscious, unconscious: the topographic model",
  "Infantile sexuality and the stages of development",
  "The Oedipus complex and the formation of conscience",
  "Fixation and regression",
  "Defense mechanisms: denial, projection, reaction formation, sublimation, rationalization",
  "Symptom formation: the symptom as compromise",
  "Dreams as wish fulfillment: manifest content and latent content",
  "Dream work: condensation, displacement, symbolization, secondary revision",
  "Parapraxes: slips, errors, and forgetting as evidence",
  "Free association and the fundamental rule",
  "Transference: the past replayed on the analyst",
  "Countertransference",
  "Resistance and working through",
  "Interpretation and insight as the mechanism of cure",
  "Anxiety: signal anxiety and its sources",
  "Narcissism and object relations",
  "Mourning, melancholia, and identification",
  "Ambivalence and the conflict of opposed wishes",
  "The death drive and repetition compulsion",
  "Civilization and the cost of instinctual renunciation",
  "The unconscious in everyday life: jokes, art, and religion",
  "Post-Freudian revisions: Jung, Adler, Klein, Lacan",
  "The scientific status of psychoanalysis: evidence, testability, critique",
  "Psychoanalysis and the modern mind sciences",
];

export function useCourseTopicTitles(): string[] {
  return COURSE_TOPIC_TITLES;
}

const courseText = [
  "BASIC TENETS OF PSYCHOANALYSIS",
  "A formal, rigorous course",
  "",
  "Course method",
  "Each topic is studied through conceptual distinctions, clinical or everyday scenarios, competing interpretations, and reasoned written analysis. Questions require explanation and evidence rather than one-word recall.",
  "",
  "CURRICULUM",
  ...COURSE_TOPIC_TITLES.flatMap((title, index) => [
    `${index + 1}. ${title}`,
    `   Case-analysis prompt: In a concrete situation involving ${title.toLowerCase()}, identify the relevant observations, compare at least two plausible psychoanalytic interpretations, and defend the stronger interpretation while acknowledging its limits.`,
    "",
  ]),
  "Assessment standard",
  "Strong answers define the operative concepts in context, connect claims to details of the scenario, consider alternatives, and state what further evidence could revise the conclusion.",
].join("\n");

function escapePdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/([\\()])/g, "\\$1");
}

function makePdfDataUrl(): string {
  const lines = [
    "Basic Tenets of Psychoanalysis",
    "Formal curriculum: 30 topics",
    "",
    ...COURSE_TOPIC_TITLES.map((title, index) => `${index + 1}. ${title}`),
    "",
    "Method: analyze scenarios, compare interpretations, and justify conclusions.",
  ];
  const pageLines = [lines.slice(0, 19), lines.slice(19)];
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>",
    "",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  [0, 1].forEach((pageIndex) => {
    const commands = pageLines[pageIndex]!
      .map((line, index) => `BT /F1 ${index === 0 ? 16 : 11} Tf 54 ${738 - index * 36} Td (${escapePdfText(line)}) Tj ET`)
      .join("\n");
    objects[pageIndex === 0 ? 3 : 5] = `<< /Length ${commands.length} >>\nstream\n${commands}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return `data:application/pdf;charset=utf-8,${encodeURIComponent(pdf)}`;
}

export const pdfUrl = makePdfDataUrl();
export const txtUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(courseText)}`;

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
          download="basic-tenets-of-psychoanalysis.pdf"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          data-testid="rail-download-pdf"
        >
          <Download className="w-3.5 h-3.5" />
          Download Psychoanalysis (PDF)
        </a>
        <a
          href={txtUrl}
          download="basic-tenets-of-psychoanalysis.txt"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-border hover:bg-secondary transition-colors"
          data-testid="rail-download-txt"
        >
          <Download className="w-3.5 h-3.5" />
          Download Psychoanalysis (TXT)
        </a>
        <p className="text-[10px] text-muted-foreground leading-snug mt-0.5">
          The 30-topic curriculum plus scenario-based analysis guidance.
        </p>
      </div>
    </aside>
  );
}
