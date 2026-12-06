import type { Doc } from "@blog/document";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DocEditor } from "@/editor/Editor";
import { api, errorMessage, unwrap } from "@/api/client";
import type { AboutPage as About } from "@/api/types";
import { cn } from "@/lib/cn";
import { uploadImage } from "@/lib/upload";
import { useDraft } from "@/lib/useDraft";

export function AboutPage() {
  const [about, setAbout] = useState<About | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    unwrap(api.GET("/api/about")).then(setAbout, (e) => setError(errorMessage(e)));
  }, []);
  if (error) return <p className="p-8 text-danger-text">{error}</p>;
  if (!about) return <p className="p-8 text-small text-fg-faint">加载中…</p>;
  return <AboutEditor about={about} />;
}

function AboutEditor({ about }: { about: About }) {
  const [notice, setNotice] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [pending, setPending] = useState(about.draftUpdatedAt !== null);
  const draft = useDraft<Doc>(about.doc, about.draftUpdatedAt, async (doc, expected) => {
    const { updatedAt } = await unwrap(
      api.PUT("/api/about/draft", { body: { doc, expectedUpdatedAt: expected } }),
    );
    return updatedAt;
  });

  async function publish() {
    setPublishing(true);
    try {
      await unwrap(api.POST("/api/about/publish"));
      setPending(false);
      setNotice("已发布");
      window.dispatchEvent(new Event("studio:published"));
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="mx-auto max-w-reading px-4 py-8">
      <header className="mb-8 flex items-center gap-3">
        <h1 className="text-heading font-semibold">关于页</h1>
        <span className={cn("text-caption", draft.problem ? "text-danger-text" : "text-fg-faint")}>
          {notice ?? draft.status}
        </span>
        <Button
          variant="primary"
          size="sm"
          className="ml-auto"
          loading={publishing}
          disabled={!draft.settled || !(pending || draft.edited)}
          onClick={publish}
        >
          发布
        </Button>
      </header>
      <DocEditor
        initialContent={about.doc}
        onChange={(doc) => {
          draft.update(doc);
          setPending(true);
          setNotice(null);
        }}
        upload={(file) => uploadImage(file)}
        onError={setNotice}
      />
    </div>
  );
}
