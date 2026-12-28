"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "./ui/Toast";
import { ImageStoreProvider } from "@/hooks/useImageStore";

/** Client-side state lives here so uploaded images survive page navigation (they are never persisted). */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ImageStoreProvider>{children}</ImageStoreProvider>
    </ToastProvider>
  );
}
