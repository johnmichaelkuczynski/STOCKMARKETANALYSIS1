import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

interface MarkdownRendererProps {
  content: string;
  inverted?: boolean;
}

function normalize(src: string): string {
  let s = src.replace(/\r\n/g, "\n");

  // Currency amounts such as "$1,500" are prose, not opening LaTeX delimiters.
  // Without escaping them, remark-math consumes everything up to the next dollar
  // amount as one formula, collapsing spaces and exposing Markdown asterisks.
  s = s.replace(
    /(^|[^\\$])\$(?=\d[\d,]*(?:\.\d{2})?(?:\s|[A-Za-z]))/g,
    "$1\\$",
  );

  // Accept the unambiguous LaTeX delimiters models commonly produce.
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => {
    const collapsed = inner.replace(/\s+/g, " ").trim();
    return `\n\n$$\n${collapsed}\n$$\n\n`;
  });
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => {
    return `\n\n$$\n${inner.replace(/\s+/g, " ").trim()}\n$$\n\n`;
  });

  s = s.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner: string) => {
    const collapsed = inner.replace(/\s+/g, " ").trim();
    return `\n\n$$\n${collapsed}\n$$\n\n`;
  });

  s = s.replace(/\n{3,}/g, "\n\n");
  return s;
}

export function MarkdownRenderer({ content, inverted = false }: MarkdownRendererProps) {
  const normalized = normalize(content ?? "");
  const base =
    "prose max-w-none prose-headings:font-serif prose-p:leading-relaxed prose-a:text-primary prose-pre:bg-slate-50 prose-code:before:content-none prose-code:after:content-none";
  const theme = inverted
    ? "prose-invert text-inherit prose-headings:text-inherit prose-strong:text-inherit prose-code:text-inherit prose-a:text-inherit"
    : "prose-slate dark:prose-invert";
  return (
    <div className={`${base} ${theme}`}>
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          [remarkMath, { singleDollarTextMath: false }],
        ]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false, output: "html" }]]}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
