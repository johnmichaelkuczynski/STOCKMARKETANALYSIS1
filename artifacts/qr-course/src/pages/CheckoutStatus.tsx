import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useEntitlement } from "@/hooks/use-payment";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";

export function CheckoutSuccess() {
  const { data, refetch } = useEntitlement();
  const [reconciled, setReconciled] = useState(false);

  useEffect(() => {
    const sessionId = new URLSearchParams(window.location.search).get("session_id");
    const suffix = sessionId
      ? `?session_id=${encodeURIComponent(sessionId)}`
      : "";
    fetch(`/api/billing/reconcile${suffix}`, {
      method: "POST",
      credentials: "include",
    }).finally(() => {
        setReconciled(true);
        refetch();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!reconciled) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 text-primary animate-spin mb-4" />
        <p className="text-muted-foreground">Verifying access...</p>
      </div>
    );
  }

  if (data?.hasAccess) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-16 h-16 bg-green-50 text-green-600 rounded-full flex items-center justify-center mb-6 ring-8 ring-green-50/50">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-serif font-bold mb-2">Purchase Successful</h1>
        <p className="text-muted-foreground mb-8 max-w-md mx-auto">
          Your account is now fully unlocked. You have unlimited access to the course and grader lab.
        </p>
        <Link href="/dashboard">
          <button className="px-6 py-2.5 bg-primary text-primary-foreground font-medium rounded-md hover:bg-primary/90 transition-colors shadow-sm">
            Enter Course
          </button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background p-4 text-center">
      <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center mb-6">
        <XCircle className="w-8 h-8" />
      </div>
      <h1 className="text-2xl font-serif font-bold mb-2">Verification Pending</h1>
      <p className="text-muted-foreground mb-8 max-w-md mx-auto">
        Your payment is being processed. It may take a moment to reflect on your account.
      </p>
      <button 
        onClick={() => refetch()}
        className="px-6 py-2 border border-border font-medium rounded-md hover:bg-secondary transition-colors"
      >
        Check Again
      </button>
    </div>
  );
}

export function CheckoutCancel() {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background p-4 text-center">
      <div className="w-16 h-16 bg-muted text-muted-foreground rounded-full flex items-center justify-center mb-6">
        <XCircle className="w-8 h-8" />
      </div>
      <h1 className="text-2xl font-serif font-bold mb-2">Checkout Cancelled</h1>
      <p className="text-muted-foreground mb-8 max-w-md mx-auto">
        Your purchase was not completed. You have not been charged and can return to your free preview.
      </p>
      <Link href="/">
        <button className="px-6 py-2.5 bg-primary text-primary-foreground font-medium rounded-md hover:bg-primary/90 transition-colors shadow-sm">
          Return Home
        </button>
      </Link>
    </div>
  );
}