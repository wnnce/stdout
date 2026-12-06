import { useEffect, useState } from "react";
import { api, unwrap } from "@/api/client";
import type { StudioStatus } from "@/api/types";
import { cn } from "@/lib/cn";

const LABELS: Record<string, { text: string; tone: string }> = {
  queued: { text: "排队构建", tone: "bg-warning-text" },
  running: { text: "正在构建", tone: "bg-warning-text" },
  success: { text: "已上线", tone: "bg-success-text" },
  failure: { text: "构建失败", tone: "bg-danger-text" },
  unknown: { text: "状态未知", tone: "bg-fg-faint" },
};

/** Where content goes and how the last site build went; polls while a build runs. */
export function DeployStatus() {
  const [status, setStatus] = useState<StudioStatus | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const load = async () => {
      const next = await unwrap(api.GET("/api/status")).catch(() => null);
      if (stopped) return;
      setStatus(next);
      const busy =
        next?.deploy && (next.deploy.state === "queued" || next.deploy.state === "running");
      timer = setTimeout(load, busy ? 10_000 : 60_000);
    };
    void load();
    const refresh = () => {
      clearTimeout(timer);
      void load();
    };
    window.addEventListener("studio:published", refresh);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("studio:published", refresh);
    };
  }, []);

  if (!status) return null;
  const deploy = status.deploy ? (LABELS[status.deploy.state] ?? LABELS.unknown) : null;
  return (
    <div className="space-y-1 px-2 text-caption text-fg-faint">
      <p className="truncate" title={status.repo}>
        {status.store === "github" ? `GitHub · ${status.repo}` : "本地目录"}
      </p>
      {deploy && (
        <a
          href={status.deploy?.url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 hover:text-fg"
        >
          <span className={cn("size-1.5 rounded-full", deploy.tone)} />
          {deploy.text}
        </a>
      )}
      {!status.media && <p className="text-warning-text">未配置 S3，不能上传图片</p>}
    </div>
  );
}
