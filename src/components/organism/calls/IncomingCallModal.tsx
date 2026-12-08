"use client";

import { useRef, useState } from "react";
import { Phone, PhoneOff, Video } from "lucide-react";
import { useCallStore } from "@/store/call-store";
import { acceptCall, declineCall, endCall, fetchLiveKitToken, type CallDoc } from "@/lib/calls";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { CallAvatar } from "./CallAvatar";
import styles from "./calls.module.css";

export default function IncomingCallModal() {
    const call = useCallStore((state) => state.incomingCall);
    const active = useCallStore((state) => !!state.activeCall);
    return call && !active ? <IncomingCall key={call.id} call={call} /> : null;
}

function IncomingCall({ call }: { call: CallDoc }) {
    const { firebaseUser } = useCurrentUser();
    const responding = useRef(false);
    const [action, setAction] = useState<"accept" | "decline" | null>(null);
    const [error, setError] = useState("");
    const isVideo = call.type === "video";
    const Icon = isVideo ? Video : Phone;
    const name = call.callerName || "Unknown";

    const respond = async (choice: "accept" | "decline") => {
        if (responding.current || (choice === "accept" && !firebaseUser)) return;
        responding.current = true;
        setAction(choice);
        setError("");
        try {
            if (choice === "accept" && firebaseUser) {
                const token = await fetchLiveKitToken(call.id, call.roomName, call.calleeName || firebaseUser.displayName || "User");
                const current = useCallStore.getState();
                if (current.activeCall || current.incomingCall?.id !== call.id) return;
                if (await acceptCall(call.id)) {
                    if (useCallStore.getState().activeCall) {
                        await endCall(call.id);
                    } else {
                        useCallStore.setState({
                            activeCall: { ...call, status: "accepted" },
                            livekitToken: token,
                            myUid: firebaseUser.uid,
                        });
                    }
                }
            } else {
                await declineCall(call.id);
            }
            if (useCallStore.getState().incomingCall?.id === call.id) {
                useCallStore.getState().setIncomingCall(null);
            }
        } catch (reason) {
            console.error("Couldn’t respond to call:", reason);
            setError(choice === "accept" ? "Couldn’t connect. Try accepting again." : "Couldn’t decline. Try again.");
        } finally {
            responding.current = false;
            setAction(null);
        }
    };

    return (
        <div className={styles.overlay}>
            <section className={styles.panel} data-layout="compact" role="dialog" aria-modal="true" aria-labelledby="incoming-call-name">
                <header className={styles.header}>
                    <div className={styles.callType}><Icon size={14} aria-hidden="true" /> Incoming {isVideo ? "video" : "voice"} call</div>
                </header>
                <div className={styles.identity}>
                    <CallAvatar name={name} url={call.callerAvatar} ringing={!action} />
                    <div className={styles.identityText}>
                        <h2 id="incoming-call-name" title={name}>{name}</h2>
                        {action && <div className={styles.status} role="status">{action === "accept" ? "Connecting…" : "Declining…"}</div>}
                    </div>
                </div>
                {error && <div className={styles.notices}><span role="alert">{error}</span></div>}
                <div className={styles.controls}>
                    <button type="button" className={styles.control} data-danger="true" aria-label="Decline" title="Decline" onClick={() => void respond("decline")} disabled={!!action}>
                        <PhoneOff size={18} />
                    </button>
                    <button type="button" className={styles.control} data-accept="true" aria-label="Accept" title="Accept"
                        onClick={() => void respond("accept")} disabled={!!action || !firebaseUser}>
                        <Icon size={18} />
                    </button>
                </div>
            </section>
        </div>
    );
}
