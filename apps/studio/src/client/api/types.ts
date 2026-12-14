/** Names for the API's shapes, all generated from the server's contracts. */
import type { components } from "./schema.gen";

type Schemas = components["schemas"];

export type PostDraft = Schemas["PostDraft"];
/** A draft's fields beside its document: the document lives in the editor while editing. */
export type PostFields = Omit<PostDraft, "doc">;
export type PostDetail = Schemas["PostDetail"];
export type PostSummary = Schemas["PostSummary"];
export type PostStatus = PostSummary["status"];
export type TagCount = Schemas["TagCount"];
export type Revision = Schemas["Revision"];
export type Note = Schemas["Note"];
export type NoteSummary = Schemas["NoteSummary"];
export type AboutPage = Schemas["AboutPage"];
export type Preview = Schemas["Preview"];
export type StudioStatus = Schemas["StudioStatus"];
export type UploadedMedia = Schemas["UploadedMedia"];
export type Site = Schemas["Site"];
export type Links = Schemas["Links"];
export type Notices = Schemas["Notices"];
export type SeriesList = Schemas["SeriesList"];
export type Category = Schemas["Category"];
export type CategoryOverview = Schemas["CategoryOverview"];
export type OrganizeOperation = Schemas["OrganizeOperation"];
export type OrganizeResult = Schemas["OrganizeResult"];
export type ReferableItem = Schemas["ReferableItem"];
export type ResolvedReference = Schemas["ResolvedReference"];
export type Backlink = Schemas["Backlink"];
export type AuthSession = Schemas["AuthSession"];
export type ApiKey = Schemas["ApiKey"];
export type AccessLevel = ApiKey["access"];
