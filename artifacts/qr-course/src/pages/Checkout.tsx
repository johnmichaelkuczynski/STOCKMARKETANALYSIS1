import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useCreateCheckout, useEntitlement, useCreatePortal } from "@/hooks/use-payment";
import { useAuth } from "@clerk/react";
import { Sparkles, Loader2 } from "lucide-react";

export default function Checkout() {
  const { isSignedIn, isLoaded } = useAuth();
  const [, setLocation] = useLocation();
  const checkout = useCreateCheckout();
  const portal = useCreatePortal();
  const entitlement = useEntitlement();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn) {
      setLocation("/sign-in");
      return;
    }

    if (entitlement.isLoading || entitlement.isFetching) return;
    if (startedRef.current) return;
    startedRef.current = true;

    if (entitlement.data?.hasAccess) {
      portal.mutate(undefined, {
        onSuccess: (data: any) => {
          if (data.url) window.location.href = data.url;
        },
        onError: () => {
          setLocation("/dashboard");
        }
      });
      return;
    }

    if (!checkout.isPending) {
      checkout.mutate(undefined, {
        onSuccess: (data) => {
          if (data.url) {
            window.location.assign(data.url);
          }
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