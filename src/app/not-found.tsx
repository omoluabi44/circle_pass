import Link from "next/link";

export const metadata = {
  title: "Page not found",
  description: "The CirclePass page you are looking for does not exist.",
};

export default function NotFound() {
  return (
    <main className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center bg-background">
      <p className="text-primary font-bold tracking-widest uppercase text-sm mb-3">404</p>
      <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground mb-3">
        This page doesn&apos;t exist
      </h1>
      <p className="text-muted-foreground max-w-md mb-8">
        The link may be broken or the page may have moved. Let&apos;s get you back to the experience.
      </p>
      <div className="flex flex-col sm:flex-row gap-3">
        <Link
          href="/events"
          className="px-6 py-3 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors"
        >
          Explore Events
        </Link>
        <Link
          href="/"
          className="px-6 py-3 rounded-xl border border-border bg-background text-foreground font-bold hover:bg-secondary transition-colors"
        >
          Go Home
        </Link>
      </div>
    </main>
  );
}
