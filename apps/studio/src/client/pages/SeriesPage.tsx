import { newId } from "@blog/content/id";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { seriesFile } from "@/api/files";
import { fileQuery } from "@/api/queries";
import type { SeriesList } from "@/api/types";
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

type Series = SeriesList[number];

const DESCRIPTION = "把相关的文章串成系列，按发布时间排序。在文章设置里选择它所属的系列。";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function SeriesPage() {
  const query = useQuery(fileQuery(seriesFile));
  if (query.isPending) {
    return (
      <PageContainer>
        <PageHeader title="系列" description={DESCRIPTION} />
        <ListSkeleton rows={2} className="[&>*]:h-28" />
      </PageContainer>
    );
  }
  if (query.isError) {
    return (
      <PageContainer>
        <PageHeader title="系列" description={DESCRIPTION} />
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }
  return <SeriesForm loaded={query.data} />;
}

function SeriesForm({ loaded }: { loaded: { data: SeriesList; sha: string | null } }) {
  const file = useFileForm(seriesFile, loaded);
  const list = file.data;
  const set = (id: string, patch: Patch<Series>) =>
    file.setData((current) => current.map((s) => (s.id === id ? applyPatch(s, patch) : s)));
  const addSeries = () =>
    file.setData([...list, { id: newId(), slug: "", title: "", description: "" }]);

  return (
    <PageContainer>
      <PageHeader
        title="系列"
        description={DESCRIPTION}
        actions={
          <Button variant="secondary" icon={<Plus />} onClick={addSeries}>
            添加系列
          </Button>
        }
      />

      {list.length === 0 ? (
        <p className="py-14 text-center text-small text-fg-faint">
          还没有系列，点右上角创建第一个。
        </p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          <AnimatePresence initial={false}>
            {list.map((series) => {
              const slugInvalid = series.slug !== "" && !SLUG.test(series.slug);
              return (
                <motion.li key={series.id} {...listItemMotion} className="py-6 first:pt-0">
                  <div className="mb-3.5 flex items-center justify-between gap-3">
                    <span className="truncate text-small font-medium text-fg">
                      {series.title || (
                        <span className="font-normal text-fg-faint">未命名系列</span>
                      )}
                    </span>
                    <IconButton
                      size="sm"
                      label="删除系列"
                      icon={<Trash2 />}
                      onClick={() => file.setData(list.filter((s) => s.id !== series.id))}
                    />
                  </div>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <Field label="标题">
                      <Input
                        value={series.title}
                        placeholder="比如：从零写一个数据库"
                        onChange={(e) => set(series.id, { title: e.target.value })}
                      />
                    </Field>
                    <Field
                      label="链接名"
                      error={slugInvalid ? "只能用小写字母、数字和单个连字符" : undefined}
                      hint={`/series/${series.slug || "…"}`}
                    >
                      <Input
                        value={series.slug}
                        aria-invalid={slugInvalid}
                        placeholder="build-a-database"
                        className="font-mono"
                        onChange={(e) =>
                          set(series.id, { slug: e.target.value.trim().toLowerCase() })
                        }
                      />
                    </Field>
                  </div>
                  <div className="mt-3.5">
                    <Field label="简介">
                      <Input
                        value={series.description}
                        maxLength={300}
                        placeholder="一句话介绍这个系列"
                        onChange={(e) => set(series.id, { description: e.target.value })}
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
