import type { Doc } from "@blog/document";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { aboutQuery, keys } from "@/api/queries";
import type { AboutPage as About } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { DocumentSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { DocEditor } from "@/editor/Editor";
import { cn } from "@/lib/cn";
import { uploadImage } from "@/lib/upload";
import { useDraft } from "@/lib/useDraft";

export function AboutPage() {
  const query = useQuery(aboutQuery);
  if (query.isError) {
    return (
      <PageContainer>
        <PageHeader title="关于页" />
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }
  // The editor starts from this visit's own read, never from an older copy.
  if (!query.isFetchedAfterMount || !query.data) {
    return (
      <PageContainer>
        <PageHeader title="关于页" />
        <div className="max-w-reading">
          <DocumentSkeleton />
        </div>
      </PageContainer>
    );
  }
  return <AboutEditor about={query.data} />;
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

  const statusText = notice ?? draft.status;

  return (
    <PageContainer>
      <PageHeader
        title="关于页"
        description={
          <span className={cn(draft.problem ? "text-danger-text" : "text-fg-muted")}>
            {statusText || "展示在站点 /about 页面，修改会自动保存草稿。"}
          </span>
        }
        actions={
          <Button
            variant="primary"
            size="sm"
            loading={publish.isPending}
            disabled={!draft.settled || !(pending || draft.edited)}
            onClick={() => publish.mutate()}
          >
            发布
          </Button>
        }
      />
      <div className="max-w-reading pl-10 sm:pl-12">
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
    </PageContainer>
  );
}
