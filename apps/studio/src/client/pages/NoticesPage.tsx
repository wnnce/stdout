import { newId } from "@blog/content/id";
import { Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/Field";
import { SaveBar } from "@/components/SaveBar";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { toDateTimeLocal } from "@/lib/date";
import { noticesFile } from "@/api/files";
import type { Notices } from "@/api/types";
import { applyPatch, type Patch } from "@/lib/patch";
import { useFile } from "@/lib/useFile";

type Notice = Notices[number];

const toIso = (value: string) => (value ? new Date(value).toISOString() : undefined);

export function NoticesPage() {
  const file = useFile(noticesFile);
  const notices = file.data;
  const set = (id: string, patch: Patch<Notice>) =>
    file.setData(
      (current) => current?.map((n) => (n.id === id ? applyPatch(n, patch) : n)) ?? null,
    );

  return (
    <div className="mx-auto max-w-page px-4 py-8 md:px-8">
      <h1 className="mb-2 text-heading font-semibold">公告</h1>
      <p className="mb-6 text-small text-fg-muted">显示在每个页面顶部；可以设置开始和结束时间。</p>
      {notices === null ? (
        <p className="text-small text-fg-faint">{file.message?.text ?? "加载中…"}</p>
      ) : (
        <>
          <ul className="space-y-3">
            {notices.map((notice) => (
              <li key={notice.id} className="space-y-3 rounded-lg border border-border-subtle p-3">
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
              </li>
            ))}
          </ul>
          <Button
            className="mt-3"
            icon={<Plus />}
            onClick={() => file.setData([...notices, { id: newId(), text: "" }])}
          >
            添加公告
          </Button>
          <SaveBar saving={file.saving} message={file.message} onSave={() => file.save(notices)} />
        </>
      )}
    </div>
  );
}
