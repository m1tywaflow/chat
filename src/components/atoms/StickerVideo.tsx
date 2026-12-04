"use client";

import { useEffect, useRef } from "react";

let playbackObserver: IntersectionObserver | undefined;

function observePlayback() {
    playbackObserver ??= new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
            const video = target as HTMLVideoElement;
            if (!video.isConnected) continue;
            if (isIntersecting) {
                void video.play().catch(() => {});
            } else {
                video.pause();
            }
        }
    });
    return playbackObserver;
}

export default function StickerVideo({
    src,
    label,
    className,
}: {
    src: string;
    label?: string;
    className: string;
}) {
    const videoRef = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const observer = observePlayback();
        observer.observe(video);
        return () => {
            observer.unobserve(video);
            video.pause();
        };
    }, [src]);

    return (
        <video
            ref={videoRef}
            src={src}
            loop
            muted
            playsInline
            preload="none"
            className={className}
            aria-label={label}
            aria-hidden={label ? undefined : true}
        />
    );
}
