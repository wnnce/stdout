import {
  guessSocialIcon,
  SOCIAL_ICON_SPECS,
  SOCIAL_ICONS,
  type SocialIcon,
} from "@blog/content/social";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { siteFile } from "@/api/files";
import { fileQuery } from "@/api/queries";
import type { Site } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { Field } from "@/components/Field";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { SaveBar } from "@/components/SaveBar";
import { FormSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input, Textarea } from "@/components/ui/Input";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { SwitchRow } from "@/components/ui/Switch";
import { cn } from "@/lib/cn";
import { listItemMotion } from "@/lib/motion";
import { applyPatch } from "@/lib/patch";
import { useFileForm } from "@/lib/useFileForm";
import { useRowKeys } from "@/lib/useRowKeys";

function SocialGlyph({ icon, className }: { icon: SocialIcon; className?: string }) {
  const spec = SOCIAL_ICON_SPECS[icon];
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      fill={spec.kind === "fill" ? "currentColor" : "none"}
      stroke={spec.kind === "stroke" ? "currentColor" : "none"}
      strokeWidth={spec.kind === "stroke" ? 2 : undefined}
      strokeLinecap={spec.kind === "stroke" ? "round" : undefined}
      strokeLinejoin={spec.kind === "stroke" ? "round" : undefined}
    >
      {spec.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

function SocialIconPicker({
  value,
  onChange,
}: {
  value: SocialIcon;
  onChange: (icon: SocialIcon) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`图标：${SOCIAL_ICON_SPECS[value].name}`}
          aria-label={`选择图标，当前为 ${SOCIAL_ICON_SPECS[value].name}`}
          className="inline-flex size-control shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-canvas text-fg-muted transition-[border-color,color,box-shadow] duration-150 outline-none hover:border-border-strong hover:text-fg focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <SocialGlyph icon={value} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-1.5">
        <div className="grid grid-cols-3 gap-1">
          {SOCIAL_ICONS.map((icon) => {
            const active = icon === value;
            return (
              <PopoverClose key={icon} asChild>
                <button
                  type="button"
                  onClick={() => onChange(icon)}
                  className={cn(
                    "flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-caption transition-colors outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus-ring",
                    active ? "bg-surface-hover font-medium text-fg" : "text-fg-muted hover:text-fg",
                  )}
                >
                  <SocialGlyph icon={icon} className="size-3.5" />
                  <span className="truncate">{SOCIAL_ICON_SPECS[icon].name}</span>
                </button>
              </PopoverClose>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-5 border-t border-border-subtle pt-8 first:border-t-0 first:pt-0 lg:grid-cols-[15rem_1fr] lg:gap-10">
      <div className="space-y-1">
        <h2 className="text-body font-semibold text-fg">{title}</h2>
        <p className="text-caption leading-relaxed text-fg-muted">{description}</p>
      </div>
      <div className="max-w-reading space-y-4">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const query = useQuery(fileQuery(siteFile));
  return (
    <PageContainer>
      <PageHeader
        title="站点设置"
        description="配置站点元信息、社交链接、评论系统与加密文章分组。"
      />
      {query.isPending ? (
        <FormSkeleton fields={7} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <SettingsForm loaded={query.data} />
      )}
    </PageContainer>
  );
}

function SettingsForm({ loaded }: { loaded: { data: Site; sha: string | null } }) {
  const file = useFileForm(siteFile, loaded);
  const site = file.data;
  const socialRows = useRowKeys(site.social.length);
  const groupRows = useRowKeys(site.encryptionGroups.length);
  const set = (patch: Partial<Site>) => file.setData((current) => ({ ...current, ...patch }));

  const updateSocial = (index: number, patch: Partial<Site["social"][number]>) =>
    set({
      social: site.social.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    });

  return (
    <>
      <div className="space-y-8">
        <SettingsSection
          title="基本信息"
          description="用于页面标题、SEO 元标签、RSS 订阅源与页脚展示。"
        >
          <Field label="站点名称">
            <Input value={site.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="简介" hint="用于 SEO 描述和社交媒体分享卡片">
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
              <Input
                value={site.timezone}
                className="font-mono"
                onChange={(e) => set({ timezone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="网站地址" hint="用于 canonical、sitemap 和 RSS">
            <Input
              value={site.url}
              className="font-mono"
              onChange={(e) => set({ url: e.target.value })}
            />
          </Field>
        </SettingsSection>

        <SettingsSection
          title="页脚与备案"
          description="展示在阅读端底部版权行下方；留空的行会自动隐藏。"
        >
          <Field
            label="页脚文字"
            hint="支持用 [文字](https://...) 插入超链接，如 Powered by [Astro](https://astro.build)"
          >
            <Input
              value={site.footer}
              placeholder="Powered by [Astro](https://astro.build)"
              onChange={(e) => set({ footer: e.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ICP 备案号（预留）" hint="留空时不显示备案行">
              <Input
                value={site.icp?.text ?? ""}
                placeholder="京ICP备XXXXXXXX号"
                onChange={(e) => {
                  const text = e.target.value;
                  set({
                    icp: text ? (site.icp ? { ...site.icp, text } : { text }) : null,
                  });
                }}
              />
            </Field>
            <Field label="备案链接（可选）" hint="留空默认指向 beian.miit.gov.cn">
              <Input
                value={site.icp?.url ?? ""}
                placeholder="https://beian.miit.gov.cn/"
                disabled={site.icp === null}
                className="font-mono"
                onChange={(e) => {
                  if (!site.icp) return;
                  set({ icp: applyPatch(site.icp, { url: e.target.value || undefined }) });
                }}
              />
            </Field>
          </div>
        </SettingsSection>

        <SettingsSection
          title="社交链接"
          description="显示在阅读端页脚，支持 https:// 网址或 mailto: 邮箱地址。"
        >
          {site.social.length > 0 && (
            <div className="space-y-2.5">
              <AnimatePresence initial={false}>
                {site.social.map((item, index) => (
                  <motion.div
                    key={socialRows.keys[index]}
                    {...listItemMotion}
                    className="flex items-center gap-2"
                  >
                    <SocialIconPicker
                      value={item.icon}
                      onChange={(icon) => updateSocial(index, { icon })}
                    />
                    <Input
                      value={item.label}
                      placeholder="名称，如 GitHub"
                      aria-label="名称"
                      className="max-w-36"
                      onChange={(e) => updateSocial(index, { label: e.target.value })}
                    />
                    <Input
                      value={item.url}
                      placeholder="https://... 或 mailto:..."
                      aria-label="链接地址"
                      className="font-mono"
                      onChange={(e) => {
                        const url = e.target.value;
                        const guessed = item.icon === "link" ? guessSocialIcon(url) : null;
                        updateSocial(index, {
                          url,
                          ...(guessed ? { icon: guessed } : {}),
                          ...(!item.label && guessed
                            ? { label: SOCIAL_ICON_SPECS[guessed].name }
                            : {}),
                        });
                      }}
                    />
                    <IconButton
                      size="sm"
                      label="删除社交链接"
                      icon={<Trash2 />}
                      onClick={() => {
                        socialRows.removed(index);
                        set({ social: site.social.filter((_, i) => i !== index) });
                      }}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<Plus />}
            onClick={() => {
              socialRows.added();
              set({ social: [...site.social, { label: "", url: "", icon: "link" }] });
            }}
          >
            添加社交链接
          </Button>
        </SettingsSection>

        <SettingsSection
          title="评论（Giscus）"
          description="基于 GitHub Discussions 的无广告评论系统，在 giscus.app 获取以下四项参数。"
        >
          <SwitchRow
            label="开启全站评论"
            hint="文章级开关仍可在单篇文章设置中单独关闭"
            checked={site.giscus !== null}
            onCheckedChange={(checked) =>
              set({
                giscus: checked ? { repo: "", repoId: "", category: "", categoryId: "" } : null,
              })
            }
          />
          {site.giscus && (
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              {(["repo", "repoId", "category", "categoryId"] as const).map((key) => (
                <Field key={key} label={key}>
                  <Input
                    value={site.giscus?.[key] ?? ""}
                    className="font-mono"
                    onChange={(e) =>
                      site.giscus && set({ giscus: { ...site.giscus, [key]: e.target.value } })
                    }
                  />
                </Field>
              ))}
            </div>
          )}
        </SettingsSection>

        <SettingsSection
          title="加密分组"
          description="密码不存进仓库，请在 GitHub Secrets 的 ENCRYPTION_GROUPS 中按分组名配置对应密码数组。"
        >
          {site.encryptionGroups.length > 0 && (
            <div className="space-y-2.5">
              <AnimatePresence initial={false}>
                {site.encryptionGroups.map((group, index) => (
                  <motion.div
                    key={groupRows.keys[index]}
                    {...listItemMotion}
                    className="flex items-center gap-2"
                  >
                    <Input
                      value={group.id}
                      placeholder="分组名，如 friends"
                      aria-label="分组名"
                      className="max-w-44 font-mono"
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
                      size="sm"
                      label="删除分组"
                      icon={<Trash2 />}
                      onClick={() => {
                        groupRows.removed(index);
                        set({
                          encryptionGroups: site.encryptionGroups.filter((_, i) => i !== index),
                        });
                      }}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<Plus />}
            onClick={() => {
              groupRows.added();
              set({ encryptionGroups: [...site.encryptionGroups, { id: "", hint: "" }] });
            }}
          >
            添加分组
          </Button>
        </SettingsSection>
      </div>

      <SaveBar
        saving={file.saving}
        dirty={file.dirty}
        message={file.message}
        onSave={file.save}
        onReset={file.reset}
      />
    </>
  );
}
