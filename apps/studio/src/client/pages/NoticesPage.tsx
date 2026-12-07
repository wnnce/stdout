import { newId } from "@blog/content/id";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { noticesFile } from "@/api/files";
import { fileQuery } from "@/api/queries";
import type { Notices } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { Field } from "@/components/Field";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { SaveBar } from "@/components/SaveBar";
import { ListSkeleton } from "@/components/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { toDateTimeLocal } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";
import { applyPatch, type Patch } from "@/lib/patch";
import { useFileForm } from "@/lib/useFileForm";

type Notice = Notices[number];

const toIso = (value: string) => (value ? new Date(value).toISOString() : undefined);

function scheduleBadge(notice: Notice): { label: string; tone: "success" | "info" | "neutral" } {
  const now = Date.now();
  const starts = notice.startsAt ? Date.parse(notice.startsAt) : null;
  const ends = notice.endsAt ? Date.parse(notice.endsAt) : null;
  if (starts && starts > now) return { label: "未开始", tone: "info" };
  if (ends && ends < now) return { label: "已结束", tone: "neutral" };
  return { label: starts || ends ? "生效中" : "常驻", tone: "success" };
}

export function NoticesPage() {
  const query = useQuery(fileQuery(noticesFile));
  if (query.isPending) {
    return (
      <PageContainer>
        <PageHeader title="公告" description="显示在站点每个页面顶部，可按时间范围定时展示。" />
        <ListSkeleton rows={2} className="[&>*]:h-28" />
      </PageContainer>
    );
  }
  if (query.isError) {
    return (
      <PageContainer>
        <PageHeader title="公告" description="显示在站点每个页面顶部，可按时间范围定时展示。" />
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }
  return <NoticesForm loaded={query.data} />;
}

function NoticesForm({ loaded }: { loaded: { data: Notices; sha: string | null } }) {
  const file = useFileForm(noticesFile, loaded);
  const notices = file.data;
  const set = (id: string, patch: Patch<Notice>) =>
    file.setData((current) => current.map((n) => (n.id === id ? applyPatch(n, patch) : n)));
  const addNotice = () => file.setData([...notices, { id: newId(), text: "" }]);

  return (
    <PageContainer>
      <PageHeader
        title="公告"
        description="显示在站点每个页面顶部，可按时间范围定时展示。"
        actions={
          <Button variant="secondary" icon={<Plus />} onClick={addNotice}>
            添加公告
          </Button>
        }
      />

      {notices.length === 0 ? (
        <p className="py-14 text-center text-small text-fg-faint">
          当前没有公告，点右上角创建一条全站公告。
        </p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          <AnimatePresence initial={false}>
            {notices.map((notice) => {
              const badge = scheduleBadge(notice);
              return (
                <motion.li
                  key={notice.id}
                  {...listItemMotion}
                  className="space-y-4 py-6 first:pt-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge dot tone={badge.tone}>
                      {badge.label}
                    </Badge>
                    <IconButton
                      size="sm"
                      label="删除公告"
                      icon={<Trash2 />}
                      onClick={() => file.setData(notices.filter((n) => n.id !== notice.id))}
                    />
                  </div>
                  <Field label="公告内容">
                    <Input
                      value={notice.text}
                      placeholder="输入要展示在顶部的公告文字…"
                      onChange={(e) => set(notice.id, { text: e.target.value })}
                    />
                  </Field>
                  <div className="grid gap-3.5 sm:grid-cols-3">
                    <Field label="跳转链接（可选）">
                      <Input
                        value={notice.href ?? ""}
                        placeholder="https:// 或 /posts/..."
                        className="font-mono"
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
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <SaveBar
        saving={file.saving}
        dirty={file.dirty}
        message={file.message}
        onSave={file.save}
        onReset={file.reset}
      />
    </PageContainer>
  );
}
