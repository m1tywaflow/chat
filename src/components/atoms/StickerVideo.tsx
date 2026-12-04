"use client";

import { useEffect, useRef } from "react";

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

        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                void video.play().catch(() => {});
            } else {
                video.pause();
            }
        });
        observer.observe(video);
        return () => {
            observer.disconnect();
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
