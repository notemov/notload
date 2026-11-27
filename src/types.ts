export interface FormatOption {
  id: string;
  height: number;
  fps: number | null;
  label: string;
  qualityBadge: string;
  codec: string;
  ext: string;
  filesize: number | null;
  hasAudio: boolean;
  isBest: boolean;
}

export interface VideoInfo {
  url: string;
  title: string;
  thumbnail: string | null;
  duration: number;
  uploader: string;
  platform: string;
  formats: FormatOption[];
}

export interface DownloadProgressPayload {
  percent: number;
  speed: string;
  eta: string;
  stage: string;
}

export interface DownloadResult {
  filePath: string;
  fileSize: number;
}

export type DownloadMode = "video" | "audio";
export type AudioFormat = "mp3" | "m4a" | "wav";

export interface HistoryItem {
  id: string;
  title: string;
  badge: string;
  isCut: boolean;
  filePath: string;
  fileSize: number;
  downloadedAt: string;
}

export interface ToastNotification {
  id: string;
  type: "success" | "error" | "info" | "clipboard";
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}
