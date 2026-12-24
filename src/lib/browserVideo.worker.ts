/*! @license Mediabunny (MPL-2.0), source: https://github.com/Vanilagy/mediabunny/tree/v1.66.8 */
import { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, Quality } from "mediabunny";

const MAX_DURATION_SECONDS = 90;
const MAX_VIDEO_BITRATE = 3_500_000;

async function compress(file: File): Promise<ArrayBuffer | null> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4] });
  try {
    const [videoTracks, audioTracks, tracks] = await Promise.all([
      input.getVideoTracks(), input.getAudioTracks(), input.getTracks(),
    ]);
    const [video] = videoTracks;
    const [audio] = audioTracks;
    if (videoTracks.length !== 1 || audioTracks.length > 1 || tracks.length !== 1 + audioTracks.length) return null;

    const [codec, audioCodec, hdr, displayWidth, displayHeight, duration] = await Promise.all([
      video.getCodec(), audio?.getCodec(), video.hasHighDynamicRange(),
      video.getDisplayWidth(), video.getDisplayHeight(), input.computeDuration(),
    ]);
    if (codec !== "avc" || (audio && audioCodec !== "aac") || hdr ||
        !Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION_SECONDS ||
        !Number.isFinite(displayWidth) || !Number.isFinite(displayHeight) || displayWidth < 2 || displayHeight < 2) return null;

    const scale = Math.min(1, 1280 / Math.max(displayWidth, displayHeight), 720 / Math.min(displayWidth, displayHeight));
    const width = Math.floor(displayWidth * scale / 2) * 2;
    const height = Math.floor(displayHeight * scale / 2) * 2;
    if (width < 2 || height < 2) return null;
    const bitrate = Math.max(600_000, Math.round(MAX_VIDEO_BITRATE * width * height / (1280 * 720)));
    if (bitrate > file.size * 8 / duration * 0.8) return null;

    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "all",
      video: {
        codec: "avc", width, height, fit: "contain",
        quality: new Quality({ bitrate, bitrateMode: "variable" }),
        allowTransformationMetadata: false,
      },
    });
    if (!conversion.isValid || conversion.discardedTracks.length) return null;

    await conversion.execute();
    const buffer = target.buffer;
    if (!buffer?.byteLength || buffer.byteLength >= file.size * 0.9) return null;

    const result = new Input({ source: new BlobSource(new Blob([buffer])), formats: [MP4] });
    try {
      const [encodedVideos, encodedAudio, encodedDuration] = await Promise.all([
        result.getVideoTracks(), result.getAudioTracks(), result.computeDuration(),
      ]);
      if (encodedVideos.length !== 1 || encodedAudio.length !== audioTracks.length ||
          !Number.isFinite(encodedDuration) || Math.abs(encodedDuration - duration) > 0.15) return null;

      const [encodedVideo] = encodedVideos;
      if (await encodedVideo.getDisplayWidth() !== width || await encodedVideo.getDisplayHeight() !== height ||
          (audio && await encodedAudio[0].getCodec() !== audioCodec)) return null;
      return buffer;
    } finally {
      result.dispose();
    }
  } finally {
    input.dispose();
  }
}

self.addEventListener("message", async ({ data: file }: MessageEvent<File>) => {
  const buffer = await compress(file).catch(() => null);
  self.postMessage(buffer, { transfer: buffer ? [buffer] : [] });
}, { once: true });
