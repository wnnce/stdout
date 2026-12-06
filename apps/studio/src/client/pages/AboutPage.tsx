import type { Doc } from "@blog/document";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { aboutQuery, keys } from "@/api/queries";
import type { AboutPage as About } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { DocumentSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { DocEditor } from "@/editor/Editor";
import { cn } from "@/lib/cn";
import { uploadImage } from "@/lib/upload";
import { useDraft } from "@/lib/useDraft";

export function AboutPage() {
  const query = useQuery(aboutQuery);
  return (
    <div className="mx-auto max-w-reading px-4 py-8">
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : // The editor starts from this visit's own read, never from an older copy.
      !query.isFetchedAfterMount || !query.data ? (
        <DocumentSkeleton />
      ) : (
        <AboutEditor about={query.data} />
      )}
    </div>
  );
}

function AboutEditor({ about }: { about: About }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(about.draftUpdatedAt !== null);
  const draft = useDraft<Doc>(about.doc, about.draftUpdatedAt, async (doc, expected) => {
    const { updatedAt } = await unwrap(
      api.PUT("/api/about/draft", { body: { doc, expectedUpdatedAt: expected } }),
    );
    return updatedAt;
  });
  const publish = useMutation({
    mutationFn: () => unwrap(api.POST("/api/about/publish")),
    onSuccess: () => {
      setPending(false);
      setNotice("已发布");
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  return (
    <>
      <header className="mb-8 flex items-center gap-3">
        <h1 className="text-heading font-semibold">关于页</h1>
        <span className={cn("text-caption", draft.problem ? "text-danger-text" : "text-fg-faint")}>
          {notice ?? draft.status}
        </span>
        <Button
          variant="primary"
          size="sm"
          className="ml-auto"
          loading={publish.isPending}
          disabled={!draft.settled || !(pending || draft.edited)}
          onClick={() => publish.mutate()}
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
    </>
  );
}
