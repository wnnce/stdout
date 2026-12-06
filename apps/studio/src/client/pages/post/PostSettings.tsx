import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { siteFile } from "@/api/files";
import { fileQuery, keys } from "@/api/queries";
import type { PostDraft, PostStatus } from "@/api/types";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { backlinkWarning } from "@/lib/backlinks";
import { toDateTimeLocal } from "@/lib/date";
import { forgetReferences } from "@/lib/references";

/** The path parameters of a post route. */
const path = (id: string) => ({ params: { path: { id } } });

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Post settings. They are part of the draft: edits autosave and go live with "发布". */
export function PostSettings({
  post,
  status,
  onChange,
  onReload,
  onNotice,
}: {
  post: PostDraft;
  status: PostStatus;
  onChange: (patch: Partial<PostDraft>) => void;
  /** After a discard or unpublish: the editor reads the post again. */
  onReload: () => void;
  onNotice: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const groups = useQuery(fileQuery(siteFile)).data?.data.encryptionGroups ?? [];
  const [tags, setTags] = useState(post.tags.join(", "));
  // Discard, unpublish and delete: each changes what is published, so listings refresh after.
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onError: (error) => onNotice(errorMessage(error)),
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

  return (
    <div className="space-y-5 p-4">
      <Field
        label="链接名"
        hint={slugInvalid ? "只能用小写字母、数字和单个连字符" : `/posts/${post.slug || "…"}`}
      >
        <Input
          value={post.slug}
          aria-invalid={slugInvalid}
          onChange={(event) => onChange({ slug: event.target.value.trim().toLowerCase() })}
        />
      </Field>
      <Field label="摘要" hint="留空则从正文截取">
        <Textarea
          value={post.summary}
          maxLength={300}
          onChange={(event) => onChange({ summary: event.target.value })}
        />
      </Field>
      <Field label="标签" hint="用逗号分隔">
        <Input
          value={tags}
          onChange={(event) => {
            setTags(event.target.value);
            onChange({
              tags: event.target.value
                .split(/[,，]/)
                .map((tag) => tag.trim())
                .filter(Boolean),
            });
          }}
        />
      </Field>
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
      <label className="flex items-center gap-2 text-small">
        <input
          type="checkbox"
          checked={post.pinned}
          onChange={(event) => onChange({ pinned: event.target.checked })}
        />
        置顶
      </label>
      <label className="flex items-center gap-2 text-small">
        <input
          type="checkbox"
          checked={post.comments}
          onChange={(event) => onChange({ comments: event.target.checked })}
        />
        开启评论
      </label>
      <Field
        label="加密"
        hint={
          groups.length === 0
            ? "还没有加密分组，先在站点设置里添加"
            : "加密文章只公开标题；密码在 GitHub 的 ENCRYPTION_GROUPS secret 里设置"
        }
      >
        <select
          value={post.encryption?.group ?? ""}
          onChange={(event) =>
            onChange({ encryption: event.target.value ? { group: event.target.value } : null })
          }
          className="h-control w-full rounded-md border border-border bg-canvas px-2 text-small"
        >
          <option value="">不加密</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.id}
              {group.hint ? `（${group.hint}）` : ""}
            </option>
          ))}
        </select>
      </Field>

      <div className="space-y-2 border-t border-border-subtle pt-4">
        {status === "changed" && (
          <Button
            className="w-full"
            disabled={busy}
            onClick={() => {
              if (window.confirm("丢弃未发布的修改，回到线上版本？")) {
                run(() => unwrap(api.DELETE("/api/posts/{id}/draft", path(post.id))), onReload);
              }
            }}
          >
            丢弃未发布的修改
          </Button>
        )}
        {status !== "draft" && (
          <Button
            className="w-full"
            disabled={busy}
            onClick={async () => {
              const warning = await backlinkWarning(post.id);
              if (window.confirm(`撤回发布？文章会从网站上移除，内容保留为草稿。${warning}`)) {
                run(() => unwrap(api.POST("/api/posts/{id}/unpublish", path(post.id))), onReload);
              }
            }}
          >
            撤回发布
          </Button>
        )}
        <Button
          variant="danger"
          className="w-full"
          disabled={busy}
          onClick={async () => {
            const warning = await backlinkWarning(post.id);
            if (
              window.confirm(
                `删除这篇文章？已发布的版本会从网站上移除，git 历史里仍然保留。${warning}`,
              )
            ) {
              run(
                () => unwrap(api.DELETE("/api/posts/{id}", path(post.id))),
                () => void navigate({ to: "/" }),
              );
            }
          }}
        >
          删除文章
        </Button>
      </div>
    </div>
  );
}
