import type { ReadableStream as WorkersReadableStream } from "@cloudflare/workers-types";
import type { Attachment as PostalAttachment } from "postal-mime";

export type CfReadableStream = WorkersReadableStream<Uint8Array>;

export type ParsedEmailAttachment = {
  filename: string;
  contentType: string;
  size: number;
  bytes: Uint8Array;
  disposition: PostalAttachment["disposition"];
  contentId: string | null;
};

export type PostalAttachmentContent = PostalAttachment["content"];
export type PostalAttachmentEncoding = PostalAttachment["encoding"];
