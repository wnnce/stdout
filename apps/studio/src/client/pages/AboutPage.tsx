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
import { DocEditor, type EditorHandle } from "@/editor/Editor";
import { cn } from "@/lib/cn";
import { uploadImage } from "@/lib/upload";
import { withJsonField } from "@/lib/autosave";
import { useAutosave } from "@/lib/useAutosave";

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
  const [editor, setEditor] = useState<EditorHandle | null>(null);
  const draft = useAutosave({
    updatedAt: about.draftUpdatedAt,
    content: () => (editor ? editor.json() : JSON.stringify(about.doc)),
    send: async (content, expected) => {
      const { updatedAt } = await unwrap(
        api.PUT("/api/about/draft", {
          // The body is built from `content` (see `useAutosave`); this value only satisfies the types.
          body: { doc: about.doc, expectedUpdatedAt: expected },
          bodySerializer: () =>
            withJsonField(`{"doc":${content}}`, "expectedUpdatedAt", String(expected)),
        }),
      );
      return updatedAt;
    },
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
            {draft.problem?.message ?? "展示在站点 /about 页面，修改会自动保存草稿。"}
          </span>
        }
        actions={
          <Button
            variant="primary"
            size="sm"
            loading={publish.isPending}
            disabled={uploading || draft.problem?.conflict || !pending}
            onClick={async () => {
              if (await draft.flush()) publish.mutate();
            }}
          >
            发布
          </Button>
        }
      />
      <div className="max-w-reading pl-10 sm:pl-12">
        <DocEditor
          initialContent={about.doc}
          onChange={() => {
            draft.edit();
            if (!pending) setPending(true);
          }}
          onReady={setEditor}
          upload={(file) => uploadImage(file)}
          onError={(msg) => notify.error(msg)}
          onUploadingChange={setUploading}
        />
      </div>
    </PageContainer>
  );
}
