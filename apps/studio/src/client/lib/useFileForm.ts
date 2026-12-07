import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage } from "@/api/client";
import type { ContentFile } from "@/api/files";
import { fileQuery, keys } from "@/api/queries";
import { notify } from "@/components/ui/Toast";

/**
 * A whole content file edited as a form (site.json, links.json, notices.json), starting from
 * what the query loaded. Saving sends the blob sha it started from, so a file changed elsewhere
 * is reported instead of overwritten; a successful save updates the cached file.
 */
export function useFileForm<T>(file: ContentFile<T>, loaded: { data: T; sha: string | null }) {
  const queryClient = useQueryClient();
  const [data, setData] = useState(loaded.data);
  const [savedData, setSavedData] = useState(loaded.data);
  const [sha, setSha] = useState(loaded.sha);
  const mutation = useMutation({
    mutationFn: (next: T) => file.save(next, sha),
    onSuccess: (saved, next) => {
      setSha(saved.sha);
      setSavedData(next);
      queryClient.setQueryData(fileQuery(file).queryKey, { data: next, sha: saved.sha });
      void queryClient.invalidateQueries({ queryKey: keys.status });
      notify.success("已保存并发布");
    },
    onError: (error) => notify.error(errorMessage(error)),
  });
  const dirty = JSON.stringify(data) !== JSON.stringify(savedData);
  const message = mutation.isError
    ? { ok: false, text: errorMessage(mutation.error) }
    : mutation.isSuccess && !dirty
      ? { ok: true, text: "已保存并发布" }
      : null;
  return {
    data,
    setData,
    dirty,
    reset: () => {
      setData(savedData);
      mutation.reset();
    },
    save: () => mutation.mutate(data),
    saving: mutation.isPending,
    message,
  };
}
