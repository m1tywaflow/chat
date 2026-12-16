export type ChannelPostMedia = { width: number; height: number };

export function computePostPreview(text?: string | null, imageUrl?: string | null) {
  if (text && text.trim()) return text.slice(0, 80);
  if (imageUrl) return "📷 Photo";
  return "";
}

export function buildChannelPost<T>(
  authorId: string,
  text: string,
  imageUrl: string | null | undefined,
  media: ChannelPostMedia | null | undefined,
  createdAt: T,
) {
  return {
    authorId,
    text: text || "",
    imageUrl: imageUrl || null,
    ...(imageUrl && media ? { imageWidth: media.width, imageHeight: media.height } : {}),
    createdAt,
    reactions: {},
    commentCount: 0,
    views: 0,
  };
}
