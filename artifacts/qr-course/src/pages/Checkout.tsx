import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useCreateCheckout, useEntitlement, useCreatePortal } from "@/hooks/use-payment";
import { useAuth } from "@clerk/react";
import { AlertCircle, Sparkles, Loader2 } from "lucide-react";

export default function Checkout() {
  const { isSignedIn, isLoaded } = useAuth();
  const [, setLocation] = useLocation();
  const checkout = useCreateCheckout();
  const portal = useCreatePortal();
  const entitlement = useEntitlement();
  const startedRef = useRef(false);
  const timeoutRef = useRef<number | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn) {
      setLocation("/sign-in");
      return;
    }

    if (entitlement.isLoading || entitlement.isFetching) return;
    if (startedRef.current) return;
    startedRef.current = true;
    timeoutRef.current = window.setTimeout(() => {
      setCheckoutError(
        "Secure checkout took too long to respond. Please try again.",
      );
    }, 15_000);

    if (entitlement.data?.hasAccess) {
      portal.mutate(undefined, {
        onSuccess: (data: any) => {
          if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
          if (data.url) {
            window.location.href = data.url;
          } else {
            setCheckoutError("Your billing page could not be opened. Please try again.");
          }
        },
        onError: () => {
          if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
          setCheckoutError("Your billing page could not be opened. Please try again.");
        }
      });
      return;
    }

    if (!checkout.isPending) {
      checkout.mutate(undefined, {
        onSuccess: (data) => {
          if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
          if (data.url) {
            window.location.assign(data.url);
          } else {
            setCheckoutError("Secure checkout could not be opened. Please try again.");
          }
        },
        onError: () => {
          if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
          setCheckoutError("Secure checkout could not be opened. Please try again.");
        }
      });
    }
  }, [
    checkout,
    entitlement.data,
    entitlement.isFetching,
    entitlement.isLoading,
    isLoaded,
    isSignedIn,
    portal,
    setLocation,
  ]);

  if (checkoutError) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background px-4">
        <div className="flex flex-col items-center text-center max-w-sm">
          <AlertCircle className="h-10 w-10 text-destructive mb-4" />
          <h2 className="text-2xl font-serif font-semibold text-foreground mb-2">
            Checkout could not open
          </h2>
          <p className="text-muted-foreground mb-6">{checkoutError}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => setLocation("/dashboard")}
              className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-secondary"
            >
              Return to course
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background px-4">
      <div className="flex flex-col items-center text-center max-w-sm">
        <Sparkles className="h-10 w-10 text-primary mb-4 animate-pulse" />
        <h2 className="text-2xl font-serif font-semibold text-foreground mb-2">Preparing your workspace</h2>
        <p className="text-muted-foreground mb-6">
          Redirecting to secure checkout...
        </p>
        <Loader2 className="h-6 w-6 text-muted-foreground animate-spin" />
      </div>
    </div>
  );
}