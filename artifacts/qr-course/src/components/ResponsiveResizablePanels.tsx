import { useEffect, useState, type ReactNode } from "react";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { cn } from "@/lib/utils";

type ResponsiveResizablePanelsProps = {
  left: ReactNode;
  right: ReactNode;
  storageKey: string;
  defaultLeftSize?: number;
  className?: string;
};

export function ResponsiveResizablePanels({
  left,
  right,
  storageKey,
  defaultLeftSize = 55,
  className,
}: ResponsiveResizablePanelsProps) {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === "undefined"
      ? false
      : window.matchMedia("(min-width: 1024px)").matches,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const updateLayout = () => setIsDesktop(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener("change", updateLayout);
    return () => mediaQuery.removeEventListener("change", updateLayout);
  }, []);

  if (!isDesktop) {
    return (
      <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
        {left}
        {right}
      </div>
    );
  }

  return (
    <ResizablePanelGroup
      direction="horizontal"
      autoSaveId={`course-workspace-${storageKey}`}
      className={cn("min-h-0 flex-1", className)}
    >
      <ResizablePanel
        defaultSize={defaultLeftSize}
        minSize={25}
        maxSize={75}
        className="min-w-0"
      >
        {left}
      </ResizablePanel>
      <ResizableHandle
        withHandle
        aria-label="Resize the main content and tutor panels"
        title="Drag to resize the panels"
        className="w-2 bg-border/70 transition-colors hover:bg-primary/25 focus-visible:bg-primary/25"
      />
      <ResizablePanel minSize={25} className="min-w-0">
        {right}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}