/**
 * What is published: summaries of the post and note files in the content store, each with the
 * posts it references. Read through the `ContentIndex`, so each file version is loaded once.
 */
import { NOTES_DIR, noteSchema, POSTS_DIR, postSchema } from "@blog/content";
import { postRefs } from "@blog/document/refs";
import { plainText } from "@blog/document/text";
import type { ContentIndex } from "../platform/content/content-index";
import type { ContentStore, StoredFile } from "../platform/content/types";

/** A published post as listings and references need it. */
export interface PublishedPost {
  readonly id: string;
  readonly slug: string;
  /** Slugs it was published under before. */
  readonly aliases: readonly string[];
  readonly title: string;
  readonly publishedAt: string;
  readonly updatedAt: string;
  readonly pinned: boolean;
  readonly encrypted: boolean;
  readonly tags: readonly string[];
  readonly category: string | null;
  readonly series: string | null;
  /** Ids of the posts it references. */
  readonly refs: readonly string[];
}

/** A note as listings and references need it: its text cut short, not the document. */
export interface PublishedNote {
  readonly id: string;
  readonly createdAt: string;
  readonly tags: readonly string[];
  readonly excerpt: string;
  readonly images: number;
  readonly refs: readonly string[];
}

const EXCERPT_LENGTH = 280;

export interface ContentCatalogDeps {
  readonly store: Pick<ContentStore, "list">;
  readonly index: ContentIndex;
}

export class ContentCatalog {
  constructor(private readonly deps: ContentCatalogDeps) {}

  /** Every published post, in file order. */
  async posts(): Promise<PublishedPost[]> {
    const files = await this.deps.store.list(POSTS_DIR);
    await this.deps.index.prune(POSTS_DIR, files);
    return this.deps.index.summaries(files, summarizePost);
  }

  /** The note files, for listings that read them month by month. */
  async noteFiles(): Promise<StoredFile[]> {
    const files = await this.deps.store.list(NOTES_DIR);
    await this.deps.index.prune(NOTES_DIR, files);
    return files;
  }

  /** Summaries of some note files (from `noteFiles`), in the order given. */
  noteSummaries(files: readonly StoredFile[]): Promise<PublishedNote[]> {
    return this.deps.index.summaries(files, summarizeNote);
  }

  /** Every published note. */
  async notes(): Promise<PublishedNote[]> {
    return this.noteSummaries(await this.noteFiles());
  }
}

function summarizePost(raw: unknown): PublishedPost | null {
  const parsed = postSchema.safeParse(raw);
  if (!parsed.success) return null;
  const post = parsed.data;
  return {
    id: post.id,
    slug: post.slug,
    aliases: post.aliases,
    title: post.title,
    publishedAt: post.publishedAt,
    updatedAt: post.updatedAt,
    pinned: post.pinned,
    encrypted: post.encryption !== null,
    tags: post.tags,
    category: post.category,
    series: post.series,
    refs: postRefs(post.doc),
  };
}

function summarizeNote(raw: unknown): PublishedNote | null {
  const parsed = noteSchema.safeParse(raw);
  if (!parsed.success) return null;
  const note = parsed.data;
  const text = plainText(note.doc)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return {
    id: note.id,
    createdAt: note.createdAt,
    tags: note.tags,
    excerpt: text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH)}…` : text,
    images: JSON.stringify(note.doc).match(/"type":"image"/g)?.length ?? 0,
    refs: postRefs(note.doc),
  };
}
