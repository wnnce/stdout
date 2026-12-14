import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { seriesFile, siteFile } from "@/api/files";
import { categoriesQuery, fileQuery, keys, tagsQuery } from "@/api/queries";
import type { PostFields, PostStatus } from "@/api/types";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/Button";
import { confirm } from "@/components/ui/ConfirmDialog";
import { Input, Textarea } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SwitchRow } from "@/components/ui/Switch";
import { TagInput } from "@/components/ui/TagInput";
import { notify } from "@/components/ui/Toast";
import { backlinkWarning } from "@/lib/backlinks";
import { toDateTimeLocal } from "@/lib/date";
import { forgetReferences } from "@/lib/references";
import { categoryChoices } from "../posts/categories";
import { PrivateMark } from "../posts/CategoryTree";

/** The path parameters of a post route. */
const path = (id: string) => ({ params: { path: { id } } });

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3.5 border-b border-border-subtle px-4 py-4 last:border-b-0">
      <h3 className="text-caption font-semibold text-fg-faint">{title}</h3>
      {children}
    </section>
  );
}

/** Post settings. They are part of the draft: edits autosave and go live with "发布". */
export function PostSettings({
  post,
  status,
  aliases,
  category,
  onCategoryChange,
  onChange,
  onReload,
}: {
  post: PostFields;
  status: PostStatus;
  /** Old slugs of the published post: they redirect to it. */
  aliases: readonly string[];
  category: string | null;
  /** Moves the post at once: its category is not part of the draft. */
  onCategoryChange: (category: string | null) => void;
  onChange: (patch: Partial<PostFields>) => void;
  /** After a discard or unpublish: the editor reads the post again. */
  onReload: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const groups = useQuery(fileQuery(siteFile)).data?.data.encryptionGroups ?? [];
  const seriesList = useQuery(fileQuery(seriesFile)).data?.data ?? [];
  const categories = useQuery(categoriesQuery).data?.categories ?? [];
  const tagsInUse = useQuery(tagsQuery).data?.items ?? [];
  // Discard, unpublish and delete: each changes what is published, so listings refresh after.
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onError: (error) => notify.error(errorMessage(error)),
    onSettled: () => {
      forgetReferences();
      void queryClient.invalidateQueries({ queryKey: keys.posts });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
  });
  const busy = action.isPending;
  const run = (call: () => Promise<unknown>, done: () => void) =>
    action.mutate(call, { onSuccess: done });

  const slugInvalid = post.slug !== "" && !SLUG.test(post.slug);
  const categoryOptions = categoryChoices(categories).map((choice) => ({
    value: choice.category.id,
    // A tree in the list; the whole path once chosen, so "Go" says which one.
    label: choice.category.name,
    indent: choice.depth,
    chosen: choice.path,
    ...(choice.private
      ? {
          icon: <PrivateMark own={choice.category.private} inherited={choice.inherited} />,
        }
      : {}),
  }));
  const seriesOptions = [
    { value: "", label: "不属于系列" },
    ...seriesList.map((series) => ({ value: series.id, label: series.title })),
  ];
  const encryptionOptions = [
    { value: "", label: "不加密（公开）" },
    ...groups.map((group) => ({
      value: group.id,
      label: group.hint ? `${group.id}（${group.hint}）` : group.id,
    })),
  ];

  return (
    <div>
      <PanelSection title="基本属性">
        <Field
          label="链接名"
          error={slugInvalid ? "只能用小写字母、数字和单个连字符" : undefined}
          hint={`/posts/${post.slug || "…"}`}
        >
          <Input
            value={post.slug}
            aria-invalid={slugInvalid}
            placeholder="my-post-slug"
            className="font-mono"
            onChange={(event) => onChange({ slug: event.target.value.trim().toLowerCase() })}
          />
          {aliases.length > 0 && (
            <p className="mt-1.5 text-caption break-all text-fg-faint">
              旧链接（会跳转到这篇文章）：
              <span className="font-mono">{aliases.map((a) => `/posts/${a}`).join("、")}</span>
            </p>
          )}
        </Field>
        <Field label="摘要" hint="留空则从正文自动截取">
          <Textarea
            value={post.summary}
            maxLength={300}
            placeholder="写一段简短的导语…"
            onChange={(event) => onChange({ summary: event.target.value })}
          />
        </Field>
        <Field label="分类" hint="改分类立即生效，不用发布；私密分类里的文章不会公开">
          <Select
            aria-label="分类"
            value={category ?? ""}
            options={categoryOptions}
            placeholder={categories.length === 0 ? "还没有分类" : "选择分类"}
            clearLabel="移出分类"
            onValueChange={(value) => onCategoryChange(value || null)}
          />
        </Field>
        <Field label="标签" hint="从用过的标签里选，或输入新的按回车">
          <TagInput value={post.tags} inUse={tagsInUse} onChange={(tags) => onChange({ tags })} />
        </Field>
        <Field
          label="系列"
          hint={seriesList.length === 0 ? "还没有系列，先在“系列”页里添加" : "系列内按发布时间排序"}
        >
          <Select
            aria-label="系列"
            value={post.series ?? ""}
            options={seriesOptions}
            onValueChange={(value) => onChange({ series: value || null })}
          />
        </Field>
      </PanelSection>

      <PanelSection title="发布选项">
        <Field label="发布时间" hint="留空则使用首次发布的时间">
          <Input
            type="datetime-local"
            value={toDateTimeLocal(post.publishedAt)}
            onChange={(event) =>
              onChange({
                publishedAt: event.target.value ? new Date(event.target.value).toISOString() : null,
              })
            }
          />
        </Field>
        <div className="space-y-2 pt-1">
          <SwitchRow
            label="置顶文章"
            hint="在文章列表最上方展示"
            checked={post.pinned}
            onCheckedChange={(pinned) => onChange({ pinned })}
          />
          <SwitchRow
            label="开启评论"
            hint="在文章底部展示 Giscus 评论区"
            checked={post.comments}
            onCheckedChange={(comments) => onChange({ comments })}
          />
          <SwitchRow
            label="过时提醒"
            hint="超过一年没有更新时，在文章开头提醒读者内容可能已经过时"
            checked={post.staleNotice}
            onCheckedChange={(staleNotice) => onChange({ staleNotice })}
          />
        </div>
      </PanelSection>

      <PanelSection title="访问控制">
        <Field
          label="加密分组"
          hint={
            groups.length === 0
              ? "还没有加密分组，先在站点设置里添加"
              : "加密文章只公开标题；密码在 GitHub 的 ENCRYPTION_GROUPS secret 里设置"
          }
        >
          <Select
            aria-label="加密分组"
            value={post.encryption?.group ?? ""}
            options={encryptionOptions}
            onValueChange={(value) => onChange({ encryption: value ? { group: value } : null })}
          />
        </Field>
      </PanelSection>

      <PanelSection title="管理操作">
        <div className="space-y-2">
          {status === "changed" && (
            <Button
              className="w-full"
              size="sm"
              disabled={busy}
              onClick={async () => {
                const ok = await confirm({
                  title: "丢弃未发布的修改？",
                  description: "草稿将恢复到当前线上版本，未发布的改动无法找回。",
                  confirmLabel: "丢弃修改",
                  tone: "danger",
                });
                if (ok) {
                  run(
                    () => unwrap(api.DELETE("/api/posts/{id}/draft", path(post.id))),
                    () => {
                      notify.info("已恢复到线上版本");
                      onReload();
                    },
                  );
                }
              }}
            >
              丢弃未发布的修改
            </Button>
          )}
          {status !== "draft" && (
            <Button
              className="w-full"
              size="sm"
              disabled={busy}
              onClick={async () => {
                const warning = await backlinkWarning(post.id);
                const ok = await confirm({
                  title: "撤回发布？",
                  description: `文章会从网站上移除，内容保留为草稿。${warning}`,
                  confirmLabel: "撤回发布",
                  tone: "danger",
                });
                if (ok) {
                  run(
                    () => unwrap(api.POST("/api/posts/{id}/unpublish", path(post.id))),
                    () => {
                      notify.success("已撤回发布，内容已保留为草稿");
                      onReload();
                    },
                  );
                }
              }}
            >
              撤回发布
            </Button>
          )}
          <Button
            variant="danger"
            size="sm"
            className="w-full"
            disabled={busy}
            onClick={async () => {
              const warning = await backlinkWarning(post.id);
              const ok = await confirm({
                title: "删除这篇文章？",
                description: `已发布的版本会从网站上移除，git 历史里仍然保留。${warning}`,
                confirmLabel: "删除文章",
                tone: "danger",
              });
              if (ok) {
                run(
                  () => unwrap(api.DELETE("/api/posts/{id}", path(post.id))),
                  () => {
                    notify.success("文章已删除");
                    void navigate({ to: "/" });
                  },
                );
              }
            }}
          >
            删除文章
          </Button>
        </div>
      </PanelSection>
    </div>
  );
}
