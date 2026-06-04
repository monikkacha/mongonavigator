import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Compass,
  Heart,
  Sparkles,
  Box,
  Bug,
  GitPullRequest,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { APP_META } from '@/lib/appMeta';
import { useEasterEgg } from '@/stores/easterEgg';

// Lucide v1 dropped brand-logo icons. Inline the GitHub mark here so we
// don't need a separate package.
function Github({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

export function AboutPage() {
  useDocumentTitle('About');
  const navigate = useNavigate();
  const sightings = useEasterEgg((s) => s.namiSightings);
  const charts = useEasterEgg((s) => s.secretCharts);
  const hasDiscoveries = sightings > 0 || charts > 0;

  return (
    <div className="min-h-screen surface-sunken">
      <header className="surface sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-brand" />
            <h1 className="text-lg font-semibold tracking-tight">
              {APP_META.name} · about
            </h1>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-12 px-6 py-12">
        {/* 1. Hero */}
        <section className="flex flex-col items-center gap-3 text-center">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-brand/10 ring-1 ring-brand/30">
            <Compass className="h-9 w-9 text-brand" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {APP_META.name}
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {APP_META.tagline}
          </p>
        </section>

        {/* 2. What is MongoNavigator? */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Box className="h-4 w-4 text-brand" /> What is {APP_META.name}?
          </h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {APP_META.name} is a modern, web-based MongoDB exploration platform
            that makes day-to-day database work faster, clearer, and more
            visual. It focuses on the cases that other tools either skip or
            handle awkwardly.
          </p>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {[
              'Database & collection management',
              'Document explorer (cards + table)',
              'Query workbench with history',
              'Aggregation pipeline workspace',
              'Relationship visualization',
              'Investigation workflows',
              'Real-time change streams',
              'Developer-first ergonomics',
            ].map((item) => (
              <li
                key={item}
                className="flex items-center gap-2 rounded-md border bg-card px-3 py-2"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        {/* 3. Creator */}
        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="h-4 w-4 text-brand" /> Creator
          </h3>
          <div className="flex flex-col items-center gap-4 rounded-lg border bg-card p-6 text-center sm:flex-row sm:text-left">
            {/* Avatar — initials in a brand-ringed circle. Swap for an
                <img src={...} /> if you have a real avatar to drop in. */}
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand/10 text-lg font-semibold text-brand ring-2 ring-brand/30">
              MK
            </div>
            <div className="flex-1 space-y-1">
              <p className="text-base font-medium">{APP_META.creator.name}</p>
              <p className="text-sm text-muted-foreground">
                @{APP_META.creator.handle}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <Button asChild variant="outline" size="sm">
                  <a
                    href={APP_META.creator.github}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Github className="h-3.5 w-3.5" /> GitHub profile
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Community & Contributions */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Heart className="h-4 w-4 text-brand" /> Community & contributions
          </h3>
          <div className="rounded-lg border bg-card p-4 text-sm leading-relaxed">
            <p>
              {APP_META.name} welcomes bug reports, feature suggestions,
              pull requests, and community feedback.
            </p>
            <p className="mt-3 text-muted-foreground">
              If {APP_META.name} helps you, consider starring the repository,
              reporting issues, or contributing improvements. Community
              feedback is what makes the project better.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a
                  href={APP_META.repository}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Github className="h-3.5 w-3.5" /> Repository
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a
                  href={`${APP_META.repository}/issues`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Bug className="h-3.5 w-3.5" /> Report a bug
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a
                  href={`${APP_META.repository}/pulls`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <GitPullRequest className="h-3.5 w-3.5" /> Pull requests
                </a>
              </Button>
            </div>
          </div>
        </section>

        {hasDiscoveries && (
          <section className="space-y-3">
            <h3 className="text-base font-semibold">Navigator log</h3>
            <div className="overflow-hidden rounded-lg border border-amber-500/40 bg-amber-500/5 dark:border-amber-400/30 dark:bg-amber-500/10">
              <dl className="divide-y divide-amber-500/20 text-sm">
                {sightings > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <dt className="text-amber-800 dark:text-amber-300">
                      Nami sightings
                    </dt>
                    <dd className="font-mono text-amber-900 dark:text-amber-200">
                      {sightings}
                    </dd>
                  </div>
                )}
                {charts > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <dt className="text-amber-800 dark:text-amber-300">
                      Secret charts found
                    </dt>
                    <dd className="font-mono text-amber-900 dark:text-amber-200">
                      {charts}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </section>
        )}

        {/* 7. Version */}
        <section className="space-y-3">
          <h3 className="text-base font-semibold">Version</h3>
          <div className="overflow-hidden rounded-lg border bg-card">
            <dl className="divide-y text-sm">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted-foreground">Version</dt>
                <dd className="font-mono">{APP_META.version}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted-foreground">Frontend</dt>
                <dd className="font-mono">{APP_META.frontendVersion}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted-foreground">Backend</dt>
                <dd className="font-mono">{APP_META.backendVersion}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted-foreground">Source</dt>
                <dd>
                  <a
                    href={APP_META.repository}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand hover:underline"
                  >
                    Open on GitHub
                  </a>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <footer className="border-t pt-6 text-center text-xs text-muted-foreground">
          <p>
            Built with care by{' '}
            <a
              href={APP_META.creator.github}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand hover:underline"
            >
              {APP_META.creator.handle}
            </a>
            {' · '}
            <Link to="/help" className="hover:text-foreground">
              Help
            </Link>
            {' · '}
            <Link to="/" className="hover:text-foreground">
              Home
            </Link>
          </p>
        </footer>
      </main>
    </div>
  );
}
