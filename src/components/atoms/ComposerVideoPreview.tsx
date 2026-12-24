"use client";

import { useEffect, useState, type ComponentPropsWithoutRef } from "react";
import { preloadChatVideo } from "@/lib/prepareChatAttachment";

type Props = ComponentPropsWithoutRef<"video"> & { file: File | null };
// Remounting a preview should reuse its native job while the file remains attached.
const posters = new WeakMap<File, Promise<Blob | null>>();

function requestPoster(file: File) {
  const pending = posters.get(file);
  if (pending) return pending;

  const prepare = window.electronAPI?.prepareChatVideo;
  if (!prepare) return null;
  const request = prepare(file, "poster")
    .then(result => result && new Blob([result.data], { type: result.type }))
    .catch(() => null)
    .then(blob => {
      if (!blob) posters.delete(file);
      return blob;
    });
  posters.set(file, request);
  return request;
}

export default function ComposerVideoPreview({ file, ...props }: Props) {
  const [poster, setPoster] = useState<{ file: File; url: string }>();

  useEffect(() => {
    if (!file) return;
    const releasePreparation = preloadChatVideo(file);
    const request = requestPoster(file);
    if (!request) return releasePreparation;
    let disposed = false;
    let url: string | undefined;
    request.then(blob => {
      if (disposed || !blob) return;
      url = URL.createObjectURL(blob);
      setPoster({ file, url });
    });
    return () => {
      releasePreparation?.();
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  return <video {...props} poster={poster?.file === file ? poster?.url : undefined} />;
}
