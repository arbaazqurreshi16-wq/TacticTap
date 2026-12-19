import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-5xl font-black text-accent">404</p>
      <p className="mt-2 text-lg font-bold">This square is empty</p>
      <p className="mt-1 text-sm text-muted">The page you tried to open doesn&apos;t exist.</p>
      <Link href="/" className="tt-btn-primary mt-6">
        Back to the hub
      </Link>
    </div>
  );
}
