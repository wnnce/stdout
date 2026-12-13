import { SLUG_PATTERN } from "@blog/content/schema";
import { useState } from "react";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

/** Name and URL name of a category, for a new one or an edit; shown in a popover. */
export function CategoryForm({
  title,
  initial,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: { readonly name: string; readonly slug: string };
  onSubmit: (value: { name: string; slug: string }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const slugInvalid = !SLUG_PATTERN.test(slug);
  const ready = name.trim() !== "" && !slugInvalid;

  return (
    <form
      className="w-64 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSubmit({ name: name.trim(), slug });
      }}
    >
      <p className="text-small font-medium text-fg">{title}</p>
      <Field label="名称">
        <Input
          value={name}
          maxLength={40}
          autoFocus
          placeholder="比如：后端"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field
        label="链接名"
        hint={`/categories/${slug || "…"}`}
        error={slug && slugInvalid ? "只能用小写字母、数字和单个连字符" : undefined}
      >
        <Input
          value={slug}
          aria-invalid={slugInvalid}
          className="font-mono"
          onChange={(event) => setSlug(event.target.value.trim().toLowerCase())}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          取消
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={!ready}>
          保存
        </Button>
      </div>
    </form>
  );
}
