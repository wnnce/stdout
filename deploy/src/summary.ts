/**
 * The run's summary (`$GITHUB_STEP_SUMMARY`), the action's main interface with the author: what
 * was deployed where, what is not enabled and exactly what to set to enable it. Chinese, like
 * every message the author reads.
 */
import { callbackUrl, MEDIA_SECRETS, MEDIA_VARS, type Plan } from "./plan";

export interface Outcome {
  readonly dryRun: boolean;
  /** Set once the deploy step ran; absent in the plan step's summary. */
  readonly deployed?: { readonly site: boolean; readonly studio: boolean };
  /** Null: not checked (no studio, or a dry run). */
  readonly tokenReaches?: boolean | null;
}

const list = (names: readonly string[]) => names.map((name) => `\`${name}\``).join("、");

export function summary(plan: Plan, outcome: Outcome): string {
  const lines: string[] = [`## 博客部署${outcome.dryRun ? "（演练，没有真正部署）" : ""}`, ""];

  if (plan.problems.length > 0) {
    lines.push("**没有部署**，先解决这些问题：", "");
    for (const problem of plan.problems) lines.push(`- ${problem}`);
    lines.push(
      "",
      "Secrets 和 Variables 在本仓库的 Settings → Secrets and variables → Actions 里设置。",
    );
    return `${lines.join("\n")}\n`;
  }

  const state = (done: boolean | undefined) => {
    if (done === undefined) return "等待部署";
    if (!done) return "失败";
    return outcome.dryRun ? "已演练" : "已部署";
  };
  lines.push("| 部分 | 状态 | 地址 |", "| --- | --- | --- |");
  lines.push(`| 阅读端 | ${state(outcome.deployed?.site)} | ${plan.site.url} |`);
  if (plan.studio) {
    lines.push(`| studio | ${state(outcome.deployed?.studio)} | ${plan.studio.url} |`);
  } else {
    lines.push(`| studio | 未启用：缺少 ${list(plan.studioMissing)} | |`);
  }
  const media =
    plan.mediaMissing.length === 0 ? "已启用" : `未启用：缺少 ${list(plan.mediaMissing)}`;
  lines.push(`| 图片上传 | ${plan.studio ? media : "随 studio 启用"} | |`);
  lines.push(
    `| 加密文章 | ${plan.encryption ? "已配置密码" : "未配置 `ENCRYPTION_GROUPS`；有加密文章时构建会失败并指出是哪一篇"} | |`,
  );
  lines.push(
    `| 访问统计 | ${plan.analyticsToken ? "已开启（Cloudflare Web Analytics）" : "未开启：在变量里设置 `SITE_ANALYTICS_TOKEN` 即可开启"} | |`,
  );

  if (outcome.tokenReaches === false) {
    lines.push(
      "",
      `> **注意**：\`STUDIO_CONTENT_TOKEN\` 访问不了本仓库，studio 将无法读取和发布。检查它是否过期，以及 fine-grained token 的仓库范围里有没有选中本仓库。`,
    );
  }

  if (!plan.studio) {
    lines.push(
      "",
      "### 启用 studio",
      "",
      `1. 在 GitHub 的 Settings → Developer settings → OAuth Apps 新建一个 OAuth App：Homepage URL 填 \`${plan.studioUrl}\`，Authorization callback URL 填 \`${callbackUrl(plan.studioUrl)}\`。（想用自己的域名，先设置变量 \`STUDIO_DOMAIN\` 再运行一次，这里的地址会跟着变。）`,
      "2. 新建一个 fine-grained token：Repository access 只选本仓库，权限给 Contents 读写和 Actions 只读。",
      `3. 在本仓库加上 Secrets：${list(plan.studioMissing)}（OAuth App 的 Client ID、Client secret，以及上面的 token），然后重新运行这个 workflow。`,
    );
  } else if (outcome.deployed?.studio || outcome.dryRun) {
    lines.push(
      "",
      `studio 的 OAuth App 回调地址应为 \`${plan.studio.callbackUrl}\`，和 OAuth App 里填的不一致时登录会失败。`,
    );
  }

  if (plan.studio && plan.mediaMissing.length > 0) {
    lines.push(
      "",
      "### 启用图片上传（可选）",
      "",
      `任意 S3 兼容的存储桶，对象可以公开读取。变量：${list(MEDIA_VARS)}（可选 \`S3_REGION\`、\`S3_PREFIX\`）；Secrets：${list(MEDIA_SECRETS)}。`,
    );
  }
  return `${lines.join("\n")}\n`;
}
