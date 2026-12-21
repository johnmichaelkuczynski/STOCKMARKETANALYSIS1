import { course, coursePath } from "@/lib/course";
import { Link } from "wouter";
import { useAuth } from "@clerk/react";
import { useEntitlement } from "@/hooks/use-payment";
import { Loader2, CreditCard, UserCircle } from "lucide-react";

export function PaymentButton({ className }: { className?: string }) {
  const { isSignedIn, isLoaded } = useAuth();
  const { data, isLoading } = useEntitlement(Boolean(isLoaded && isSignedIn));

  if (!isLoaded || isLoading) {
    return (
      <button disabled className={`inline-flex items-center justify-center gap-2 opacity-70 ${className}`}>
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="sr-only">Loading</span>
      </button>
    );
  }

  if (isSignedIn && data?.hasAccess) {
    return (
      <Link href="/checkout">
        <button className={`inline-flex items-center justify-center gap-2 ${className}`}>
          <UserCircle className="h-4 w-4" />
          <span>Manage Subscription</span>
        </button>
      </Link>
    );
  }

  const basePath = coursePath(course.id);
  const destination = isSignedIn
    ? "/checkout"
    : `/sign-in?redirect_url=${encodeURIComponent(`${basePath}/checkout`)}`;

  return (
    <Link href={destination}>
      <button className={`inline-flex items-center justify-center gap-2 ${className}`} data-testid="button-purchase">
        <CreditCard className="h-4 w-4" />
        <span>Purchase Access</span>
      </button>
    </Link>
  );
}