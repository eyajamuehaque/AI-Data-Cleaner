"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center" role="alert">
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 text-muted">Your images were never uploaded. Try again, or reload the page.</p>
      <button type="button" onClick={reset} className="mt-6 inline-flex rounded-xl bg-accent px-4 py-2 text-[14px] font-medium text-accent-fg">
        Try again
      </button>
    </div>
  );
}
