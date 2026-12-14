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
import { notify } from "@/components/ui/Toast";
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
  const [pending, setPending] = useState(about.draftUpdatedAt !== null);
  const [uploading, setUploading] = useState(false);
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
      notify.success("关于页已发布");
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
    onError: (error) => notify.error(errorMessage(error)),
  });

  return (
    <PageContainer>
      <PageHeader
        title="关于页"
        description={
          <span className={cn(draft.problem ? "text-danger-text" : "text-fg-muted")}>
            {draft.status || "展示在站点 /about 页面，修改会自动保存草稿。"}
          </span>
        }
        actions={
          <Button
            variant="primary"
            size="sm"
            loading={publish.isPending}
            disabled={!draft.settled || uploading || !(pending || draft.edited)}
            onClick={() => publish.mutate()}
          >
            发布
          </Button>
        }
      />
      <div className="max-w-reading pl-10 sm:pl-12">
        <DocEditor
          initialContent={about.doc}
          onChange={(read) => {
            draft.touch(read);
            setPending(true);
          }}
          upload={(file) => uploadImage(file)}
          onError={(msg) => notify.error(msg)}
          onUploadingChange={setUploading}
        />
      </div>
    </PageContainer>
  );
}
