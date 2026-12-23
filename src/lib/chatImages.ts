import { supabase } from "@/integrations/supabase/client";

export const CHAT_IMAGE_BUCKET = "chat-images";

/** Marker embedded in message content that points at a stored image. */
export const imageMarker = (path: string) => `[[image:${path}]]`;

export const IMAGE_MARKER_REGEX = /\[\[image:([^\]]+)\]\]/g;

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const removeChatImageObjects = async (contents: string[], userId: string): Promise<boolean> => {
  const paths = new Set<string>();
  const marker = /\[\[image:([^\]]+)\]\]/g;

  for (const content of contents) {
    let match: RegExpExecArray | null;
    while ((match = marker.exec(content)) !== null) {
      const path = match[1]?.trim();
      if (path?.startsWith(`${userId}/`)) paths.add(path);
    }
    marker.lastIndex = 0;
  }

  const uniquePaths = [...paths];
  const orphanedPaths: string[] = [];

  for (const path of uniquePaths) {
    const { data: references, error: referenceError } = await supabase
      .from("messages")
      .select("id")
      .ilike("content", `%[[image:${path}]]%")
      .limit(1);

    if (referenceError) {
      console.error("Could not check remaining chat image references:", referenceError.message);
      return false;
    }
    if (!references?.length) orphanedPaths.push(path);
  }

  for (let start = 0; start < orphanedPaths.length; start += 100) {
    const { error } = await supabase.storage
      .from(CHAT_IMAGE_BUCKET)
      .remove(orphanedPaths.slice(start, start + 100));
    if (error) {
      console.error("Chat image cleanup failed:", error.message);
      return false;
    }
  }

  return true;
};

export const uploadChatImage = async (file: File, userId: string): Promise<string | null> => {
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${userId}/upload-${crypto.randomUUID()}.${ext || "png"}`;
  const { error } = await supabase.storage
    .from(CHAT_IMAGE_BUCKET)
    .upload(path, file, { contentType: file.type || "image/png" });
  if (error) {
    console.error("Image upload failed:", error.message);
    return null;
  }
  return path;
};

export const getChatImageUrl = async (path: string): Promise<string | null> => {
  const { data, error } = await supabase.storage
    .from(CHAT_IMAGE_BUCKET)
    .createSignedUrl(path, 60 * 60);
  if (error) {
    console.error("Signed URL failed:", error.message);
    return null;
  }
  return data?.signedUrl ?? null;
};
