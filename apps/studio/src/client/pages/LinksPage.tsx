import { useQuery } from "@tanstack/react-query";
import { Globe, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { linksFile } from "@/api/files";
import { fileQuery } from "@/api/queries";
import type { Links } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { Field } from "@/components/Field";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { SaveBar } from "@/components/SaveBar";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { listItemMotion } from "@/lib/motion";
import { applyPatch, type Patch } from "@/lib/patch";
import { useFileForm } from "@/lib/useFileForm";
import { useRowKeys } from "@/lib/useRowKeys";

export function LinksPage() {
  const query = useQuery(fileQuery(linksFile));
  if (query.isPending) {
    return (
      <PageContainer>
        <PageHeader title="友链" description="维护友情链接列表，保存后会同步更新站点友链页。" />
        <ListSkeleton rows={3} className="[&>*]:h-28" />
      </PageContainer>
    );
  }
  if (query.isError) {
    return (
      <PageContainer>
        <PageHeader title="友链" description="维护友情链接列表，保存后会同步更新站点友链页。" />
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }
  return <LinksForm loaded={query.data} />;
}

function LinksForm({ loaded }: { loaded: { data: Links; sha: string | null } }) {
  const file = useFileForm(linksFile, loaded);
  const links = file.data;
  const rows = useRowKeys(links.length);
  const items = links.map((link, index) => ({
    link,
    index,
    key: rows.keys[index] ?? `new-${index}`,
  }));
  const set = (index: number, patch: Patch<Links[number]>) =>
    file.setData((current) =>
      current.map((link, i) => (i === index ? applyPatch(link, patch) : link)),
    );
  const addLink = () => {
    rows.added();
    file.setData([...links, { name: "", url: "", description: "" }]);
  };

  return (
    <PageContainer>
      <PageHeader
        title="友链"
        description="维护友情链接列表，保存后会同步更新站点友链页。"
        actions={
          <Button variant="secondary" icon={<Plus />} onClick={addLink}>
            添加友链
          </Button>
        }
      />

      {items.length === 0 ? (
        <p className="py-14 text-center text-small text-fg-faint">
          还没有友链，点右上角添加第一位朋友的站点。
        </p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          <AnimatePresence initial={false}>
            {items.map(({ link, index, key }) => (
              <motion.li key={key} {...listItemMotion} className="py-6 first:pt-0">
                <div className="mb-3.5 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {link.avatar ? (
                      <img
                        src={link.avatar}
                        alt=""
                        className="size-7 shrink-0 rounded-full bg-surface object-cover"
                      />
                    ) : (
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-fg-faint">
                        <Globe className="size-3.5" />
                      </span>
                    )}
                    <span className="truncate text-small font-medium text-fg">
                      {link.name || <span className="font-normal text-fg-faint">未命名友链</span>}
                    </span>
                  </div>
                  <IconButton
                    size="sm"
                    label="删除友链"
                    icon={<Trash2 />}
                    onClick={() => {
                      rows.removed(index);
                      file.setData(links.filter((_, i) => i !== index));
                    }}
                  />
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="名称">
                    <Input
                      value={link.name}
                      placeholder="站点或作者名称"
                      onChange={(e) => set(index, { name: e.target.value })}
                    />
                  </Field>
                  <Field label="链接">
                    <Input
                      value={link.url}
                      placeholder="https://example.com"
                      className="font-mono"
                      onChange={(e) => set(index, { url: e.target.value })}
                    />
                  </Field>
                  <Field label="简介">
                    <Input
                      value={link.description}
                      placeholder="一句话介绍"
                      onChange={(e) => set(index, { description: e.target.value })}
                    />
                  </Field>
                  <Field label="头像地址（可选）">
                    <Input
                      value={link.avatar ?? ""}
                      placeholder="https://example.com/avatar.png"
                      className="font-mono"
                      onChange={(e) => set(index, { avatar: e.target.value || undefined })}
                    />
                  </Field>
                </div>
              </motion.li>
            ))}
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
