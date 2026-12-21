import { course, coursePath } from "@/lib/course";
import { useAuth, useClerk } from "@clerk/react";
import { Link } from "wouter";
import { Loader2, LogIn, LogOut } from "lucide-react";

const basePath = coursePath(course.id);

export function AuthButton({ className }: { className?: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();

  if (!isLoaded) {
    return (
      <button
        disabled
        className={`inline-flex items-center justify-center gap-2 opacity-70 ${className}`}
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="sr-only">Loading account</span>
      </button>
    );
  }

  if (isSignedIn) {
    return (
      <button
        onClick={() => signOut({ redirectUrl: basePath || "/" })}
        className={`inline-flex items-center justify-center gap-2 ${className}`}
        data-testid="button-logout"
      >
        <LogOut className="h-4 w-4" />
        <span>Log out</span>
      </button>
    );
  }

  return (
    <Link href="/sign-in">
      <button
        className={`inline-flex items-center justify-center gap-2 ${className}`}
        data-testid="button-login"
      >
        <LogIn className="h-4 w-4" />
        <span>Log in</span>
      </button>
    </Link>
  );
}