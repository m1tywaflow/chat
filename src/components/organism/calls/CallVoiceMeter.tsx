"use client";

import { memo, useEffect, useRef } from "react";
import styles from "./calls.module.css";

export const CallVoiceMeter = memo(function CallVoiceMeter({
    track,
    speaking,
}: {
    track: MediaStreamTrack | null;
    speaking: boolean;
}) {
    const meterRef = useRef<HTMLSpanElement>(null);

    useEffect(() => {
        const meter = meterRef.current;
        if (!meter || !track || typeof AudioContext === "undefined") return;

        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        let context: AudioContext | undefined;
        let frame = 0;

        const stop = () => {
            cancelAnimationFrame(frame);
            meter.style.removeProperty("--voice-level");
            meter.style.removeProperty("--voice-echo");
            meter.removeAttribute("data-sampling");
            if (context) void context.close().catch(() => undefined);
            context = undefined;
        };

        const start = () => {
            if (document.hidden || reducedMotion.matches || track.readyState !== "live") {
                stop();
                return;
            }
            if (context) return;

            try {
                context = new AudioContext();
                const analyser = context.createAnalyser();
                analyser.fftSize = 512;
                // This branch measures the microphone without routing it to the speakers.
                context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
                const samples = new Float32Array(analyser.fftSize);
                let lastSample = 0;
                const layers = [{ level: 0, release: 140 }, { level: 0, release: 240 }];
                const update = (now: number) => {
                    frame = requestAnimationFrame(update);
                    if (context?.state !== "running" || now - lastSample < 30) return;
                    const elapsed = now - lastSample;
                    lastSample = now;
                    analyser.getFloatTimeDomainData(samples);
                    let energy = 0;
                    for (const sample of samples) energy += sample * sample;
                    const rms = Math.sqrt(energy / samples.length);
                    const target = Math.min(1, Math.log10(1 + Math.max(0, rms - 0.005) * 55));
                    layers.forEach((layer, index) => {
                        const response = target > layer.level ? 48 + index * 36 : layer.release;
                        layer.level += (target - layer.level) * (1 - Math.exp(-elapsed / response));
                        meter.style.setProperty(index === 0 ? "--voice-level" : "--voice-echo", layer.level.toFixed(3));
                    });
                    if (!meter.dataset.sampling) meter.dataset.sampling = "true";
                };
                frame = requestAnimationFrame(update);
                resume();
            } catch {
                stop();
            }
        };

        function resume() {
            if (context?.state === "suspended") void context.resume().catch(() => undefined);
        }

        start();
        document.addEventListener("pointerdown", resume);
        document.addEventListener("keydown", resume);
        document.addEventListener("visibilitychange", start);
        reducedMotion.addEventListener("change", start);
        track.addEventListener("ended", stop);
        return () => {
            document.removeEventListener("visibilitychange", start);
            document.removeEventListener("pointerdown", resume);
            document.removeEventListener("keydown", resume);
            reducedMotion.removeEventListener("change", start);
            track.removeEventListener("ended", stop);
            stop();
        };
    }, [track]);

    return (
        <span ref={meterRef} className={styles.voiceRing} data-speaking={speaking && !!track} aria-hidden="true" />
    );
});
