import { useEffect, useState } from "react";
import { errorMessage } from "@/api/client";
import type { ContentFile } from "@/api/files";

/**
 * A whole content file edited as a form (site.json, links.json, notices.json). Saving sends the
 * blob sha it was loaded with, so a file changed elsewhere is reported instead of overwritten.
 * `file` must be a module-level constant (`siteFile`, ...): it is an effect dependency.
 */
export function useFile<T>(file: ContentFile<T>) {
  const [data, setData] = useState<T | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    file.load().then(
      (loaded) => {
        setData(loaded.data);
        setSha(loaded.sha);
      },
      (e) => setMessage({ ok: false, text: errorMessage(e) }),
    );
  }, [file]);

  async function save(next: T) {
    setSaving(true);
    setMessage(null);
    try {
      const result = await file.save(next, sha);
      setSha(result.sha);
      setData(next);
      setMessage({ ok: true, text: "已保存并发布" });
      window.dispatchEvent(new Event("studio:published"));
    } catch (e) {
      setMessage({ ok: false, text: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  return { data, setData, save, saving, message };
}
