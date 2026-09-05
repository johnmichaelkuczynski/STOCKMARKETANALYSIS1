import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@clerk/react";

export function LoginGate() {
  const [open, setOpen] = useState(false);
  const { isSignedIn, isLoaded } = useAuth();

  useEffect(() => {
    const handler = () => {
      if (isLoaded && !isSignedIn) {
        setOpen(true);
      }
    };
    window.addEventListener("bam:login-required", handler);
    return () => window.removeEventListener("bam:login-required", handler);
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    if (isSignedIn) setOpen(false);
  }, [isSignedIn]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border border-border shadow-lg rounded-xl max-w-md w-full p-6 text-center flex flex-col gap-4">
        <h2 className="text-xl font-serif font-bold">Sign In Required</h2>
        <p className="text-muted-foreground">
          You need to be signed in to perform this action.
        </p>
        <Link
          href={`/sign-in?redirect_url=${encodeURIComponent(
            `${window.location.pathname}${window.location.search}`,
          )}`}
        >
          <button className="w-full inline-flex items-center justify-center px-4 py-2 bg-primary text-primary-foreground font-medium rounded-md hover:bg-primary/90 transition-colors">
            Sign In
          </button>
        </Link>
      </div>
    </div>
  );
}

export function PaymentGate() {
  const [open, setOpen] = useState(false);
  const [, setLocation] = useLocation();

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener("bam:payment-required", handler);
    return () => window.removeEventListener("bam:payment-required", handler);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border border-border shadow-lg rounded-xl max-w-md w-full p-6 text-center flex flex-col gap-4">
        <h2 className="text-xl font-serif font-bold">Purchase Required</h2>
        <p className="text-muted-foreground">
          You need to purchase access to continue using this feature.
        </p>
        <button
          onClick={() => {
            setOpen(false);
            setLocation("/checkout");
          }}
          className="w-full inline-flex items-center justify-center px-4 py-2 bg-primary text-primary-foreground font-medium rounded-md hover:bg-primary/90 transition-colors"
        >
          Purchase Access
        </button>
      </div>
    </div>
  );
}
