import Image from "next/image";
import { CallVoiceMeter } from "./CallVoiceMeter";
import styles from "./calls.module.css";

export function CallAvatar({ name, url, ringing = false, microphone = null, speaking = false }: {
    name: string;
    url?: string | null;
    ringing?: boolean;
    microphone?: MediaStreamTrack | null;
    speaking?: boolean;
}) {
    return (
        <div className={styles.avatar} data-ringing={ringing} aria-hidden="true">
            {microphone && <CallVoiceMeter track={microphone} speaking={speaking} />}
            <span>{name[0]?.toUpperCase() ?? "?"}</span>
            {url && <Image src={url} alt="" fill unoptimized onError={(event) => { event.currentTarget.hidden = true; }} />}
        </div>
    );
}
