import { newId } from "@blog/content/id";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { noticesFile } from "@/api/files";
import { fileQuery } from "@/api/queries";
import type { Notices } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { Field } from "@/components/Field";
import { SaveBar } from "@/components/SaveBar";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { toDateTimeLocal } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";
import { applyPatch, type Patch } from "@/lib/patch";
import { useFileForm } from "@/lib/useFileForm";

type Notice = Notices[number];

const toIso = (value: string) => (value ? new Date(value).toISOString() : undefined);

export function NoticesPage() {
  const query = useQuery(fileQuery(noticesFile));
  return (
    <div className="mx-auto max-w-page px-4 py-8 md:px-8">
      <h1 className="mb-2 text-heading font-semibold">公告</h1>
      <p className="mb-6 text-small text-fg-muted">显示在每个页面顶部；可以设置开始和结束时间。</p>
      {query.isPending ? (
        <ListSkeleton rows={2} className="[&>*]:h-28" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <NoticesForm loaded={query.data} />
      )}
    </div>
  );
}

function NoticesForm({ loaded }: { loaded: { data: Notices; sha: string | null } }) {
  const file = useFileForm(noticesFile, loaded);
  const notices = file.data;
  const set = (id: string, patch: Patch<Notice>) =>
    file.setData((current) => current.map((n) => (n.id === id ? applyPatch(n, patch) : n)));

  return (
    <>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {notices.map((notice) => (
            <motion.li
              key={notice.id}
              {...listItemMotion}
              className="space-y-3 rounded-lg border border-border-subtle p-3"
            >
              <div className="flex gap-2">
                <Input
                  value={notice.text}
                  placeholder="公告内容"
                  aria-label="公告内容"
                  onChange={(e) => set(notice.id, { text: e.target.value })}
                />
                <IconButton
                  label="删除"
                  icon={<Trash2 />}
                  onClick={() => file.setData(notices.filter((n) => n.id !== notice.id))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="链接（可选）">
                  <Input
                    value={notice.href ?? ""}
                    onChange={(e) => set(notice.id, { href: e.target.value || undefined })}
                  />
                </Field>
                <Field label="开始时间">
                  <Input
                    type="datetime-local"
                    value={toDateTimeLocal(notice.startsAt ?? null)}
                    onChange={(e) => set(notice.id, { startsAt: toIso(e.target.value) })}
                  />
                </Field>
                <Field label="结束时间">
                  <Input
                    type="datetime-local"
                    value={toDateTimeLocal(notice.endsAt ?? null)}
                    onChange={(e) => set(notice.id, { endsAt: toIso(e.target.value) })}
                  />
                </Field>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <Button
        className="mt-3"
        icon={<Plus />}
        onClick={() => file.setData([...notices, { id: newId(), text: "" }])}
      >
        添加公告
      </Button>
      <SaveBar saving={file.saving} message={file.message} onSave={file.save} />
    </>
  );
}
