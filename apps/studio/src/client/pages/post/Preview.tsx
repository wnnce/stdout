import type { Doc } from "@blog/document";
import { useEffect, useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import type { Preview as Rendered } from "@/api/types";
import { cn } from "@/lib/cn";

/** The post as the site renders it, with the site's default terminal theme. */
export function Preview({ title, doc }: { title: string; doc: Doc }) {
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    unwrap(api.POST("/api/preview", { body: { doc } })).then(
      (data) => current && setRendered(data),
      (e) => current && setError(errorMessage(e)),
    );
    return () => {
      current = false;
    };
  }, [doc]);

  if (error) return <p className="p-8 text-danger-text">{error}</p>;
  if (!rendered) return <p className="p-8 text-small text-fg-faint">渲染中…</p>;
  return (
    <div
      data-theme={rendered.theme}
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
