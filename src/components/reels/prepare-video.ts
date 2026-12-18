import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  canEncodeAudio,
  canEncodeVideo,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  QUALITY_MEDIUM,
} from "mediabunny";
import { reelMaxBytes, reelMaxDuration } from "../../lib/reels";

/** The longest side of a converted Reel, as in the native app (2026-12-18). */
export const reelConvertedEdge = 1280;

type Probe = {
  mp4: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  width: number;
  height: number;
  tracks: number;
};

/** True when the server takes the file as it is: MP4, H.264 up to 1920 px, AAC or no sound. */
export function fitsAsIs(probe: Probe): boolean {
  return (
    probe.mp4 &&
    probe.videoCodec === "avc" &&
    Math.max(probe.width, probe.height) <= 1920 &&
    (probe.audioCodec === null || probe.audioCodec === "aac") &&
    probe.tracks <= 2
  );
}

/** The size a converted video gets: the longest side at most 1280 px, aspect kept. */
export function convertedSize(width: number, height: number): { width?: number; height?: number } {
  if (Math.max(width, height) <= reelConvertedEdge) return {};
  return width >= height ? { width: reelConvertedEdge } : { height: reelConvertedEdge };
}

/**
 * A phone video as the server takes it. A Samsung (HEVC, 4K) or iPhone (MOV, HEVC) video is converted
 * in the browser to H.264 / AAC in MP4, at most 1280 px; a video that already fits is sent unchanged.
 * Errors carry the codes ReelManager describes.
 */
export async function prepareReelVideo(file: File, onProgress: (percent: number) => void) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const [format, video, audio, tracks, duration] = await Promise.all([
      input.getFormat(),
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
      input.getTracks(),
      input.computeDuration(),
    ]).catch(() => {
      throw new Error("REEL_VIDEO_UNREADABLE");
    });
    if (!video) throw new Error("REEL_VIDEO_UNREADABLE");
    if (duration > reelMaxDuration + 0.5) throw new Error("REEL_TOO_LONG");
    const probe: Probe = {
      mp4: format === MP4,
      videoCodec: video.codec,
      audioCodec: audio?.codec ?? null,
      width: video.displayWidth,
      height: video.displayHeight,
      tracks: tracks.length,
    };
    if (fitsAsIs(probe)) return file;
    const size = convertedSize(probe.width, probe.height);
    if (
      !(await canEncodeVideo("avc")) ||
      (audio && !(await canEncodeAudio("aac"))) ||
      !(await video.canDecode()) ||
      (audio && !(await audio.canDecode()))
    )
      throw new Error("REEL_CONVERT_UNSUPPORTED");
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: "in-memory" }),
      target: new BufferTarget(),
    });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      video: {
        codec: "avc",
        ...size,
        bitrate: QUALITY_MEDIUM,
        // The picture is turned upright instead of keeping a rotation the server would refuse.
        allowRotationMetadata: false,
      },
      audio: audio ? { codec: "aac", bitrate: QUALITY_MEDIUM } : { discard: true },
      showWarnings: false,
    });
    if (!conversion.isValid) throw new Error("REEL_CONVERT_UNSUPPORTED");
    conversion.onProgress = (progress) => onProgress(Math.round(progress * 100));
    try {
      await conversion.execute();
    } catch {
      throw new Error("REEL_CONVERT_FAILED");
    }
    const buffer = output.target.buffer;
    if (!buffer) throw new Error("REEL_CONVERT_FAILED");
    if (buffer.byteLength > reelMaxBytes) throw new Error("REEL_PART_SIZE");
    return new File([buffer], `${file.name.replace(/\.[^.]*$/, "") || "reel"}.mp4`, {
      type: "video/mp4",
      lastModified: file.lastModified,
    });
  } finally {
    input.dispose();
  }
}
