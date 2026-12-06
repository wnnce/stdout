/**
 * Object storage for uploaded images: any S3-compatible service (AWS, MinIO, R2, ...), addressed
 * path-style. The studio PUTs objects itself, so the bucket needs no CORS rules.
 */
import { AwsClient } from "aws4fetch";

export const MEDIA_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;

export type MediaType = keyof typeof MEDIA_TYPES;

export interface MediaStorage {
  put(key: string, bytes: Uint8Array<ArrayBuffer>, type: MediaType): Promise<string>;
}

/** Where uploaded objects go. */
export interface S3Config {
  /** The service's endpoint, e.g. https://s3.us-east-1.amazonaws.com */
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** Public base URL of the bucket's objects, e.g. https://img.example.com */
  readonly publicUrl: string;
}

/** A bucket on an S3-compatible service. */
export class S3Storage implements MediaStorage {
  private readonly client: AwsClient;

  constructor(
    private readonly config: S3Config,
    // A wrapper, not `fetch` itself: Workers refuse `fetch` called as a method of another object.
    private readonly fetcher: (request: Request) => Promise<Response> = (request) => fetch(request),
  ) {
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: config.region,
      service: "s3",
    });
  }

  objectUrl(key: string): string {
    const base = this.config.endpoint.replace(/\/+$/, "");
    return `${base}/${this.config.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  async put(key: string, bytes: Uint8Array<ArrayBuffer>, type: MediaType): Promise<string> {
    const request = await this.client.sign(this.objectUrl(key), {
      method: "PUT",
      body: bytes,
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
    const response = await this.fetcher(request);
    if (!response.ok) {
      throw new Error(
        `S3 upload failed: ${response.status} ${(await response.text()).slice(0, 200)}`,
      );
    }
    return `${this.config.publicUrl.replace(/\/+$/, "")}/${key}`;
  }
}
