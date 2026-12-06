import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Field } from "@/components/Field";
import { SaveBar } from "@/components/SaveBar";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input, Textarea } from "@/components/ui/Input";
import { siteFile } from "@/api/files";
import type { Site } from "@/api/types";
import { applyPatch } from "@/lib/patch";
import { useFile } from "@/lib/useFile";
import { useRowKeys } from "@/lib/useRowKeys";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-border-subtle pt-6">
      <h2 className="text-title font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const file = useFile(siteFile);
  if (!file.data) {
    return <p className="p-8 text-small text-fg-faint">{file.message?.text ?? "加载中…"}</p>;
  }
  return <SettingsForm file={file} site={file.data} />;
}

function SettingsForm({ file, site }: { file: ReturnType<typeof useFile<Site>>; site: Site }) {
  const groupRows = useRowKeys(site.encryptionGroups.length);
  const set = (patch: Partial<Site>) => file.setData({ ...site, ...patch });

  return (
    <div className="mx-auto max-w-reading px-4 py-8">
      <h1 className="mb-6 text-heading font-semibold">站点设置</h1>
      <div className="space-y-8">
        <div className="space-y-4">
          <Field label="站点名称">
            <Input value={site.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="简介" hint="用于 SEO 和分享卡片">
            <Textarea
              value={site.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <Field label="首页开场白">
            <Textarea value={site.intro} onChange={(e) => set({ intro: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="作者">
              <Input value={site.author} onChange={(e) => set({ author: e.target.value })} />
            </Field>
            <Field label="时区" hint="决定日期显示和随记归档">
              <Input value={site.timezone} onChange={(e) => set({ timezone: e.target.value })} />
            </Field>
          </div>
          <Field label="网站地址" hint="用于 canonical、sitemap 和 RSS">
            <Input value={site.url} onChange={(e) => set({ url: e.target.value })} />
          </Field>
          <Field label="页脚文字">
            <Input value={site.footer} onChange={(e) => set({ footer: e.target.value })} />
          </Field>
        </div>

        <Section title="社交链接">
          <Field label="GitHub">
            <Input
              value={site.social.github ?? ""}
              onChange={(e) =>
                set({ social: applyPatch(site.social, { github: e.target.value || undefined }) })
              }
            />
          </Field>
          <Field label="X">
            <Input
              value={site.social.x ?? ""}
              onChange={(e) =>
                set({ social: applyPatch(site.social, { x: e.target.value || undefined }) })
              }
            />
          </Field>
          <Field label="邮箱">
            <Input
              value={site.social.email ?? ""}
              onChange={(e) =>
                set({ social: applyPatch(site.social, { email: e.target.value || undefined }) })
              }
            />
          </Field>
        </Section>

        <Section title="评论（Giscus）">
          <label className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              checked={site.giscus !== null}
              onChange={(e) =>
                set({
                  giscus: e.target.checked
                    ? { repo: "", repoId: "", category: "", categoryId: "" }
                    : null,
                })
              }
            />
            开启评论
          </label>
          {site.giscus && (
            <div className="grid gap-4 sm:grid-cols-2">
              {(["repo", "repoId", "category", "categoryId"] as const).map((key) => (
                <Field key={key} label={key}>
                  <Input
                    value={site.giscus?.[key] ?? ""}
                    onChange={(e) =>
                      site.giscus && set({ giscus: { ...site.giscus, [key]: e.target.value } })
                    }
                  />
                </Field>
              ))}
            </div>
          )}
          <p className="text-caption text-fg-faint">在 giscus.app 上生成配置，把这四项填进来。</p>
        </Section>

        <Section title="加密分组">
          <p className="text-small text-fg-muted">
            文章选择一个分组即可加密。密码不会存进仓库：在 GitHub 仓库的 Secrets 里设置
            ENCRYPTION_GROUPS，例如 {'{"friends": ["一个足够长的密码"]}'}。
          </p>
          {site.encryptionGroups.map((group, index) => (
            <div key={groupRows.keys[index]} className="flex gap-2">
              <Input
                value={group.id}
                placeholder="分组名，如 friends"
                aria-label="分组名"
                className="max-w-40"
                onChange={(e) =>
                  set({
                    encryptionGroups: site.encryptionGroups.map((g, i) =>
                      i === index ? { ...g, id: e.target.value.trim().toLowerCase() } : g,
                    ),
                  })
                }
              />
              <Input
                value={group.hint}
                placeholder="给读者的密码提示"
                aria-label="提示"
                onChange={(e) =>
                  set({
                    encryptionGroups: site.encryptionGroups.map((g, i) =>
                      i === index ? { ...g, hint: e.target.value } : g,
                    ),
                  })
                }
              />
              <IconButton
                label="删除"
                icon={<Trash2 />}
                onClick={() => {
                  groupRows.removed(index);
                  set({ encryptionGroups: site.encryptionGroups.filter((_, i) => i !== index) });
                }}
              />
            </div>
          ))}
          <Button
            icon={<Plus />}
            onClick={() => {
              groupRows.added();
              set({ encryptionGroups: [...site.encryptionGroups, { id: "", hint: "" }] });
            }}
          >
            添加分组
          </Button>
        </Section>
      </div>
      <SaveBar saving={file.saving} message={file.message} onSave={() => file.save(site)} />
    </div>
  );
}
