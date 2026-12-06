import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { linksFile } from "@/api/files";
import { fileQuery } from "@/api/queries";
import type { Links } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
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
  return (
    <div className="mx-auto max-w-page px-4 py-8 md:px-8">
      <h1 className="mb-6 text-heading font-semibold">友链</h1>
      {query.isPending ? (
        <ListSkeleton rows={3} className="[&>*]:h-24" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <LinksForm loaded={query.data} />
      )}
    </div>
  );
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

  return (
    <>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {items.map(({ link, index, key }) => (
            <motion.li
              key={key}
              {...listItemMotion}
              className="grid gap-2 rounded-lg border border-border-subtle p-3 sm:grid-cols-2"
            >
              <Input
                value={link.name}
                placeholder="名称"
                aria-label="名称"
                onChange={(e) => set(index, { name: e.target.value })}
              />
              <Input
                value={link.url}
                placeholder="https://"
                aria-label="链接"
                onChange={(e) => set(index, { url: e.target.value })}
              />
              <Input
                value={link.description}
                placeholder="简介"
                aria-label="简介"
                onChange={(e) => set(index, { description: e.target.value })}
              />
              <div className="flex gap-2">
                <Input
                  value={link.avatar ?? ""}
                  placeholder="头像地址（可选）"
                  aria-label="头像"
                  onChange={(e) => set(index, { avatar: e.target.value || undefined })}
                />
                <IconButton
                  label="删除"
                  icon={<Trash2 />}
                  onClick={() => {
                    rows.removed(index);
                    file.setData(links.filter((_, i) => i !== index));
                  }}
                />
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <Button
        className="mt-3"
        icon={<Plus />}
        onClick={() => {
          rows.added();
          file.setData([...links, { name: "", url: "", description: "" }]);
        }}
      >
        添加友链
      </Button>
      <SaveBar saving={file.saving} message={file.message} onSave={file.save} />
    </>
  );
}
