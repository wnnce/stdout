import type { Doc } from "@blog/document";
import { useQuery } from "@tanstack/react-query";
import type { MouseEvent } from "react";
import { previewQuery } from "@/api/queries";
import { ErrorState } from "@/components/ErrorState";
import { DocumentSkeleton } from "@/components/Skeleton";
import { cn } from "@/lib/cn";

/** How long a copy button shows its check mark. */
const COPIED_MS = 1500;

/**
 * Copy buttons in the rendered HTML (the site binds them with a page script): one listener on
 * the preview serves them all.
 */
async function copyCode(event: MouseEvent<HTMLDivElement>) {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>(".code-copy[data-copy]");
  const code = button?.closest("figure")?.querySelector("pre")?.textContent;
  if (!button || code === undefined || code === null) return;
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    return;
  }
  button.dataset.copied = "";
  setTimeout(() => delete button.dataset.copied, COPIED_MS);
}

/** The post as the site renders it, in the site's light theme. */
export function Preview({ title, doc }: { title: string; doc: Doc }) {
  const query = useQuery(previewQuery(doc));
  if (query.isError) {
    return (
      <div className="mx-auto max-w-reading px-4 py-12">
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </div>
    );
  }
  if (query.isPending) {
    return (
      <div className="mx-auto max-w-reading px-4 py-12">
        <DocumentSkeleton />
      </div>
    );
  }
  const rendered = query.data;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: delegates clicks to the copy buttons inside
    // biome-ignore lint/a11y/useKeyWithClickEvents: the buttons inside handle the keyboard themselves
    <div
      data-theme={rendered.theme}
      onClick={(event) => void copyCode(event)}
      className={cn(
        "site-preview terminal min-h-[calc(100dvh-3rem)] px-4 py-12",
        rendered.dark && "dark",
      )}
    >
      <style>{rendered.css}</style>
      <article className="mx-auto max-w-reading">
        <h1 className="mb-8 text-heading font-semibold">
          <span className="mr-2 font-mono font-normal text-accent">#</span>
          {title || "无标题"}
        </h1>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: output of our own escaping renderer */}
        <div className="content" dangerouslySetInnerHTML={{ __html: rendered.html }} />
      </article>
    </div>
  );
}
