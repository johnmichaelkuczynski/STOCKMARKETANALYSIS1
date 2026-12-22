import { courseApi } from "@/lib/course";
import {
  downloadCertificate,
  getGetMyCertificateQueryKey,
  useGetGradebook,
  useGetMyCertificate,
} from "@workspace/api-client-react";
import { Layout } from "@/components/layout/Layout";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Award, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";

const PHASE_SHORT: Record<string, string> = {
  before: "Before the course",
  third: "After session one",
  twothirds: "After session two",
  after: "After the course",
};

const INSTRUMENT_SHORT: Record<string, string> = {
  subject: "Integration Cases",
  general: "General Reasoning",
};

function statusPill(status: string) {
  const passed = status === "passed" || status === "submitted";
  const cls = passed
    ? "bg-chart-2/15 text-chart-2"
    : status === "in_progress"
    ? "bg-chart-4/20 text-chart-4"
    : "bg-secondary text-secondary-foreground";
  const label = passed ? (status === "passed" ? "completed" : "submitted") : status.replace("_", " ");
  return <span className={`text-xs px-2 py-0.5 rounded-full ${cls}`}>{label}</span>;
}

export default function Grades() {
  const { data: gb, isLoading } = useGetGradebook();
  const {
    refetch,
    data: certificateStatus,
    isLoading: certificateLoading,
    isError: certificateError,
  } = useGetMyCertificate({
    query: {
      queryKey: getGetMyCertificateQueryKey(),
      enabled: Boolean(gb),
    },
  });
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  async function handleDownload(serial: string) {
    setDownloading(true);
    setDownloadError(null);
    try {
      const blob = await downloadCertificate(serial);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `ZHI-${serial}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setDownloadError("The certificate PDF could not be downloaded. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Layout>
      <div className="p-8 max-w-4xl mx-auto w-full flex flex-col gap-8">
        <div>
          <h1 className="text-3xl font-serif font-bold text-primary mb-2">Grades</h1>
          <p className="text-muted-foreground">
            Your course grade is 100% coursework. Diagnostic checks are ungraded
            practice and never affect your grade.
          </p>
        </div>

        {isLoading || !gb ? (
          <div className="flex flex-col gap-6">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <>
            <Card>
              <CardContent className="flex items-center justify-between p-6">
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">
                    Overall grade
                  </div>
                  <div className="text-4xl font-serif font-bold text-primary">
                    {gb.overallPercent}%
                  </div>
                </div>
                <div className="text-6xl font-serif font-bold text-primary/80">
                  {gb.letterGrade}
                </div>
              </CardContent>
            </Card>

            <Card className={gb.overallPercent >= 70 ? "border-primary/30" : ""}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Award className="h-5 w-5 text-primary" />
                  ZHI Systems Certificate of Completion
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {certificateLoading ? (
                  <Skeleton className="h-16 w-full" />
                ) : certificateError ? (
                  <p role="alert" className="text-sm text-destructive">
                    Your certificate status could not be loaded. Please refresh this page.
                  </p>
                ) : certificateStatus?.certificate ? (
                  <>
                    <p className="text-sm">
                      Issued to <strong>{certificateStatus.certificate.learnerName}</strong>{" "}
                      for completing <strong>{certificateStatus.certificate.courseName}</strong>.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Serial number: {certificateStatus.certificate.serial}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => void handleDownload(certificateStatus.certificate!.serial)}
                        disabled={downloading}
                      >
                        <Download className="h-4 w-4 mr-2" />
                        {downloading ? "Preparing PDF…" : "Download certificate"}
                      </Button>
                      <Link href={`/certificate/${certificateStatus.certificate.serial}`}>
                        <Button variant="outline">Verify certificate</Button>
                      </Link>
                    </div>
                    {downloadError && (
                      <p role="alert" className="text-sm text-destructive">
                        {downloadError}
                      </p>
                    )}
                  </>
                ) : certificateStatus?.eligible ? (
                  <form className="flex flex-col gap-3" onSubmit={async (event) => {
                    event.preventDefault();
                    const name = new FormData(event.currentTarget).get("name");
                    setDownloading(true);
                    setDownloadError(null);
                    try {
                      const result = await fetch(`${courseApi}/certificates/mine`, {
                        method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name }),
                      });
                      if (!result.ok || !(await refetch()).data?.certificate) throw new Error();
                    } catch {
                      setDownloadError("Could not issue your certificate. Check the name and try again.");
                    } finally {
                      setDownloading(false);
                    }
                  }}>
                    <label>Name on certificate
                      <input className="block border rounded p-2 w-full" name="name" required maxLength={100} />
                    </label>
                    <Button disabled={downloading}>Issue certificate</Button>
                    {downloadError && <p role="alert">{downloadError}</p>}
                  </form>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Complete all {certificateStatus?.totalAssignments ?? gb.coursework.length}{" "}
                    coursework assignments and earn an overall grade of at least 70%.
                    Current completion: {certificateStatus?.completedAssignments ?? 0} of{" "}
                    {certificateStatus?.totalAssignments ?? gb.coursework.length}; current
                    grade: {certificateStatus?.gradePercent ?? gb.overallPercent}%.
                  </p>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {gb.components.map((c) => (
                <Card key={c.key}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                      {c.label} · {c.weightPercent}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-serif font-bold mb-1">
                      {c.earnedPercent} / {c.weightPercent}
                    </div>
                    <p className="text-sm text-muted-foreground">{c.detail}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex flex-col gap-4">
              <h2 className="text-xl font-serif font-semibold border-b pb-2">Coursework</h2>
              <div className="flex flex-col divide-y border rounded-md">
                {gb.coursework.map((a) => (
                  <Link key={a.id} href={`/assignments/${a.id}`}>
                    <div className="p-4 flex items-center justify-between hover:bg-secondary/50 cursor-pointer">
                      <div className="flex flex-col">
                        <span className="font-medium">{a.title}</span>
                        <span className="text-xs uppercase tracking-wider text-muted-foreground">
                          {a.kind} · Day {a.weekNumber}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {a.bestScore !== null && a.bestScore !== undefined && (
                          <span className="font-semibold">{Math.round(a.bestScore)}%</span>
                        )}
                        {statusPill(a.status)}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <h2 className="text-xl font-serif font-semibold border-b pb-2">
                Diagnostic Checks{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (ungraded practice)
                </span>
              </h2>
              <div className="flex flex-col divide-y border rounded-md">
                {gb.reasoning.map((r) => (
                  <Link key={r.id} href="/reasoning">
                    <div className="p-4 flex items-center justify-between hover:bg-secondary/50 cursor-pointer">
                      <div className="flex flex-col">
                        <span className="font-medium">{r.title}</span>
                        <span className="text-xs uppercase tracking-wider text-muted-foreground">
                          {INSTRUMENT_SHORT[r.instrument] ?? r.instrument} ·{" "}
                          {PHASE_SHORT[r.phase] ?? r.phase}
                        </span>
                      </div>
                      {statusPill(r.status)}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
