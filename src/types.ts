export interface ResolutionOption {
  height: number;
  label: string;
  hint: string;
  isMax: boolean;
  estimatedSize: number | null;
  nativeFpsList: number[];
  needsScale: boolean;
}

export interface VideoInfo {
  url: string;
  title: string;
  thumbnail: string | null;
  duration: number;
  uploader: string;
  platform: string;
  maxHeight: number;
  resolutions: ResolutionOption[];
}

export interface DownloadProgressPayload {
  percent: number;
  speed: string;
  etaSeconds: number | null;
  stage: string;
}

export interface DownloadResult {
  filePath: string;
  fileSize: number;
  elapsedSeconds: number;
  avgSpeedMbps: number | null;
}

export type DownloadMode = "video" | "audio";
export type AudioFormat = "mp3" | "m4a" | "wav";
export type FpsChoice = "original" | 24 | 30 | 60 | 120;

export interface QueueItem {
  id: string;
  url: string;
  title: string;
  thumbnail: string | null;
  platform: string;
  mode: DownloadMode;
  targetHeight: number | null;
  targetFps: number | null;
  forceFps: boolean;
  needsScale: boolean;
  audioFormat: AudioFormat | null;
  outputDir: string;
  cutEnabled: boolean;
  startSec: number | null;
  endSec: number | null;
  badge: string;
  status: "waiting" | "downloading" | "completed" | "error";
  errorMessage?: string;
}

export interface HistoryItem {
  id: string;
  title: string;
  badge: string;
  isCut: boolean;
  filePath: string;
  fileSize: number;
  downloadedAt: string;
  elapsedSeconds?: number;
}

export interface ToastNotification {
  id: string;
  type: "success" | "error" | "info" | "clipboard";
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}
