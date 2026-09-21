import React from "react";
import { useParams, Link } from "wouter";
import {
  getVerifyCertificateQueryKey,
  useVerifyCertificate,
} from "@workspace/api-client-react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function CertificateVerification() {
  const { serial = "" } = useParams<{ serial: string }>();
  const normalizedSerial = decodeURIComponent(serial).toUpperCase();
  const { data: certificate, isLoading, isError } = useVerifyCertificate(normalizedSerial, {
    query: {
      queryKey: getVerifyCertificateQueryKey(normalizedSerial),
      retry: false,
    },
  });

  return (
    <main className="min-h-screen bg-secondary/30 px-4 py-12">
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardContent className="p-8 sm:p-12 text-center flex flex-col items-center gap-5">
            <img
              src={`${basePath}/zhi-logo.png`}
              alt="ZHI Systems logo"
              className="h-16 w-16 rounded-lg"
            />
            <div>
              <p className="text-sm font-semibold tracking-[0.2em] text-muted-foreground">
                ZHI SYSTEMS
              </p>
              <h1 className="mt-2 text-3xl font-serif font-bold">
                Certificate Verification
              </h1>
            </div>

            {isLoading ? (
              <div className="w-full space-y-3">
                <Skeleton className="h-8 w-2/3 mx-auto" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : isError || !certificate ? (
              <div role="alert" className="flex flex-col items-center gap-3">
                <XCircle className="h-12 w-12 text-destructive" />
                <h2 className="text-xl font-semibold">Certificate not found</h2>
                <p className="text-muted-foreground">
                  No ZHI Systems certificate matches serial number {normalizedSerial}.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <CheckCircle2 className="h-12 w-12 text-emerald-600" />
                <h2 className="text-xl font-semibold text-emerald-700">
                  Verified certificate
                </h2>
                <p>
                  <strong>{certificate.learnerName}</strong> completed{" "}
                  <strong>{certificate.courseName}</strong> with a final grade of{" "}
                  <strong>{certificate.gradePercent}%</strong>.
                </p>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left w-full rounded-lg border p-4">
                  <div>
                    <dt className="text-xs uppercase text-muted-foreground">Serial number</dt>
                    <dd className="font-mono text-sm">{certificate.serial}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase text-muted-foreground">Issued</dt>
                    <dd>{new Date(certificate.issuedAt).toLocaleDateString()}</dd>
                  </div>
                </dl>
              </div>
            )}

            <Link href="/">
              <Button variant="outline">Return to course</Button>
            </Link>
            <a className="text-sm text-primary hover:underline" href="mailto:contact@zhisystems.ai">
              Contact ZHI Systems
            </a>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}