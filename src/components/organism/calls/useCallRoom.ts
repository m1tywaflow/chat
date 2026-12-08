"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ConnectionQuality, ConnectionState, Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";

const microphonePublishOptions = { audioPreset: { maxBitrate: 32_000 }, red: true };
const connectionOrder = [ConnectionQuality.Lost, ConnectionQuality.Poor, ConnectionQuality.Good, ConnectionQuality.Excellent];

function getMediaRoundTripTime(stats: RTCStatsReport | undefined) {
    let selectedPair: RTCIceCandidatePairStats | undefined;
    let nominatedPair: RTCIceCandidatePairStats | undefined;

    stats?.forEach((report) => {
        if (report.type === "transport" && report.selectedCandidatePairId) {
            selectedPair = stats.get(report.selectedCandidatePairId) ?? selectedPair;
        }
        if (report.type === "candidate-pair" && report.nominated && report.state === "succeeded") {
            nominatedPair = report;
        }
    });

    const seconds = (selectedPair ?? nominatedPair)?.currentRoundTripTime;
    return typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null;
}

type MediaElements = {
    localVideo: RefObject<HTMLVideoElement | null>;
    remoteVideo: RefObject<HTMLVideoElement | null>;
    remoteAudio: RefObject<HTMLAudioElement | null>;
    remoteScreen: RefObject<HTMLVideoElement | null>;
    screenAudio: RefObject<HTMLAudioElement | null>;
};

export function useCallRoom({
    token, video, remoteId, attempt, elements, connectedAtRef, onPeerTimeout,
}: {
    token: string | null;
    video: boolean;
    remoteId: string;
    attempt: number;
    elements: MediaElements;
    connectedAtRef: RefObject<number | null>;
    onPeerTimeout: () => void;
}) {
    const { localVideo, remoteVideo, remoteAudio, remoteScreen, screenAudio } = elements;
    const roomRef = useRef<Room | null>(null);
    const watchingRef = useRef(true);
    const preferredMedia = useRef({ mic: true, camera: video });
    const pending = useRef(new Set<"mic" | "camera" | "screen">());
    const [state, setState] = useState<ConnectionState>(ConnectionState.Connecting);
    const [connectedAt, setConnectedAt] = useState<number | null>(null);
    const [remotePresent, setRemotePresent] = useState(false);
    const [remoteMicMuted, setRemoteMicMuted] = useState(false);
    const [remoteCamera, setRemoteCamera] = useState(false);
    const [remoteMic, setRemoteMic] = useState<MediaStreamTrack | null>(null);
    const [speaking, setSpeaking] = useState(false);
    const [quality, setQuality] = useState(ConnectionQuality.Unknown);
    const [audioBlocked, setAudioBlocked] = useState(false);
    const [mediaError, setMediaError] = useState("");
    const [ready, setReady] = useState(false);
    const [micOn, setMicOn] = useState(false);
    const [cameraOn, setCameraOn] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [remoteSharing, setRemoteSharing] = useState(false);
    const [watching, setWatching] = useState(true);
    const [screenHasAudio, setScreenHasAudio] = useState(false);

    useEffect(() => {
        if (!token) return;

        const room = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;
        let disposed = false;
        let peerTimeout: ReturnType<typeof setTimeout> | undefined;
        let hadRemoteShare = false;
        let localCameraTrack: Track | undefined;
        const attachedTracks = new Set<RemoteTrack>();
        const isCurrentRoom = () => !disposed && roomRef.current === room && room.state !== ConnectionState.Disconnected;

        const syncLocalMedia = () => {
            const participant = room.localParticipant;
            setMicOn(participant.isMicrophoneEnabled);
            setCameraOn(participant.isCameraEnabled);
            setSharing(participant.isScreenShareEnabled);

            const camera = participant.getTrackPublication(Track.Source.Camera)?.track;
            if (localCameraTrack !== camera) {
                localCameraTrack?.detach();
                localCameraTrack = camera;
                if (camera && localVideo.current) camera.attach(localVideo.current);
            }
        };

        const syncPeer = () => {
            const peer = room.remoteParticipants.get(remoteId);
            setRemotePresent(!!peer);
            clearTimeout(peerTimeout);
            if (peer) {
                if (connectedAtRef.current === null) {
                    connectedAtRef.current = Date.now();
                    setConnectedAt(connectedAtRef.current);
                }
            } else if (connectedAtRef.current && room.state === ConnectionState.Connected) {
                // LiveKit also removes participants before emitting Reconnecting on a full restart.
                peerTimeout = setTimeout(() => {
                    if (room.state === ConnectionState.Connected && !room.remoteParticipants.has(remoteId)) {
                        onPeerTimeout();
                    }
                }, 45_000);
            }
        };

        const syncQuality = () => {
            const peer = room.remoteParticipants.get(remoteId);
            const local = room.localParticipant.connectionQuality;
            const remote = peer?.connectionQuality ?? ConnectionQuality.Unknown;
            if (local === ConnectionQuality.Unknown) setQuality(remote);
            else if (remote === ConnectionQuality.Unknown) setQuality(local);
            else setQuality(connectionOrder[Math.min(connectionOrder.indexOf(local), connectionOrder.indexOf(remote))]);
        };

        const syncRemoteMedia = () => {
            const peer = room.remoteParticipants.get(remoteId);
            const microphone = peer?.getTrackPublication(Track.Source.Microphone);
            const camera = peer?.getTrackPublication(Track.Source.Camera);
            const screen = peer?.getTrackPublication(Track.Source.ScreenShare);

            setRemoteMicMuted(!!peer && (!microphone || microphone.isMuted));
            setRemoteMic(microphone && !microphone.isMuted ? microphone.track?.mediaStreamTrack ?? null : null);
            setSpeaking(!!microphone?.track && !microphone.isMuted && !!peer?.isSpeaking);
            setRemoteCamera(!!camera?.track && !camera.isMuted);

            if (screen && !hadRemoteShare) {
                watchingRef.current = true;
                setWatching(true);
            }
            hadRemoteShare = !!screen;
            setRemoteSharing(hadRemoteShare);
            setScreenHasAudio(!!peer?.getTrackPublication(Track.Source.ScreenShareAudio)?.track);

            const tracks = new Map<RemoteTrack, HTMLMediaElement>();
            const collect = (track: RemoteTrack | undefined, element: HTMLMediaElement | null) => {
                if (track && element) tracks.set(track, element);
            };
            collect(microphone?.track, remoteAudio.current);
            collect(camera?.track, remoteVideo.current);
            if (watchingRef.current) {
                collect(screen?.track, remoteScreen.current);
                collect(peer?.getTrackPublication(Track.Source.ScreenShareAudio)?.track, screenAudio.current);
            }
            for (const track of attachedTracks) {
                if (!tracks.has(track)) {
                    track.detach();
                    attachedTracks.delete(track);
                }
            }
            for (const [track, element] of tracks) {
                if (!attachedTracks.has(track)) {
                    track.attach(element);
                    attachedTracks.add(track);
                }
            }
        };

        const syncParticipants = () => {
            syncPeer();
            syncRemoteMedia();
            syncQuality();
        };

        const syncSpeaking = () => {
            const peer = room.remoteParticipants.get(remoteId);
            const mic = peer?.getTrackPublication(Track.Source.Microphone);
            setSpeaking(!!mic?.track && !mic.isMuted && !!peer?.isSpeaking);
        };

        room
            .on(RoomEvent.ConnectionStateChanged, (next) => {
                setState(next);
                if (next === ConnectionState.Disconnected) {
                    setReady(false);
                    setAudioBlocked(false);
                }
                syncParticipants();
            })
            .on(RoomEvent.ParticipantConnected, syncParticipants)
            .on(RoomEvent.ParticipantDisconnected, syncParticipants)
            .on(RoomEvent.TrackPublished, syncRemoteMedia)
            .on(RoomEvent.TrackUnpublished, syncRemoteMedia)
            .on(RoomEvent.TrackSubscribed, syncRemoteMedia)
            .on(RoomEvent.TrackUnsubscribed, (track) => {
                attachedTracks.delete(track);
                // The SDK updates publication.track after emitting TrackUnsubscribed.
                queueMicrotask(() => { if (!disposed) syncRemoteMedia(); });
            })
            .on(RoomEvent.TrackMuted, () => { syncLocalMedia(); syncRemoteMedia(); })
            .on(RoomEvent.TrackUnmuted, () => { syncLocalMedia(); syncRemoteMedia(); })
            .on(RoomEvent.LocalTrackPublished, syncLocalMedia)
            .on(RoomEvent.LocalTrackUnpublished, syncLocalMedia)
            .on(RoomEvent.ActiveSpeakersChanged, syncSpeaking)
            .on(RoomEvent.ConnectionQualityChanged, syncQuality)
            .on(RoomEvent.AudioPlaybackStatusChanged, (allowed) => setAudioBlocked(!allowed));

        const connect = async () => {
            setMediaError("");
            setReady(false);
            setState(ConnectionState.Connecting);
            try {
                const url = process.env.NEXT_PUBLIC_LIVEKIT_URL;
                if (!url) throw new Error("Missing LiveKit URL");
                await room.connect(url, token, { maxRetries: 2 });
                if (disposed || roomRef.current !== room) return;
                syncParticipants();
            } catch (error) {
                if (disposed || roomRef.current !== room) return;
                console.error("Call connection error:", error);
                setState(ConnectionState.Disconnected);
                return;
            }

            // Prompt for each device separately so the call can continue when camera capture fails.
            const failed: string[] = [];
            try {
                if (preferredMedia.current.mic) {
                    await room.localParticipant.setMicrophoneEnabled(true, undefined, microphonePublishOptions);
                }
            } catch {
                failed.push("microphone");
            }
            if (!isCurrentRoom()) return;
            if (preferredMedia.current.camera) {
                try {
                    await room.localParticipant.setCameraEnabled(true);
                } catch {
                    failed.push("camera");
                }
            }
            if (!isCurrentRoom()) return;
            syncLocalMedia();
            if (failed.length) setMediaError(`Couldn’t turn on the ${failed.join(" or ")}. Check your device permissions.`);
            setReady(true);
        };

        void connect();

        return () => {
            disposed = true;
            clearTimeout(peerTimeout);
            room.removeAllListeners();
            for (const track of attachedTracks) track.detach();
            localCameraTrack?.detach();
            if (roomRef.current === room) roomRef.current = null;
            void room.disconnect().catch(() => undefined);
        };
    }, [attempt, connectedAtRef, localVideo, onPeerTimeout, remoteAudio, remoteId, remoteScreen, remoteVideo, screenAudio, token, video]);

    const toggleMedia = async (device: "mic" | "camera" | "screen") => {
        const room = roomRef.current;
        if (!ready || !room || room.state !== ConnectionState.Connected || pending.current.has(device)) return;
        pending.current.add(device);
        setMediaError("");
        const participant = room.localParticipant;
        try {
            if (device === "mic") {
                const enable = !participant.isMicrophoneEnabled;
                await participant.setMicrophoneEnabled(enable, undefined, microphonePublishOptions);
                preferredMedia.current.mic = enable;
            } else if (device === "camera") {
                const enable = !participant.isCameraEnabled;
                await participant.setCameraEnabled(enable);
                preferredMedia.current.camera = enable;
            } else {
                await participant.setScreenShareEnabled(!participant.isScreenShareEnabled, { audio: true });
            }
        } catch (error) {
            if (roomRef.current === room && !(device === "screen" && error instanceof Error && error.name === "NotAllowedError")) {
                const label = device === "mic" ? "microphone" : device === "screen" ? "screen sharing" : "camera";
                setMediaError(`Couldn’t change ${label}. Check your device permissions.`);
            }
        } finally {
            pending.current.delete(device);
        }
    };

    const getNetworkRtt = useCallback(async () => {
        const room = roomRef.current;
        if (!room || room.state !== ConnectionState.Connected) return null;

        const peer = room.remoteParticipants.get(remoteId);
        const tracks = [
            peer?.getTrackPublication(Track.Source.Microphone)?.track,
            room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track,
            peer?.getTrackPublication(Track.Source.Camera)?.track,
            room.localParticipant.getTrackPublication(Track.Source.Camera)?.track,
            peer?.getTrackPublication(Track.Source.ScreenShare)?.track,
            room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track,
        ];
        for (const track of tracks) {
            if (!track) continue;
            const rtt = getMediaRoundTripTime(await track.getRTCStatsReport().catch(() => undefined));
            if (rtt !== null) return rtt;
        }
        return null;
    }, [remoteId]);

    const watchScreen = (watch: boolean) => {
        watchingRef.current = watch;
        setWatching(watch);
        const peer = roomRef.current?.remoteParticipants.get(remoteId);
        peer?.getTrackPublication(Track.Source.ScreenShare)?.setSubscribed(watch);
        peer?.getTrackPublication(Track.Source.ScreenShareAudio)?.setSubscribed(watch);
    };

    return {
        state, connectedAt, remotePresent, remoteMicMuted, remoteCamera,
        remoteMic, speaking, quality, audioBlocked, mediaError, ready, micOn, cameraOn,
        sharing, remoteSharing, watching, screenHasAudio, toggleMedia, watchScreen, getNetworkRtt,
        startAudio: () => void roomRef.current?.startAudio().catch(() => undefined),
    };
}
