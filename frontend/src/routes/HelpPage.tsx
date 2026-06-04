import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Clock, Code2, Keyboard, Compass, Sparkles, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

// In-app docs page. Lives at `/help` and is linked from places where users
// hit a feature whose mechanics aren't obvious (currently the data
// generator's token syntax and the query Favorites system).
export function HelpPage() {
  useDocumentTitle('Help');
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background">
      <header className="surface sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-brand" />
            <h1 className="text-lg font-semibold tracking-tight">MongoNavigator · help</h1>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10">
        <p className="mb-8 text-sm text-muted-foreground">
          Quick reference for the bits of the explorer whose behavior isn't fully
          self-explanatory. Use the in-app links — each surface that needs more
          context links straight to the section below.
        </p>

        <nav className="mb-10 flex flex-wrap gap-2">
          <a
            href="#generator"
            className="inline-flex items-center gap-1.5 rounded border bg-card px-3 py-1.5 text-xs hover:bg-accent"
          >
            <Sparkles className="h-3 w-3 text-brand" /> Data generator
          </a>
          <a
            href="#favorites"
            className="inline-flex items-center gap-1.5 rounded border bg-card px-3 py-1.5 text-xs hover:bg-accent"
          >
            <Star className="h-3 w-3 text-brand" /> Query favorites
          </a>
          <a
            href="#hotkeys"
            className="inline-flex items-center gap-1.5 rounded border bg-card px-3 py-1.5 text-xs hover:bg-accent"
          >
            <Keyboard className="h-3 w-3 text-brand" /> Keyboard shortcuts
          </a>
        </nav>

        <Section id="generator" icon={<Sparkles className="h-4 w-4" />} title="Data generator">
          <p>
            The <strong>Generate</strong> button on any collection opens a dialog where
            you can mint fake documents. The template you write is a JSON object;
            anywhere a value reads as a <code>{'{{token}}'}</code> placeholder, the
            backend resolves it against{' '}
            <a
              href="https://fakerjs.dev/api/"
              target="_blank"
              rel="noreferrer"
              className="text-brand hover:underline"
            >
              faker.js
            </a>{' '}
            and calls that method.
          </p>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Two call forms
          </h3>
          <ul className="list-disc pl-5">
            <li>
              <strong>Bare token</strong> — no args:{' '}
              <Code>{'{{person.fullName}}'}</Code> → calls{' '}
              <Code>faker.person.fullName()</Code>.
            </li>
            <li>
              <strong>Named options</strong> — every arg is <Code>key=value</Code>,
              becomes a single options object:{' '}
              <Code>{'{{number.int:min=1,max=100}}'}</Code> →{' '}
              <Code>{'faker.number.int({ min: 1, max: 100 })'}</Code>.
            </li>
          </ul>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Useful tokens
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <Code block>{'{{person.fullName}}'}</Code>
            <Code block>{'{{internet.email}}'}</Code>
            <Code block>{'{{internet.username}}'}</Code>
            <Code block>{'{{phone.number}}'}</Code>
            <Code block>{'{{lorem.sentence}}'}</Code>
            <Code block>{'{{number.int:min=0,max=999}}'}</Code>
            <Code block>{'{{commerce.price:min=5,max=500}}'}</Code>
            <Code block>{'{{date.past:years=2}}'}</Code>
            <Code block>{'{{date.recent:days=30}}'}</Code>
            <Code block>{'{{location.city}}'}</Code>
            <Code block>{'{{datatype.boolean}}'}</Code>
            <Code block>{'{{string.uuid}}'}</Code>
          </div>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Worked example
          </h3>
          <Code block>{`{
  "name":    "{{person.fullName}}",
  "email":   "{{internet.email}}",
  "age":     "{{number.int:min=18,max=80}}",
  "createdAt": "{{date.past:years=1}}",
  "active":  "{{datatype.boolean}}"
}`}</Code>
          <p>
            Hit <strong>Preview</strong> to see five generated documents without
            inserting. <strong>Insert N</strong> commits the full batch. The server
            caps any single call at 5,000 documents.
          </p>

          <Callout>
            Templates only run on connections that aren't read-only — the dialog
            won't open if the connection has read-only mode toggled on.
          </Callout>
        </Section>

        <Section id="favorites" icon={<Star className="h-4 w-4" />} title="Query favorites">
          <p>
            Each collection has its own query history. While you're typing a filter
            in the query bar:
          </p>
          <ul className="list-disc pl-5">
            <li>
              <strong>Star icon (<Star className="inline h-3 w-3" />)</strong> — toggles
              the current filter as a favorite for this collection. It's persisted
              to localStorage so it survives reload.
            </li>
            <li>
              <strong>Clock icon (<Clock className="inline h-3 w-3" />)</strong> —
              opens the History menu. Favorites sit at the top of the menu, recent
              applied filters under <Code>Recent</Code> below.
            </li>
            <li>
              Selecting a favorite from the menu loads it back into the editor; you
              still need to hit <strong>Apply</strong> (or Cmd/Ctrl + Enter) to run
              it.
            </li>
          </ul>
          <Callout>
            Favorites are scoped per <Code>(connection, db, collection)</Code> —
            stars saved in <Code>ecommerce.orders</Code> don't show up in{' '}
            <Code>blog.posts</Code>.
          </Callout>
        </Section>

        <Section id="hotkeys" icon={<Keyboard className="h-4 w-4" />} title="Keyboard shortcuts">
          <p>
            Browsers reserve <Code>Cmd+T</Code> / <Code>Cmd+W</Code> /{' '}
            <Code>Cmd+1..9</Code> for their own tabs, so MongoNavigator uses single-key
            shortcuts that fire only when you aren't typing in an input or the
            Monaco editor.
          </p>
          <div className="overflow-hidden rounded-md border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Key</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['⌘K / Ctrl+K', 'Open the command palette'],
                  ['t', 'New tab'],
                  ['w', 'Close active tab'],
                  ['d', 'Duplicate active tab'],
                  ['1 – 9', 'Switch to tab N'],
                  ['⌘/Ctrl + Enter', 'Apply query (inside Monaco)'],
                  ['⌘/Ctrl + Shift + Enter', 'Explain query / Stage counts'],
                ].map(([k, v]) => (
                  <tr key={k} className="border-t">
                    <td className="px-3 py-2 font-mono text-xs">{k}</td>
                    <td className="px-3 py-2">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <p className="mt-12 text-xs text-muted-foreground">
          More background lives in{' '}
          <Link to="/" className="text-brand hover:underline">
            the repo docs
          </Link>{' '}
          (<Code>docs/architecture.md</Code>, <Code>docs/roadmap.md</Code>).
        </p>
      </main>
    </div>
  );
}

function Section({
  id,
  icon,
  title,
  children,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mb-12 scroll-mt-24">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-brand">{icon}</span>
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <a
          href={`#${id}`}
          className="ml-2 text-xs text-muted-foreground opacity-0 transition-opacity hover:text-brand hover:opacity-100"
          aria-label={`Link to ${title}`}
        >
          #
        </a>
      </div>
      <div className="space-y-3 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

function Code({ children, block }: { children: React.ReactNode; block?: boolean }) {
  if (block) {
    return (
      <pre className="overflow-x-auto rounded border bg-surface-sunken p-2 font-mono text-xs">
        <code>{children}</code>
      </pre>
    );
  }
  return (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[12px]">{children}</code>
  );
}

function Callout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-md border border-brand/30 bg-brand-subtle px-3 py-2 text-xs text-foreground">
      <Code2 className="mr-1 inline h-3 w-3 text-brand" />
      {children}
    </div>
  );
}
