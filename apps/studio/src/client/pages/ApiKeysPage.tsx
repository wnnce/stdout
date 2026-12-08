import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Plus, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { apiKeysQuery, keys } from "@/api/queries";
import type { AccessLevel, ApiKey } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { Field } from "@/components/Field";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { ListSkeleton } from "@/components/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { Button, type ButtonProps } from "@/components/ui/Button";
import { confirm } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";

const DESCRIPTION =
  "给脚本和 agent 调用 studio 的 REST API 与 MCP。每个 key 有自己的权限和有效期。";

const ACCESS: Record<
  AccessLevel,
  { label: string; hint: string; tone: "neutral" | "info" | "warning" }
> = {
  read: { label: "只读", hint: "只能读取文章、随记和设置", tone: "neutral" },
  write: { label: "写草稿", hint: "还能新建文章、修改草稿、上传图片，但不能发布", tone: "info" },
  publish: { label: "发布", hint: "还能发布、撤回、删除，以及修改随记和站点设置", tone: "warning" },
};

const DAY_MS = 24 * 60 * 60 * 1000;
const COPIED_RESET_MS = 1800;

const EXPIRY_OPTIONS = [
  { value: "7", label: "7 天" },
  { value: "30", label: "30 天" },
  { value: "90", label: "90 天" },
  { value: "365", label: "1 年" },
  { value: "never", label: "永不过期" },
  { value: "custom", label: "自定义日期" },
] as const;
type Expiry = (typeof EXPIRY_OPTIONS)[number]["value"];

const MCP_TABS = [
  { value: "claude-code", label: "Claude Code" },
  { value: "codex", label: "Codex" },
  { value: "json", label: "JSON 配置" },
] as const;
type McpTab = (typeof MCP_TABS)[number]["value"];

/** Local calendar date (`YYYY-MM-DD`) for the date input's minimum. */
function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The `expiresAt` to send: null never expires; a date expires at the end of that local day. */
function expiresAt(choice: Expiry, customDate: string): string | null {
  if (choice === "never") return null;
  if (choice === "custom") return new Date(`${customDate}T23:59:59`).toISOString();
  return new Date(Date.now() + Number(choice) * DAY_MS).toISOString();
}

function Section({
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
      <div className="max-w-reading min-w-0 space-y-5">{children}</div>
    </section>
  );
}

export function ApiKeysPage() {
  const query = useQuery(apiKeysQuery);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ name: string; secret: string } | null>(null);

  return (
    <PageContainer>
      <PageHeader
        title="API Key"
        description={DESCRIPTION}
        actions={
          <Button
            variant="primary"
            icon={<Plus />}
            aria-expanded={creating}
            onClick={() => setCreating((open) => !open)}
          >
            新建 API Key
          </Button>
        }
      />

      <div className="space-y-10">
        <Section title="密钥" description="只保存哈希，创建时完整显示一次；撤销后立即失效。">
          <AnimatePresence initial={false}>
            {creating && (
              <motion.div key="create-key-form" {...listItemMotion}>
                <CreateKeyForm
                  onCancel={() => setCreating(false)}
                  onCreated={(next) => {
                    setCreated(next);
                    setCreating(false);
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {created && (
              <motion.div key={created.secret} {...listItemMotion}>
                <NewSecret {...created} onDismiss={() => setCreated(null)} />
              </motion.div>
            )}
          </AnimatePresence>

          {query.isPending ? (
            <ListSkeleton rows={3} className="[&>*]:h-16" />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : (
            <KeyList keys={query.data.keys} />
          )}
        </Section>

        <Section
          title="MCP 接入"
          description="agent 用 API Key 通过 Streamable HTTP 连接。能看到的工具取决于 key 的权限：只读、写草稿或发布。"
        >
          <McpGuide secret={created?.secret ?? null} />
        </Section>
      </div>
    </PageContainer>
  );
}

function CreateKeyForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (created: { name: string; secret: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<AccessLevel>("write");
  const [expiry, setExpiry] = useState<Expiry>("90");
  const [customDate, setCustomDate] = useState("");
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/api-keys", {
          body: { name, access, expiresAt: expiresAt(expiry, customDate) },
        }),
      ),
    onSuccess: ({ key, secret }) => {
      onCreated({ name: key.name, secret });
      void queryClient.invalidateQueries({ queryKey: keys.apiKeys });
    },
    onError: (error) => notify.error(errorMessage(error)),
  });
  const ready = name.trim() !== "" && (expiry !== "custom" || customDate !== "");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ready || create.isPending) return;
    create.mutate();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-border-subtle bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-small font-semibold text-fg">新建 API Key</h3>
        <IconButton size="sm" label="取消新建" icon={<X />} onClick={onCancel} />
      </div>

      <Field label="名称">
        <Input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="用在哪里，比如 Claude Code"
          maxLength={60}
        />
      </Field>

      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="权限" hint={ACCESS[access].hint}>
          <Select
            value={access}
            onValueChange={(value) => {
              if (value === "read" || value === "write" || value === "publish") setAccess(value);
            }}
            options={(["read", "write", "publish"] as const).map((level) => ({
              value: level,
              label: ACCESS[level].label,
            }))}
            aria-label="权限"
          />
        </Field>
        <Field label="有效期">
          <Select
            value={expiry}
            onValueChange={(value) => {
              const option = EXPIRY_OPTIONS.find((item) => item.value === value);
              if (option) setExpiry(option.value);
            }}
            options={EXPIRY_OPTIONS}
            aria-label="有效期"
          />
        </Field>
      </div>

      {expiry === "custom" && (
        <Field label="过期日期">
          <Input
            type="date"
            min={localToday()}
            value={customDate}
            onChange={(event) => setCustomDate(event.target.value)}
            aria-label="过期日期"
          />
        </Field>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={create.isPending}
          disabled={!ready}
        >
          创建
        </Button>
      </div>
    </form>
  );
}

function CopyButton({
  text,
  label = "复制",
  variant = "secondary",
  size = "sm",
}: {
  text: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
}) {
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const copied = copiedText === text;

  useEffect(() => {
    if (copiedText === null) return;
    const timer = setTimeout(() => setCopiedText(null), COPIED_RESET_MS);
    return () => clearTimeout(timer);
  }, [copiedText]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
    } catch {
      notify.error("复制失败，请手动选中复制");
    }
  }

  return (
    <Button
      size={size}
      variant={variant}
      icon={copied ? <Check /> : <Copy />}
      onClick={() => void copy()}
    >
      {copied ? "已复制" : label}
    </Button>
  );
}

/** How to connect an MCP client, with the key just created when there is one. */
function McpGuide({ secret }: { secret: string | null }) {
  const [tab, setTab] = useState<McpTab>("claude-code");
  const url = `${window.location.origin}/api/mcp`;
  const key = secret ?? "<API Key>";
  const snippets: Record<McpTab, string> = {
    "claude-code": `claude mcp add --transport http stdout ${url} --header "Authorization: Bearer ${key}"`,
    // `codex mcp add` takes the key only from an environment variable.
    codex: `export STDOUT_API_KEY=${key}\ncodex mcp add stdout --url ${url} --bearer-token-env-var STDOUT_API_KEY`,
    // Claude Code refuses an .mcp.json entry without a type.
    json: JSON.stringify(
      {
        mcpServers: { stdout: { type: "http", url, headers: { Authorization: `Bearer ${key}` } } },
      },
      null,
      2,
    ),
  };
  const snippet = snippets[tab];

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <span className="block text-caption font-medium text-fg-muted">端点地址</span>
        <div className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-surface px-3 py-1.5">
          <code className="min-w-0 truncate font-mono text-caption text-fg select-all">{url}</code>
          <CopyButton text={url} size="xs" variant="ghost" />
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-4 border-b border-border-subtle">
          <div role="tablist" aria-label="MCP 客户端配置" className="flex items-center gap-5">
            {MCP_TABS.map((item) => {
              const active = tab === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.value)}
                  className={cn(
                    "relative inline-flex cursor-pointer items-center py-2 text-small whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    active ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
                  )}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="mcp-config-tab"
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-fg"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                </button>
              );
            })}
          </div>
          <CopyButton text={snippet} size="xs" variant="ghost" />
        </div>

        <pre className="overflow-x-auto rounded-md border border-border-subtle bg-surface px-3.5 py-3 font-mono text-caption leading-relaxed text-fg">
          {snippet}
        </pre>

        {secret && (
          <p className="text-caption text-fg-faint">已自动填入刚才创建的 key，可直接复制使用。</p>
        )}
      </div>
    </div>
  );
}

/** The key itself, shown once right after it is created. */
function NewSecret({
  name,
  secret,
  onDismiss,
}: {
  name: string;
  secret: string;
  onDismiss: () => void;
}) {
  return (
    <div className="space-y-2.5 rounded-lg border border-warning-line bg-warning-soft p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-small font-semibold text-fg">已创建“{name}”</p>
          <p className="text-caption text-fg-muted">
            这是唯一一次看到完整的 key，关闭后无法再查看。请现在复制并妥善保存。
          </p>
        </div>
        <IconButton size="sm" label="关闭" icon={<X />} onClick={onDismiss} />
      </div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-canvas px-3 py-1.5 font-mono text-small text-fg select-all">
          {secret}
        </code>
        <CopyButton text={secret} />
      </div>
    </div>
  );
}

function KeyList({ keys: items }: { keys: readonly ApiKey[] }) {
  if (items.length === 0) {
    return (
      <p className="border-y border-border-subtle py-12 text-center text-small text-fg-faint">
        还没有 API Key，点右上角创建一个。
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border-subtle border-y border-border-subtle">
      <AnimatePresence initial={false}>
        {items.map((key) => (
          <motion.li
            key={key.id}
            {...listItemMotion}
            className="group flex items-center gap-3 px-2 py-3.5 transition-colors duration-150 hover:bg-surface-hover/55"
          >
            <KeyRow apiKey={key} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

function KeyRow({ apiKey }: { apiKey: ApiKey }) {
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: () =>
      unwrap(api.DELETE("/api/api-keys/{id}", { params: { path: { id: apiKey.id } } })),
    // The row leaves at once (and animates out); a failure brings the list back.
    onMutate: () => {
      queryClient.setQueryData<{ keys: ApiKey[] }>(
        keys.apiKeys,
        (data) => data && { keys: data.keys.filter((item) => item.id !== apiKey.id) },
      );
    },
    onSuccess: () => notify.success(`已撤销“${apiKey.name}”`),
    onError: (error) => notify.error(errorMessage(error)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.apiKeys });
    },
  });

  async function askRevoke() {
    const accepted = await confirm({
      title: `撤销“${apiKey.name}”？`,
      description: "撤销后用这个 key 的脚本和 agent 会立刻失去访问权限，无法恢复。",
      confirmLabel: "撤销",
      tone: "danger",
    });
    if (accepted) revoke.mutate();
  }

  const access = ACCESS[apiKey.access];
  return (
    <>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-body font-medium text-fg">{apiKey.name}</span>
          <Badge tone={access.tone}>{access.label}</Badge>
          {apiKey.expired && (
            <Badge dot tone="danger">
              已过期
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-caption text-fg-faint tabular-nums">
          <span className="font-mono">{apiKey.prefix}…</span>
          <span>创建于 {formatTime(apiKey.createdAt)}</span>
          <span>
            {apiKey.expiresAt
              ? `${apiKey.expired ? "过期于" : "有效至"} ${formatTime(apiKey.expiresAt)}`
              : "永不过期"}
          </span>
          <span>
            {apiKey.lastUsedAt ? `最后使用 ${formatTime(apiKey.lastUsedAt)}` : "从未使用"}
          </span>
        </div>
      </div>
      <IconButton
        size="sm"
        label={`撤销 ${apiKey.name}`}
        icon={<Trash2 />}
        disabled={revoke.isPending}
        onClick={() => void askRevoke()}
        className="opacity-60 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
      />
    </>
  );
}
