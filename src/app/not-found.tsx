import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <p className="font-mono text-[13px] text-subtle">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 text-muted">The page you’re looking for doesn’t exist.</p>
      <Link href="/" className="mt-6 inline-flex rounded-xl bg-accent px-4 py-2 text-[14px] font-medium text-accent-fg">
        Go to AI Data Cleaner
      </Link>
    </div>
  );
}
