import type { PostStatus } from "@/api/types";
import { Badge } from "@/components/ui/Badge";

const POST_STATUS: Record<PostStatus, { label: string; tone: "neutral" | "success" | "warning" }> =
  {
    draft: { label: "草稿", tone: "neutral" },
    published: { label: "已发布", tone: "success" },
    changed: { label: "有未发布修改", tone: "warning" },
  };

export function PostStatusBadge({ status }: { status: PostStatus }) {
  return (
    <Badge dot tone={POST_STATUS[status].tone}>
      {POST_STATUS[status].label}
    </Badge>
  );
}
