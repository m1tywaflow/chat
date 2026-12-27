"use client";

import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ConnectionQuality, ConnectionState } from "livekit-client";
import { LogOut, Maximize2, Mic, MicOff, Minimize2, Monitor, MonitorOff, Phone, PhoneOff, Video, VideoOff, Volume2, VolumeX } from "lucide-react";
import { useCallStore } from "@/store/call-store";
import { endCall, subscribeToCall, type CallDoc, type CallStatus } from "@/lib/calls";
import { sendCallLogMessage } from "@/lib/firestore/callLog";
import { CallAvatar } from "./CallAvatar";
import { CallNetwork } from "./CallNetwork";
import { useCallRoom } from "./useCallRoom";
import styles from "./calls.module.css";

const qualityLabel = {
    [ConnectionQuality.Excellent]: "Excellent connection",
    [ConnectionQuality.Good]: "Good connection",
    [ConnectionQuality.Poor]: "Weak connection",
    [ConnectionQuality.Lost]: "Connection interrupted",
    [ConnectionQuality.Unknown]: "Call network",
};

const CallTimer = memo(function CallTimer({ startedAt }: { startedAt: number }) {
    const [elapsed, setElapsed] = useState(() => Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));

    useEffect(() => {
        const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
        update();
        const timer = setInterval(update, 1000);
        return () => clearInterval(timer);
    }, [startedAt]);

    const minutes = Math.floor(elapsed / 60).toString().padStart(2, "0");
    const seconds = (elapsed % 60).toString().padStart(2, "0");
    return <span className={styles.timer}>{minutes}:{seconds}</span>;
});

function CallControl({ label, pressed, disabled, danger, onClick, children }: {
    label: string;
    pressed?: boolean;
    disabled?: boolean;
    danger?: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button type="button" className={styles.control} data-danger={danger} aria-label={label} title={label}
            aria-pressed={pressed} disabled={disabled} onClick={onClick}>
            {children}
        </button>
    );
}

export default function CallWindow() {
    const call = useCallStore((state) => state.activeCall);
    const token = useCallStore((state) => state.livekitToken);
    const myUid = useCallStore((state) => state.myUid);
    if (!call || !myUid) return null;
    return <ActiveCall key={call.id} call={call} token={token} myUid={myUid} />;
}

function ActiveCall({ call, token, myUid }: {
    call: CallDoc;
    token: string | null;
    myUid: string;
}) {
    const { id, chatId, type, callerId, calleeId } = call;
    const outgoing = callerId === myUid;
    const name = (outgoing ? call.calleeName : call.callerName) || "Unknown";
    const avatar = outgoing ? call.calleeAvatar : call.callerAvatar;
    const isVideo = type === "video";
    const CallTypeIcon = isVideo ? Video : Phone;
    const localVideo = useRef<HTMLVideoElement>(null);
    const remoteVideo = useRef<HTMLVideoElement>(null);
    const remoteAudio = useRef<HTMLAudioElement>(null);
    const remoteScreen = useRef<HTMLVideoElement>(null);
    const screenAudio = useRef<HTMLAudioElement>(null);
    const screenBox = useRef<HTMLDivElement>(null);
    const ending = useRef(false);
    const connectedAt = useRef<number | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState(call.status);
    const [fullscreen, setFullscreen] = useState(false);
    const [screenVolume, setScreenVolume] = useState(1);
    const [screenMuted, setScreenMuted] = useState(false);
    const canShare = typeof navigator.mediaDevices?.getDisplayMedia === "function";

    const finish = useCallback((terminalStatus?: CallStatus) => {
        const store = useCallStore.getState();
        if (ending.current || store.activeCall?.id !== id) return;
        ending.current = true;
        store.resetCall();

        if (outgoing && chatId) {
            const startedAt = connectedAt.current;
            void sendCallLogMessage(chatId, id, {
                callerId: myUid,
                callType: type,
                status: startedAt ? "completed" : terminalStatus === "declined" ? "declined" : "cancelled",
                duration: startedAt ? Math.max(0, Math.round((Date.now() - startedAt) / 1000)) : 0,
            }).catch((error) => console.error("Call log error:", error));
        }
        if (!terminalStatus) void endCall(id).catch((error) => console.error("End call error:", error));
    }, [chatId, id, myUid, outgoing, type]);

    const peerTimedOut = useCallback(() => finish(), [finish]);
    const room = useCallRoom({
        token, video: isVideo, remoteId: outgoing ? calleeId : callerId, attempt,
        elements: { localVideo, remoteVideo, remoteAudio, remoteScreen, screenAudio },
        connectedAtRef: connectedAt, onPeerTimeout: peerTimedOut,
    });

    useEffect(() => subscribeToCall(id, (next) => {
        if (!next || next.status === "ended" || next.status === "declined" || next.status === "missed") {
            finish(next?.status ?? "ended");
            return;
        }
        setStatus(next.status);
    }), [finish, id]);

    useEffect(() => {
        const onChange = () => setFullscreen(!!screenBox.current && document.fullscreenElement === screenBox.current);
        document.addEventListener("fullscreenchange", onChange);
        return () => document.removeEventListener("fullscreenchange", onChange);
    }, []);

    const showScreen = room.remoteSharing && room.watching;
    useEffect(() => {
        if (!showScreen && screenBox.current && document.fullscreenElement === screenBox.current) {
            void document.exitFullscreen().catch(() => undefined);
        }
    }, [showScreen]);

    useEffect(() => {
        const player = screenAudio.current;
        if (!player) return;
        player.volume = screenVolume;
        player.muted = screenMuted;
    }, [screenMuted, screenVolume]);

    const toggleFullscreen = () => {
        const box = screenBox.current;
        if (!box) return;
        if (document.fullscreenElement === box) void document.exitFullscreen().catch(() => undefined);
        else if (box.requestFullscreen) void box.requestFullscreen().catch(() => undefined);
    };

    const ready = room.ready && room.state === ConnectionState.Connected;
    const failed = room.state === ConnectionState.Disconnected;
    const reconnecting = room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting;
    const waitingForPeer = !!room.connectedAt && !room.remotePresent;
    const connected = room.state === ConnectionState.Connected && room.remotePresent;
    const ringing = outgoing && status === "ringing" && !room.connectedAt && room.state === ConnectionState.Connected;
    const statusText = failed ? "Connection lost"
        : reconnecting ? "Reconnecting…"
            : connected ? "Connected"
                : waitingForPeer ? "Waiting for reconnection…"
                    : ringing ? "Ringing…" : "Connecting…";
    const quality = qualityLabel[room.quality];
    const weak = room.quality === ConnectionQuality.Poor || room.quality === ConnectionQuality.Lost;
    const showCamera = room.remoteCamera && room.remotePresent;
    const showStage = showCamera || showScreen || (isVideo && room.cameraOn && !!room.connectedAt);
    const compactIdentity = showCamera || showScreen;
    const callLabel = isVideo ? "Video call" : "Voice call";
    const heading = outgoing && room.connectedAt === null ? `Outgoing ${callLabel.toLowerCase()}` : callLabel;

    return (
        <div className={styles.overlay}>
            <section role="dialog" aria-modal="true" aria-labelledby="active-call-name" className={styles.panel}
                data-layout={showStage ? "stage" : "compact"}>
                <audio ref={remoteAudio} autoPlay />
                <audio ref={screenAudio} autoPlay />
                <header className={styles.header}>
                    <div className={styles.callType}><CallTypeIcon size={14} aria-hidden="true" />{heading}</div>
                    {connected && <CallNetwork quality={quality} weak={weak} getRtt={room.getNetworkRtt} />}
                </header>

                <div className={styles.stage}>
                    <video ref={remoteVideo} autoPlay playsInline muted
                        className={showScreen ? styles.remoteThumbnail : styles.remoteVideo}
                        hidden={!showCamera} aria-label={name + "’s camera"} />
                    <div ref={screenBox} className={styles.screen} hidden={!showScreen} onDoubleClick={toggleFullscreen}>
                        <video ref={remoteScreen} autoPlay playsInline muted aria-label={name + "’s shared screen"} />
                        <div className={styles.screenTools} onDoubleClick={(event) => event.stopPropagation()}>
                            <button type="button" onClick={() => room.watchScreen(false)}><LogOut size={15} /> Leave view</button>
                            {room.screenHasAudio && (
                                <>
                                    <button type="button" aria-label="Mute shared screen" aria-pressed={screenMuted || screenVolume === 0}
                                        onClick={() => {
                                            if (screenVolume === 0) setScreenVolume(1);
                                            setScreenMuted(!screenMuted && screenVolume !== 0);
                                        }}>
                                        {screenMuted || screenVolume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                                    </button>
                                    <input type="range" min={0} max={1} step={0.01} aria-label="Shared screen volume"
                                        value={screenMuted ? 0 : screenVolume} onChange={(event) => {
                                            setScreenVolume(Number(event.target.value));
                                            setScreenMuted(false);
                                        }} />
                                </>
                            )}
                            {typeof document !== "undefined" && document.fullscreenEnabled && (
                                <button type="button" aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen}>
                                    {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                                </button>
                            )}
                        </div>
                    </div>
                    <div className={styles.identity} data-compact={compactIdentity}>
                        <CallAvatar name={name} url={avatar} ringing={ringing} microphone={connected ? room.remoteMic : null} speaking={room.speaking} />
                        <div className={styles.identityText}>
                            <h2 id="active-call-name" title={name}>{name}</h2>
                            <div className={styles.status} data-alert={failed || reconnecting || waitingForPeer}>
                                <span role="status" className={connected ? styles.visuallyHidden : undefined}>{statusText}</span>
                                {connected && room.connectedAt !== null && <CallTimer startedAt={room.connectedAt} />}
                                {room.remoteMicMuted && connected && <span className={styles.muted} role="img" title="Microphone off" aria-label="Microphone off"><MicOff size={12} /></span>}
                            </div>
                        </div>
                    </div>
                    <video ref={localVideo} autoPlay playsInline muted hidden={!room.cameraOn || !showStage}
                        className={styles.localVideo} aria-label="Your camera" />
                </div>

                {(failed || room.audioBlocked || room.mediaError || room.sharing || (room.remoteSharing && !room.watching)) && (
                    <div className={styles.notices}>
                        {failed && <button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry connection</button>}
                        {room.audioBlocked && !failed && <button type="button" onClick={room.startAudio}><Volume2 size={15} /> Enable audio</button>}
                        {room.mediaError && !failed && <span role="status">{room.mediaError}</span>}
                        {room.sharing && <span><Monitor size={14} /> You’re sharing your screen</span>}
                        {room.remoteSharing && !room.watching && <button type="button" onClick={() => room.watchScreen(true)}><Monitor size={14} /> Watch shared screen</button>}
                    </div>
                )}

                <footer className={styles.controls}>
                    <CallControl label={room.micOn ? "Mute" : "Unmute"} pressed={!room.micOn} disabled={!ready} onClick={() => void room.toggleMedia("mic")}>
                        {room.micOn ? <Mic size={18} /> : <MicOff size={18} />}
                    </CallControl>
                    {isVideo && (
                        <CallControl label={room.cameraOn ? "Camera off" : "Camera on"} pressed={room.cameraOn} disabled={!ready} onClick={() => void room.toggleMedia("camera")}>
                            {room.cameraOn ? <Video size={18} /> : <VideoOff size={18} />}
                        </CallControl>
                    )}
                    {canShare && room.connectedAt !== null && (
                        <CallControl label={room.sharing ? "Stop sharing" : "Share screen"} pressed={room.sharing} disabled={!ready} onClick={() => void room.toggleMedia("screen")}>
                            {room.sharing ? <MonitorOff size={18} /> : <Monitor size={18} />}
                        </CallControl>
                    )}
                    <CallControl label={outgoing && room.connectedAt === null ? "Cancel call" : "End call"} danger onClick={() => finish()}><PhoneOff size={18} /></CallControl>
                </footer>
            </section>
        </div>
    );
}
