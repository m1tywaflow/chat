"use client";

import { useEffect, useId, useState } from "react";
import { Signal } from "lucide-react";
import styles from "./calls.module.css";

export function CallNetwork({ quality, weak, getRtt }: {
    quality: string;
    weak: boolean;
    getRtt: () => Promise<number | null>;
}) {
    const tooltip = useId();
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [pinned, setPinned] = useState(false);
    const [rtt, setRtt] = useState<number | null>(null);
    const open = hovered || focused || pinned;

    useEffect(() => {
        if (!open) return;
        let disposed = false;
        let timer: ReturnType<typeof setTimeout>;
        async function sample() {
            const value = await getRtt().catch(() => null);
            if (disposed) return;
            setRtt(value);
            timer = setTimeout(sample, 2500);
        }
        void sample();
        return () => { disposed = true; clearTimeout(timer); };
    }, [getRtt, open]);

    return (
        <div className={styles.network} onPointerEnter={(event) => setHovered(event.pointerType === "mouse")}
            onPointerLeave={() => setHovered(false)}>
            <button type="button" className={styles.quality} data-weak={weak} aria-label="Call network"
                aria-describedby={open ? tooltip : undefined} onFocus={(event) => setFocused(event.currentTarget.matches(":focus-visible"))}
                onBlur={() => { setFocused(false); setPinned(false); }} onClick={() => setPinned((value) => !value)}
                onKeyDown={(event) => {
                    if (event.key === "Escape" && open) {
                        setHovered(false);
                        setFocused(false);
                        setPinned(false);
                    }
                }}>
                <Signal size={17} aria-hidden="true" />
            </button>
            {open && <span id={tooltip} role="tooltip" className={styles.networkTooltip}>
                <strong>{quality}</strong>
                <span>{rtt === null ? "Server ping unavailable" : `Server ping · ${rtt} ms`}</span>
            </span>}
        </div>
    );
}
