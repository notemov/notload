import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  ClipboardPaste,
  Search,
  Sparkles,
  Film,
  Music,
  Download,
  FolderOpen,
  RotateCcw,
  Scissors,
  XCircle,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
  UploadCloud,
  X,
  ListPlus,
  Play,
  Trash2,
  Clock,
  Gauge,
  Home,
  ListOrdered,
  CheckCheck,
  Sun,
  Moon,
} from "lucide-react";

import piconImg from "./assets/picon.png";
import { TitleBar } from "./components/TitleBar";
import { TimeRangeSlider } from "./components/TimeRangeSlider";
import {
  AudioFormat,
  DownloadMode,
  DownloadProgressPayload,
  DownloadResult,
  FpsChoice,
  HistoryItem,
  QueueItem,
  ToastNotification,
  VideoInfo,
} from "./types";
import {
  extractUrlFromText,
  formatBytes,
  formatDateTr,
  formatDuration,
  formatEstimatedSeconds,
  formatExactBytes,
  formatLiveCountdown,
} from "./utils/format";

const STORAGE_DIR_KEY = "notload_output_dir";
const STORAGE_HISTORY_KEY = "notload_download_history";
const STORAGE_AVG_SPEED_KEY = "notload_avg_speed_mbps";
const STORAGE_THEME_KEY = "notload_theme";
const DEFAULT_SPEED_MBPS = 5;

const PLATFORMS = ["YouTube", "TikTok", "Instagram", "X", "Twitch", "Reddit"];

const AUDIO_OPTIONS: {
  id: AudioFormat;
  title: string;
  subtitle: string;
  badge: string;
}[] = [
  { id: "mp3", title: "MP3", subtitle: "320 kbps • Evrensel uyumlu", badge: "Önerilen" },
  { id: "m4a", title: "M4A", subtitle: "Yüksek Kalite • AAC", badge: "Hızlı" },
  { id: "wav", title: "WAV", subtitle: "Kayıpsız • Stüdyo kalitesi", badge: "Kayıpsız" },
];

const FPS_OPTIONS: { value: FpsChoice; label: string }[] = [
  { value: "original", label: "Orijinal" },
  { value: 24, label: "24 FPS" },
  { value: 30, label: "30 FPS" },
  { value: 60, label: "60 FPS" },
  { value: 120, label: "120 FPS" },
];

type NavTab = "home" | "queue" | "completed";

export default function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [activeTab, setActiveTab] = useState<NavTab>("home");

  const [urlInput, setUrlInput] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);

  const [mode, setMode] = useState<DownloadMode>("video");
  const [selectedHeight, setSelectedHeight] = useState<number>(1080);
  const [selectedFps, setSelectedFps] = useState<FpsChoice>("original");
  const [selectedAudioFormat, setSelectedAudioFormat] = useState<AudioFormat>("mp3");

  const [cutEnabled, setCutEnabled] = useState(false);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);

  const [outputDir, setOutputDir] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgressPayload>({
    percent: 0,
    speed: "—",
    etaSeconds: null,
    stage: "Hazırlanıyor...",
  });
  const [downloadResult, setDownloadResult] = useState<DownloadResult | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [avgSpeedMbps, setAvgSpeedMbps] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AVG_SPEED_KEY);
      const parsed = saved ? parseFloat(saved) : NaN;
      return Number.isFinite(parsed) && parsed > 0.1 ? parsed : DEFAULT_SPEED_MBPS;
    } catch {
      return DEFAULT_SPEED_MBPS;
    }
  });
  const [hasSpeedHistory, setHasSpeedHistory] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(STORAGE_AVG_SPEED_KEY));
    } catch {
      return false;
    }
  });

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isUpdatingEngine, setIsUpdatingEngine] = useState(false);
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
      return raw ? (JSON.parse(raw) as HistoryItem[]) : [];
    } catch {
      return [];
    }
  });

  const lastDismissedClipboardUrl = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastNotification, "id">, durationMs = 4500) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => {
        if (toast.type === "clipboard") {
          return [...prev.filter((t) => t.type !== "clipboard"), { ...toast, id }];
        }
        return [...prev, { ...toast, id }];
      });
      if (durationMs > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, durationMs);
      }
    },
    []
  );

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_DIR_KEY);
    if (saved) {
      setOutputDir(saved);
    } else {
      invoke<string>("get_default_download_dir")
        .then((dir) => {
          setOutputDir(dir);
          localStorage.setItem(STORAGE_DIR_KEY, dir);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history.slice(0, 30)));
    } catch {
      // ignore
    }
  }, [history]);

  useEffect(() => {
    const unlistenPromise = listen<DownloadProgressPayload>("download-progress", (event) => {
      setProgress(event.payload);
    });
    return () => {
      unlistenPromise.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  const recordMeasuredSpeed = useCallback(
    (measuredMbps: number | null | undefined) => {
      if (!measuredMbps || !Number.isFinite(measuredMbps) || measuredMbps <= 0.05) return;
      setAvgSpeedMbps((prev) => {
        const updated = hasSpeedHistory ? prev * 0.6 + measuredMbps * 0.4 : measuredMbps;
        const clamped = Math.max(0.2, Math.min(500, Number(updated.toFixed(2))));
        try {
          localStorage.setItem(STORAGE_AVG_SPEED_KEY, String(clamped));
        } catch {
          // ignore
        }
        return clamped;
      });
      setHasSpeedHistory(true);
    },
    [hasSpeedHistory]
  );

  const handleAnalyze = useCallback(
    async (targetUrl?: string) => {
      const urlToAnalyze = (targetUrl ?? urlInput).trim();
      if (!urlToAnalyze) {
        setAnalyzeError("Lütfen analiz etmek için bir video bağlantısı girin.");
        return;
      }

      if (targetUrl) {
        setUrlInput(targetUrl);
      }

      setActiveTab("home");
      setIsAnalyzing(true);
      setAnalyzeError(null);
      setDownloadResult(null);
      setDownloadError(null);
      setToasts((prev) => prev.filter((t) => t.type !== "clipboard"));

      try {
        const info = await invoke<VideoInfo>("analyze_url", { url: urlToAnalyze });
        setVideoInfo(info);
        if (info.resolutions.length > 0) {
          const maxRes =
            info.resolutions.find((r) => r.isMax) ??
            info.resolutions[info.resolutions.length - 1];
          setSelectedHeight(maxRes.height);
          setSelectedFps("original");
          setMode("video");
        } else {
          setMode("audio");
        }
        const dur = Math.max(0, Math.floor(info.duration));
        setCutEnabled(false);
        setStartSec(0);
        setEndSec(dur);
      } catch (err) {
        const message =
          typeof err === "string" ? err : "Video analiz edilirken bir hata oluştu.";
        setAnalyzeError(message);
        setVideoInfo(null);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [urlInput]
  );

  useEffect(() => {
    const checkClipboard = async () => {
      if (isAnalyzing || isDownloading) return;
      try {
        const text = await readText();
        const foundUrl = extractUrlFromText(text ?? "");
        if (!foundUrl) return;
        const alreadyLoaded =
          videoInfo?.url === foundUrl ||
          urlInput.trim() === foundUrl ||
          lastDismissedClipboardUrl.current === foundUrl;
        if (alreadyLoaded) return;

        addToast(
          {
            type: "clipboard",
            message: "Panoda link algılandı — Yapıştır ve Analiz Et",
            actionLabel: "Analiz Et",
            onAction: () => {
              handleAnalyze(foundUrl);
            },
          },
          7000
        );
      } catch {
        // ignore
      }
    };

    const handleWindowFocus = () => {
      checkClipboard();
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, [addToast, handleAnalyze, isAnalyzing, isDownloading, urlInput, videoInfo]);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    const unlistenPromise = appWindow.onDragDropEvent(async (event) => {
      if (event.payload.type === "over" || event.payload.type === "enter") {
        setIsDraggingOver(true);
      } else if (event.payload.type === "leave") {
        setIsDraggingOver(false);
      } else if (event.payload.type === "drop") {
        setIsDraggingOver(false);
        const paths = event.payload.paths;
        if (paths && paths.length > 0) {
          const firstPath = paths[0];
          if (firstPath.toLowerCase().endsWith(".txt")) {
            try {
              const content = await invoke<string>("read_text_file", { path: firstPath });
              const found = extractUrlFromText(content);
              if (found) {
                handleAnalyze(found);
              } else {
                addToast({
                  type: "error",
                  message: "Bırakılan .txt dosyasında geçerli bir link bulunamadı.",
                });
              }
            } catch (err) {
              addToast({
                type: "error",
                message: typeof err === "string" ? err : "Dosya okunamadı.",
              });
            }
          } else {
            addToast({
              type: "info",
              message:
                "Yalnızca tarayıcı bağlantısı veya link içeren .txt dosyası bırakabilirsiniz.",
            });
          }
        }
      }
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [addToast, handleAnalyze]);

  const handleHtmlDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleHtmlDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingOver(false);
  };

  const handleHtmlDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const uriList =
      e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    const found = extractUrlFromText(uriList);
    if (found) {
      handleAnalyze(found);
      return;
    }
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.toLowerCase().endsWith(".txt")) {
      const text = await file.text();
      const fileUrl = extractUrlFromText(text);
      if (fileUrl) {
        handleAnalyze(fileUrl);
      }
    }
  };

  const handlePasteButton = async () => {
    try {
      const text = await readText();
      if (text) {
        setUrlInput(text.trim());
        setAnalyzeError(null);
      }
    } catch {
      try {
        const fallback = await navigator.clipboard.readText();
        if (fallback) setUrlInput(fallback.trim());
      } catch {
        addToast({ type: "error", message: "Pano okunamadı." });
      }
    }
  };

  const handleReset = () => {
    if (videoInfo?.url) {
      lastDismissedClipboardUrl.current = videoInfo.url;
    }
    setVideoInfo(null);
    setUrlInput("");
    setAnalyzeError(null);
    setDownloadResult(null);
    setDownloadError(null);
    setCutEnabled(false);
  };

  const handleSelectFolder = async () => {
    try {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        defaultPath: outputDir || undefined,
        title: "Kayıt Klasörünü Seçin",
      });
      if (typeof selected === "string" && selected.length > 0) {
        setOutputDir(selected);
        localStorage.setItem(STORAGE_DIR_KEY, selected);
      }
    } catch {
      addToast({ type: "error", message: "Klasör seçme penceresi açılamadı." });
    }
  };

  const cutValidationError = useMemo(() => {
    if (!cutEnabled || !videoInfo) return null;
    const dur = Math.floor(videoInfo.duration);
    if (startSec < 0) return "Başlangıç zamanı 00:00'dan küçük olamaz.";
    if (startSec >= endSec) return "Başlangıç zamanı bitiş zamanından küçük olmalıdır.";
    if (dur > 0 && endSec > dur) return "Bitiş zamanı video toplam süresini aşamaz.";
    return null;
  }, [cutEnabled, startSec, endSec, videoInfo]);

  const selectedResolution = useMemo(
    () => videoInfo?.resolutions.find((r) => r.height === selectedHeight) ?? null,
    [videoInfo, selectedHeight]
  );

  const isSelectedFpsNatural = useMemo(() => {
    if (selectedFps === "original" || !selectedResolution) return true;
    return selectedResolution.nativeFpsList.includes(selectedFps);
  }, [selectedFps, selectedResolution]);

  const estimatedBytes = useMemo(() => {
    if (!videoInfo) return null;
    const totalDur = videoInfo.duration > 0 ? videoInfo.duration : 1;
    const clipRatio =
      cutEnabled && videoInfo.duration > 0
        ? Math.max(0.02, Math.min(1, (endSec - startSec) / totalDur))
        : 1;

    if (mode === "audio") {
      const bitrateKbps = selectedAudioFormat === "wav" ? 1411 : 320;
      const rawBytes =
        ((bitrateKbps * 1000) / 8) * (videoInfo.duration > 0 ? videoInfo.duration : 180);
      return Math.round(rawBytes * clipRatio);
    }

    if (!selectedResolution?.estimatedSize) return null;
    return Math.round(selectedResolution.estimatedSize * clipRatio);
  }, [videoInfo, cutEnabled, startSec, endSec, mode, selectedAudioFormat, selectedResolution]);

  const estimatedSeconds = useMemo(() => {
    if (!estimatedBytes || estimatedBytes <= 0) return null;
    const mb = estimatedBytes / (1024 * 1024);
    return Math.max(1, Math.round(mb / avgSpeedMbps));
  }, [estimatedBytes, avgSpeedMbps]);

  const buildCurrentBadge = useCallback(() => {
    if (mode === "audio") {
      return selectedAudioFormat.toUpperCase();
    }
    const resLabel = selectedResolution?.label ?? `${selectedHeight}p`;
    return selectedFps === "original" ? resLabel : `${resLabel} • ${selectedFps} FPS`;
  }, [mode, selectedAudioFormat, selectedResolution, selectedHeight, selectedFps]);

  const handleStartDownload = async () => {
    if (!videoInfo) return;
    if (cutEnabled && cutValidationError) {
      addToast({ type: "error", message: cutValidationError });
      return;
    }
    if (!outputDir) {
      addToast({ type: "error", message: "Lütfen bir kayıt klasörü seçin." });
      return;
    }

    setIsDownloading(true);
    setDownloadResult(null);
    setDownloadError(null);
    setProgress({
      percent: 0,
      speed: "—",
      etaSeconds: estimatedSeconds,
      stage: cutEnabled ? "Kesit indiriliyor..." : "İndirme başlatılıyor...",
    });

    const targetFpsVal = selectedFps === "original" ? null : selectedFps;
    const forceFps = mode === "video" && selectedFps !== "original" && !isSelectedFpsNatural;

    try {
      const res = await invoke<DownloadResult>("start_download", {
        options: {
          url: videoInfo.url,
          mode,
          targetHeight: mode === "video" ? selectedHeight : null,
          targetFps: mode === "video" ? targetFpsVal : null,
          forceFps,
          needsScale: mode === "video" ? selectedResolution?.needsScale ?? false : false,
          audioFormat: mode === "audio" ? selectedAudioFormat : null,
          outputDir,
          cutEnabled,
          startSec: cutEnabled ? startSec : null,
          endSec: cutEnabled ? endSec : null,
        },
      });

      setDownloadResult(res);
      recordMeasuredSpeed(res.avgSpeedMbps);

      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          title: videoInfo.title,
          badge: buildCurrentBadge(),
          isCut: cutEnabled,
          filePath: res.filePath,
          fileSize: res.fileSize,
          downloadedAt: new Date().toISOString(),
          elapsedSeconds: res.elapsedSeconds,
        },
        ...prev,
      ]);

      addToast({
        type: "success",
        message: `Tamamlandı — ${res.elapsedSeconds} saniyede indirildi!`,
      });
    } catch (err) {
      const msg = typeof err === "string" ? err : "İndirme sırasında bir hata oluştu.";
      setDownloadError(msg);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleAddToQueue = () => {
    if (!videoInfo) return;
    if (cutEnabled && cutValidationError) {
      addToast({ type: "error", message: cutValidationError });
      return;
    }
    if (!outputDir) {
      addToast({ type: "error", message: "Lütfen bir kayıt klasörü seçin." });
      return;
    }

    const targetFpsVal = selectedFps === "original" ? null : selectedFps;
    const forceFps = mode === "video" && selectedFps !== "original" && !isSelectedFpsNatural;

    const newItem: QueueItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      url: videoInfo.url,
      title: videoInfo.title,
      thumbnail: videoInfo.thumbnail,
      platform: videoInfo.platform,
      mode,
      targetHeight: mode === "video" ? selectedHeight : null,
      targetFps: mode === "video" ? targetFpsVal : null,
      forceFps,
      needsScale: mode === "video" ? selectedResolution?.needsScale ?? false : false,
      audioFormat: mode === "audio" ? selectedAudioFormat : null,
      outputDir,
      cutEnabled,
      startSec: cutEnabled ? startSec : null,
      endSec: cutEnabled ? endSec : null,
      badge: buildCurrentBadge(),
      status: "waiting",
    };

    setQueue((prev) => [...prev, newItem]);
    addToast({ type: "info", message: `"${videoInfo.title}" kuyruğa eklendi.` });
  };

  const handleStartQueue = async () => {
    if (isDownloading || isProcessingQueue) return;
    const waitingItems = queue.filter((q) => q.status === "waiting");
    if (waitingItems.length === 0) return;

    setIsProcessingQueue(true);
    setIsDownloading(true);

    for (const item of waitingItems) {
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: "downloading" } : q))
      );
      setProgress({
        percent: 0,
        speed: "—",
        etaSeconds: null,
        stage: `Kuyruk: ${item.title}`,
      });

      try {
        const res = await invoke<DownloadResult>("start_download", {
          options: {
            url: item.url,
            mode: item.mode,
            targetHeight: item.targetHeight,
            targetFps: item.targetFps,
            forceFps: item.forceFps,
            needsScale: item.needsScale,
            audioFormat: item.audioFormat,
            outputDir: item.outputDir,
            cutEnabled: item.cutEnabled,
            startSec: item.startSec,
            endSec: item.endSec,
          },
        });

        recordMeasuredSpeed(res.avgSpeedMbps);
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: "completed" } : q))
        );
        setHistory((prev) => [
          {
            id: `${Date.now()}`,
            title: item.title,
            badge: item.badge,
            isCut: item.cutEnabled,
            filePath: res.filePath,
            fileSize: res.fileSize,
            downloadedAt: new Date().toISOString(),
            elapsedSeconds: res.elapsedSeconds,
          },
          ...prev,
        ]);
      } catch (err) {
        const msg = typeof err === "string" ? err : "Kuyruk öğesi indirilemedi.";
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: "error", errorMessage: msg } : q
          )
        );
        if (msg.includes("iptal edildi")) {
          break;
        }
      }
    }

    setIsDownloading(false);
    setIsProcessingQueue(false);
    addToast({ type: "success", message: "Kuyruk işlemleri tamamlandı." });
  };

  const handleCancelDownload = async () => {
    try {
      await invoke("cancel_download");
      addToast({ type: "info", message: "İndirme iptal edildi ve geçici dosyalar temizlendi." });
    } catch (err) {
      addToast({
        type: "error",
        message: typeof err === "string" ? err : "İptal edilirken hata oluştu.",
      });
    }
  };

  const handleUpdateEngine = async () => {
    setIsUpdatingEngine(true);
    try {
      const msg = await invoke<string>("update_engine");
      addToast({ type: "success", message: msg });
    } catch (err) {
      addToast({
        type: "error",
        message: typeof err === "string" ? err : "Motor güncellenemedi.",
      });
    } finally {
      setIsUpdatingEngine(false);
    }
  };

  const handleRevealInFolder = async (path: string) => {
    try {
      await invoke("reveal_in_folder", { path });
    } catch {
      addToast({ type: "error", message: "Dosya konumu açılamadı." });
    }
  };

  const handleOpenFile = async (path: string) => {
    try {
      await openPath(path);
    } catch {
      addToast({ type: "error", message: "Dosya açılamadı." });
    }
  };

  const waitingQueueCount = queue.filter((q) => q.status === "waiting").length;
  const isLight = theme === "light";

  return (
    <div
      onDragOver={handleHtmlDragOver}
      onDragLeave={handleHtmlDragLeave}
      onDrop={handleHtmlDrop}
      style={{
        backgroundColor: "var(--bg-app)",
        color: "var(--text-primary)",
      }}
      className={`h-screen w-screen flex flex-col relative overflow-hidden transition-colors duration-200 ${
        isDraggingOver ? "ring-2 ring-inset ring-sky-400/80" : ""
      }`}
    >
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: isLight
            ? "radial-gradient(ellipse 75% 50% at 55% -5%, rgba(56, 189, 248, 0.14) 0%, rgba(99, 102, 241, 0.08) 45%, transparent 80%)"
            : "radial-gradient(ellipse 75% 50% at 55% -5%, rgba(56, 189, 248, 0.12) 0%, rgba(139, 92, 246, 0.08) 45%, transparent 80%)",
        }}
      />

      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-3 z-40 rounded-2xl border-2 border-dashed border-sky-400/80 bg-sky-500/[0.08] backdrop-blur-[2px] flex items-center justify-center">
          <div className="bento-card px-6 py-4 rounded-2xl flex items-center gap-3">
            <UploadCloud className="w-6 h-6 text-sky-400 animate-bounce" />
            <span className="text-sm font-medium">
              Video bağlantısını veya .txt dosyasını buraya bırakın
            </span>
          </div>
        </div>
      )}

      <TitleBar
        theme={theme}
        onToggleTheme={toggleTheme}
        isUpdatingEngine={isUpdatingEngine}
        onUpdateEngine={handleUpdateEngine}
      />

      <div className="fixed top-14 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border backdrop-blur-md shadow-xl animate-fade-slide-up ${
              toast.type === "success"
                ? "bg-[#10B981]/15 border-[#10B981]/40 text-emerald-500"
                : toast.type === "error"
                ? "bg-[#F43F5E]/15 border-[#F43F5E]/40 text-rose-500"
                : "bento-card"
            }`}
          >
            <span className="text-xs font-medium leading-snug">{toast.message}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    removeToast(toast.id);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#A855F7] text-white hover:brightness-110 transition cursor-pointer"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (toast.type === "clipboard") {
                    readText()
                      .then((t) => {
                        const u = extractUrlFromText(t ?? "");
                        if (u) lastDismissedClipboardUrl.current = u;
                      })
                      .catch(() => {});
                  }
                  removeToast(toast.id);
                }}
                style={{ color: "var(--text-secondary)" }}
                className="p-1 rounded-md hover:opacity-80 transition-opacity cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="relative z-10 flex-1 flex overflow-hidden">
        <aside
          style={{
            backgroundColor: "var(--bg-sidebar)",
            borderColor: "var(--border-subtle)",
          }}
          className="w-16 md:w-52 shrink-0 border-r flex flex-col justify-between p-2.5 md:p-3.5 transition-all"
        >
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className={`w-full flex items-center justify-center md:justify-start gap-3 px-2.5 md:px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "home"
                  ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/20"
                  : "hover:bg-black/5 dark:hover:bg-white/5"
              }`}
              style={activeTab === "home" ? undefined : { color: "var(--text-secondary)" }}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Ana Sayfa</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("queue")}
              className={`w-full flex items-center justify-center md:justify-between gap-2 px-2.5 md:px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "queue"
                  ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/20"
                  : "hover:bg-black/5 dark:hover:bg-white/5"
              }`}
              style={activeTab === "queue" ? undefined : { color: "var(--text-secondary)" }}
            >
              <div className="flex items-center gap-3">
                <ListOrdered className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Kuyruk</span>
              </div>
              {queue.length > 0 && (
                <span
                  className={`hidden md:inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    activeTab === "queue"
                      ? "bg-white/25 text-white"
                      : "bg-sky-500/15 text-sky-500"
                  }`}
                >
                  {queue.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("completed")}
              className={`w-full flex items-center justify-center md:justify-between gap-2 px-2.5 md:px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "completed"
                  ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/20"
                  : "hover:bg-black/5 dark:hover:bg-white/5"
              }`}
              style={activeTab === "completed" ? undefined : { color: "var(--text-secondary)" }}
            >
              <div className="flex items-center gap-3">
                <CheckCheck className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Tamamlananlar</span>
              </div>
              {history.length > 0 && (
                <span
                  className={`hidden md:inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    activeTab === "completed"
                      ? "bg-white/25 text-white"
                      : "bg-indigo-500/15 text-indigo-400"
                  }`}
                >
                  {history.length}
                </span>
              )}
            </button>
          </div>

          <div className="space-y-2 pt-3 border-t" style={{ borderColor: "var(--border-subtle)" }}>
            <button
              type="button"
              onClick={toggleTheme}
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
              className="w-full flex items-center justify-center md:justify-start gap-2.5 px-2.5 md:px-3 py-2 rounded-xl border text-xs font-medium hover:opacity-90 transition-all cursor-pointer"
            >
              {isLight ? (
                <>
                  <Moon className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span className="hidden md:inline">Siyah Tema</span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="hidden md:inline">Beyaz Tema</span>
                </>
              )}
            </button>

            <div
              className="hidden md:block px-2.5 py-2 rounded-xl border text-[11px]"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <div className="font-medium truncate">Ort. Hız: {avgSpeedMbps.toFixed(1)} MB/s</div>
              <div className="text-[10px] opacity-75 truncate mt-0.5">
                {outputDir || "İndirilenler"}
              </div>
            </div>
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-4 flex flex-col gap-4">
          {activeTab === "home" && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAnalyze();
                }}
                className="bento-card p-2.5 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-2 max-w-6xl w-full mx-auto"
              >
                <div className="relative flex-1 flex items-center">
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (analyzeError) setAnalyzeError(null);
                    }}
                    placeholder="Video, oynatma listesi veya ses bağlantısını yapıştır..."
                    style={{
                      backgroundColor: "var(--bg-input)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                    className="w-full pl-4 pr-24 py-2.5 rounded-xl border focus:border-sky-400 focus:outline-none text-sm transition-colors"
                  />
                  <button
                    type="button"
                    onClick={handlePasteButton}
                    style={{
                      backgroundColor: "var(--bg-subtle)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                    className="absolute right-1.5 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border hover:opacity-90 transition-colors cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-sky-400" />
                    <span>Yapıştır</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="shrink-0 flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
                  style={{
                    background: "linear-gradient(135deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)",
                  }}
                >
                  <Search className="w-4 h-4" />
                  <span>{isAnalyzing ? "Analiz Ediliyor..." : "Analiz Et"}</span>
                </button>
              </form>

              {analyzeError && (
                <div className="max-w-6xl w-full mx-auto flex items-center gap-2 px-4 py-3 rounded-xl bg-[#F43F5E]/12 border border-[#F43F5E]/35 text-xs text-rose-500 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{analyzeError}</span>
                </div>
              )}

              {!videoInfo && !isAnalyzing ? (
                <div className="flex-1 flex flex-col items-center justify-center max-w-2xl w-full mx-auto animate-fade-slide-up">
                  <div className="bento-card w-full p-8 rounded-2xl border-dashed text-center space-y-4">
                    <div className="relative inline-block">
                      <div className="absolute -inset-3 rounded-2xl bg-gradient-to-tr from-sky-400/25 via-indigo-500/20 to-purple-500/25 blur-xl" />
                      <img
                        src={piconImg}
                        alt="notload"
                        className="relative w-16 h-16 rounded-2xl object-cover shadow-xl border border-white/15 mx-auto"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-400/25 text-[11px] font-medium text-sky-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>4K / 120 FPS • Kesit Alma • Kuyruk</span>
                      </div>
                      <h1 className="text-xl font-semibold tracking-tight">
                        notload ile hızlıca indirmeye başlayın
                      </h1>
                      <p style={{ color: "var(--text-secondary)" }} className="text-xs max-w-md mx-auto">
                        Yukarıdaki alana link yapıştırın ya da tarayıcıdan bir video bağlantısı veya .txt dosyası sürükleyip bırakın
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                      {PLATFORMS.map((p) => (
                        <span
                          key={p}
                          style={{
                            backgroundColor: "var(--bg-subtle)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--text-secondary)",
                          }}
                          className="px-2.5 py-0.5 rounded-full border text-[11px]"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ) : isAnalyzing ? (
                <div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fade-slide-up">
                  <div className="lg:col-span-5 space-y-4">
                    <div className="bento-card p-4 rounded-2xl space-y-3">
                      <div className="w-full aspect-video rounded-xl bg-slate-500/15 animate-pulse" />
                      <div className="h-5 w-4/5 rounded-md bg-slate-500/15 animate-pulse" />
                      <div className="h-4 w-1/3 rounded-md bg-slate-500/10 animate-pulse" />
                    </div>
                  </div>
                  <div className="lg:col-span-7 bento-card p-5 rounded-2xl space-y-4">
                    <div className="h-10 w-56 rounded-xl bg-slate-500/15 animate-pulse" />
                    <div className="grid grid-cols-3 gap-2.5">
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <div key={n} className="h-16 rounded-xl bg-slate-500/10 animate-pulse" />
                      ))}
                    </div>
                    <p style={{ color: "var(--text-secondary)" }} className="text-center text-xs pt-2">
                      Video bilgileri ve tüm çözünürlük basamakları analiz ediliyor...
                    </p>
                  </div>
                </div>
              ) : videoInfo ? (
                <div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-start animate-fade-slide-up">
                  <div className="lg:col-span-5 space-y-4 min-w-0">
                    <div className="bento-card p-4 rounded-2xl">
                      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black/50 border border-white/[0.08]">
                        {videoInfo.thumbnail ? (
                          <img
                            src={videoInfo.thumbnail}
                            alt={videoInfo.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-500">
                            <Film className="w-10 h-10" />
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 to-transparent" />
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white">
                          {videoInfo.platform}
                        </span>
                        <button
                          type="button"
                          onClick={handleReset}
                          disabled={isDownloading}
                          className="absolute top-2.5 right-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-white bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Temizle</span>
                        </button>
                        {videoInfo.duration > 0 && (
                          <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md border border-white/10 text-xs font-semibold text-white tabular-nums">
                            {formatDuration(videoInfo.duration)}
                          </span>
                        )}
                      </div>
                      <div className="mt-3.5 min-w-0">
                        <h2 className="text-sm font-semibold line-clamp-2 leading-snug">
                          {videoInfo.title}
                        </h2>
                        <p style={{ color: "var(--text-secondary)" }} className="mt-1 text-xs truncate">
                          {videoInfo.uploader}
                        </p>
                      </div>
                    </div>

                    {videoInfo.duration > 1 && (
                      <div className="bento-card p-4 rounded-2xl">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Scissors className="w-4 h-4 text-sky-400" />
                            <span className="text-xs font-semibold">
                              Kesit Alma (Zaman Aralığı)
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={cutEnabled}
                            disabled={isDownloading}
                            onClick={() => setCutEnabled((prev) => !prev)}
                            className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                              cutEnabled ? "bg-sky-500" : "bg-slate-500/30"
                            } disabled:opacity-50`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                                cutEnabled ? "translate-x-5" : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>

                        {cutEnabled && (
                          <TimeRangeSlider
                            duration={videoInfo.duration}
                            startSec={startSec}
                            endSec={endSec}
                            onChange={(s, e) => {
                              setStartSec(s);
                              setEndSec(e);
                            }}
                            validationError={cutValidationError}
                          />
                        )}
                      </div>
                    )}

                    <div className="bento-card p-4 rounded-2xl">
                      {isDownloading ? (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-base sm:text-lg font-bold tabular-nums tracking-tight">
                              {progress.stage === "İşleniyor / Birleştiriliyor..."
                                ? "İşleniyor / Birleştiriliyor..."
                                : progress.etaSeconds !== null
                                ? formatLiveCountdown(progress.etaSeconds)
                                : progress.stage}
                            </div>
                            <span className="text-sm font-semibold text-sky-400 tabular-nums">
                              %{progress.percent.toFixed(1)}
                            </span>
                          </div>

                          <div className="w-full h-2.5 rounded-full bg-slate-500/20 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{
                                width: `${Math.min(100, Math.max(2, progress.percent))}%`,
                                background:
                                  "linear-gradient(90deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)",
                              }}
                            />
                          </div>

                          <div
                            style={{ color: "var(--text-secondary)" }}
                            className="flex items-center justify-between text-[11px] tabular-nums"
                          >
                            <span className="truncate max-w-[60%]">{progress.stage}</span>
                            <span>Hız: {progress.speed}</span>
                          </div>
                        </div>
                      ) : downloadError ? (
                        <div className="flex items-center gap-2.5 text-xs text-[#F43F5E]">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{downloadError}</span>
                        </div>
                      ) : downloadResult ? (
                        <div className="space-y-3">
                          <div className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#10B981] tabular-nums">
                                Tamamlandı — {downloadResult.elapsedSeconds} saniyede indirildi!
                              </div>
                              <div
                                style={{ color: "var(--text-secondary)" }}
                                className="text-[11px] truncate mt-0.5"
                              >
                                {formatExactBytes(downloadResult.fileSize)} • {downloadResult.filePath}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleRevealInFolder(downloadResult.filePath)}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#10B981] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 transition-colors cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span>Klasörde Göster</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenFile(downloadResult.filePath)}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-white bg-[#10B981] hover:bg-[#10B981]/90 transition-colors cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Dosyayı Aç</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-sky-500/12 border border-sky-400/25 flex items-center justify-center shrink-0">
                              <Clock className="w-4 h-4 text-sky-400" />
                            </div>
                            <div>
                              <div
                                style={{ color: "var(--text-secondary)" }}
                                className="text-[11px] flex items-center gap-1.5"
                              >
                                <span>İndirme Süresi</span>
                                {!hasSpeedHistory && (
                                  <span
                                    style={{ backgroundColor: "var(--bg-subtle)" }}
                                    className="px-1.5 py-0.5 rounded text-[10px]"
                                  >
                                    Tahmini
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-semibold tabular-nums">
                                {estimatedSeconds ? formatEstimatedSeconds(estimatedSeconds) : "—"}
                              </div>
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div style={{ color: "var(--text-secondary)" }} className="text-[11px]">
                              Ortalama Hız
                            </div>
                            <div className="text-xs font-medium">{avgSpeedMbps.toFixed(1)} MB/s</div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-4 min-w-0">
                    <div className="bento-card p-4 sm:p-5 rounded-2xl space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div
                          style={{
                            backgroundColor: "var(--bg-input)",
                            borderColor: "var(--border-subtle)",
                          }}
                          className="inline-flex p-1 rounded-xl border"
                        >
                          <button
                            type="button"
                            onClick={() => setMode("video")}
                            disabled={isDownloading || videoInfo.resolutions.length === 0}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              mode === "video"
                                ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/20"
                                : "hover:opacity-80"
                            } disabled:opacity-40`}
                            style={mode === "video" ? undefined : { color: "var(--text-secondary)" }}
                          >
                            <Film className="w-3.5 h-3.5" />
                            <span>Video</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode("audio")}
                            disabled={isDownloading}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              mode === "audio"
                                ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/20"
                                : "hover:opacity-80"
                            }`}
                            style={mode === "audio" ? undefined : { color: "var(--text-secondary)" }}
                          >
                            <Music className="w-3.5 h-3.5" />
                            <span>Sadece Ses</span>
                          </button>
                        </div>

                        {mode === "video" && videoInfo.maxHeight > 0 && (
                          <span style={{ color: "var(--text-secondary)" }} className="text-[11px] tabular-nums">
                            Kaynak Maksimum:{" "}
                            <strong style={{ color: "var(--text-primary)" }}>{videoInfo.maxHeight}p</strong>
                          </span>
                        )}
                      </div>

                      {mode === "video" ? (
                        <>
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span style={{ color: "var(--text-secondary)" }} className="text-xs font-semibold">
                                Çözünürlük Seçici
                              </span>
                              <span style={{ color: "var(--text-secondary)" }} className="text-[11px] tabular-nums">
                                144p — {selectedResolution?.label ?? `${videoInfo.maxHeight}p`}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {videoInfo.resolutions.map((res) => {
                                const active = selectedHeight === res.height;
                                const scaledSize =
                                  res.estimatedSize && cutEnabled && videoInfo.duration > 0
                                    ? Math.round(
                                        res.estimatedSize *
                                          Math.max(
                                            0.02,
                                            Math.min(1, (endSec - startSec) / videoInfo.duration)
                                          )
                                      )
                                    : res.estimatedSize;

                                return (
                                  <button
                                    key={res.height}
                                    type="button"
                                    disabled={isDownloading}
                                    onClick={() => setSelectedHeight(res.height)}
                                    style={
                                      active
                                        ? undefined
                                        : {
                                            backgroundColor: "var(--bg-input)",
                                            borderColor: "var(--border-subtle)",
                                          }
                                    }
                                    className={`relative text-left p-3 rounded-xl border transition-all cursor-pointer ${
                                      active
                                        ? "bg-gradient-to-br from-[#38BDF8]/20 via-[#6366F1]/20 to-[#8B5CF6]/15 border-sky-400/80 shadow-md shadow-sky-500/10"
                                        : "hover:opacity-90"
                                    } disabled:opacity-60`}
                                  >
                                    {res.isMax && (
                                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#A855F7] text-[10px] font-bold tracking-wide text-white shadow-sm">
                                        MAKS
                                      </span>
                                    )}
                                    <div className="text-sm font-semibold pr-11 tabular-nums">
                                      {res.label}
                                    </div>
                                    <div
                                      style={{ color: "var(--text-secondary)" }}
                                      className="mt-1 text-[11px] truncate tabular-nums"
                                    >
                                      {res.hint}
                                      {scaledSize ? ` · ${formatBytes(scaledSize)}` : ""}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div
                            className="space-y-2.5 pt-2 border-t"
                            style={{ borderColor: "var(--border-subtle)" }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <Gauge className="w-3.5 h-3.5 text-sky-400" />
                                <span style={{ color: "var(--text-secondary)" }} className="text-xs font-semibold">
                                  Kare Hızı (FPS)
                                </span>
                              </div>
                              <div
                                style={{ color: "var(--text-secondary)" }}
                                className="flex items-center gap-1.5 text-[11px]"
                              >
                                <span className="w-2 h-2 rounded-full bg-[#10B981] inline-block" />
                                <span>Doğal akış</span>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                              {FPS_OPTIONS.map((opt) => {
                                const active = selectedFps === opt.value;
                                const isNatural =
                                  opt.value !== "original" &&
                                  Boolean(selectedResolution?.nativeFpsList.includes(opt.value));

                                return (
                                  <button
                                    key={String(opt.value)}
                                    type="button"
                                    disabled={isDownloading}
                                    onClick={() => setSelectedFps(opt.value)}
                                    style={
                                      active
                                        ? undefined
                                        : {
                                            backgroundColor: "var(--bg-input)",
                                            borderColor: "var(--border-subtle)",
                                            color: "var(--text-primary)",
                                          }
                                    }
                                    className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer tabular-nums ${
                                      active
                                        ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] border-sky-400/70 text-white shadow-md shadow-indigo-500/20"
                                        : "hover:opacity-90"
                                    } disabled:opacity-60`}
                                  >
                                    <span>{opt.label}</span>
                                    {isNatural && (
                                      <span
                                        title="Doğal FPS"
                                        className="w-2 h-2 rounded-full bg-[#10B981] shrink-0"
                                      />
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            {selectedFps !== "original" && !isSelectedFpsNatural && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/12 border border-sky-400/30 text-[11px] text-sky-400">
                                <span>FFmpeg ile {selectedFps} FPS'ye dönüştürülecek</span>
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {AUDIO_OPTIONS.map((opt) => {
                            const active = selectedAudioFormat === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={isDownloading}
                                onClick={() => setSelectedAudioFormat(opt.id)}
                                style={
                                  active
                                    ? undefined
                                    : {
                                        backgroundColor: "var(--bg-input)",
                                        borderColor: "var(--border-subtle)",
                                      }
                                }
                                className={`relative text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                                  active
                                    ? "bg-gradient-to-br from-[#38BDF8]/20 via-[#6366F1]/20 to-[#8B5CF6]/15 border-sky-400/80 shadow-md"
                                    : "hover:opacity-90"
                                } disabled:opacity-60`}
                              >
                                <span
                                  style={{ backgroundColor: "var(--bg-subtle)" }}
                                  className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-sky-400"
                                >
                                  {opt.badge}
                                </span>
                                <div className="text-sm font-semibold">{opt.title}</div>
                                <div style={{ color: "var(--text-secondary)" }} className="mt-1 text-[11px]">
                                  {opt.subtitle}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="bento-card p-4 sm:p-5 rounded-2xl space-y-3.5">
                      <button
                        type="button"
                        onClick={handleSelectFolder}
                        disabled={isDownloading}
                        title={outputDir}
                        style={{
                          backgroundColor: "var(--bg-input)",
                          borderColor: "var(--border-subtle)",
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left min-w-0 hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                      >
                        <FolderOpen className="w-4 h-4 text-sky-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div style={{ color: "var(--text-secondary)" }} className="text-[10px] uppercase tracking-wider">
                            Kayıt Klasörü
                          </div>
                          <div className="text-xs font-medium truncate">
                            {outputDir || "Klasör seçilmedi"}
                          </div>
                        </div>
                      </button>

                      <div
                        style={{ color: "var(--text-secondary)" }}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums px-1"
                      >
                        <span>
                          Tahmini boyut:{" "}
                          <strong style={{ color: "var(--text-primary)" }}>
                            {formatBytes(estimatedBytes)}
                          </strong>
                        </span>
                        <span>
                          Tahmini süre:{" "}
                          <strong className="text-sky-400">
                            {estimatedSeconds ? formatEstimatedSeconds(estimatedSeconds) : "—"}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
                        {!isDownloading ? (
                          <button
                            type="button"
                            onClick={handleStartDownload}
                            disabled={Boolean(cutEnabled && cutValidationError)}
                            className="flex-1 flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
                            style={{
                              background:
                                "linear-gradient(135deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)",
                            }}
                          >
                            <Download className="w-4 h-4" />
                            <span>İndir</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleCancelDownload}
                            className="flex-1 flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold text-white bg-[#F43F5E] hover:bg-[#F43F5E]/90 shadow-lg shadow-rose-500/20 transition-all cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>İptal Et</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleAddToQueue}
                          disabled={Boolean(cutEnabled && cutValidationError)}
                          style={{
                            backgroundColor: "var(--bg-subtle)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--text-primary)",
                          }}
                          className="sm:w-auto flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-xs font-semibold border hover:opacity-90 transition-all disabled:opacity-50 cursor-pointer"
                        >
                          <ListPlus className="w-4 h-4 text-sky-400" />
                          <span>Kuyruğa Ekle</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          )}

          {activeTab === "queue" && (
            <div className="max-w-5xl w-full mx-auto space-y-4 animate-fade-slide-up">
              <div className="bento-card p-5 rounded-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold">İndirme Kuyruğu</h2>
                    <p style={{ color: "var(--text-secondary)" }} className="text-xs">
                      Sıraya eklenen video ve ses indirmelerini buradan yönetebilirsiniz
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {waitingQueueCount > 0 && (
                      <button
                        type="button"
                        onClick={handleStartQueue}
                        disabled={isDownloading}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#A855F7] hover:brightness-110 disabled:opacity-50 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Kuyruğu Başlat ({waitingQueueCount})</span>
                      </button>
                    )}
                    {isDownloading && (
                      <button
                        type="button"
                        onClick={handleCancelDownload}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-[#F43F5E] cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Durdur</span>
                      </button>
                    )}
                    {queue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setQueue([])}
                        disabled={isProcessingQueue}
                        style={{ color: "var(--text-secondary)" }}
                        className="px-3 py-2 rounded-xl text-xs hover:text-[#F43F5E] transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        Temizle
                      </button>
                    )}
                  </div>
                </div>

                {isDownloading && (
                  <div className="p-3.5 rounded-xl border border-sky-400/30 bg-sky-500/10 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                      <span>
                        {progress.etaSeconds !== null
                          ? formatLiveCountdown(progress.etaSeconds)
                          : progress.stage}
                      </span>
                      <span>
                        %{progress.percent.toFixed(1)} • {progress.speed}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-500/20 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${Math.min(100, Math.max(2, progress.percent))}%`,
                          background: "linear-gradient(90deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)",
                        }}
                      />
                    </div>
                  </div>
                )}

                {queue.length === 0 ? (
                  <p style={{ color: "var(--text-secondary)" }} className="text-xs py-10 text-center">
                    Kuyrukta bekleyen öğe yok. Ana Sayfa üzerinden "Kuyruğa Ekle" butonunu kullanabilirsiniz.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          backgroundColor: "var(--bg-input)",
                          borderColor: "var(--border-subtle)",
                        }}
                        className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border"
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-2.5">
                          <span className="text-xs font-semibold truncate">{item.title}</span>
                          <span className="shrink-0 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/25 text-[10px] font-semibold text-sky-400">
                            {item.badge}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`text-xs font-medium ${
                              item.status === "completed"
                                ? "text-[#10B981]"
                                : item.status === "error"
                                ? "text-[#F43F5E]"
                                : item.status === "downloading"
                                ? "text-sky-400"
                                : "text-slate-400"
                            }`}
                          >
                            {item.status === "waiting"
                              ? "Bekliyor"
                              : item.status === "downloading"
                              ? "İndiriliyor..."
                              : item.status === "completed"
                              ? "Tamamlandı"
                              : "Hata"}
                          </span>
                          {item.status !== "downloading" && (
                            <button
                              type="button"
                              onClick={() =>
                                setQueue((prev) => prev.filter((q) => q.id !== item.id))
                              }
                              style={{ color: "var(--text-secondary)" }}
                              className="p-1.5 rounded-lg hover:text-[#F43F5E] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "completed" && (
            <div className="max-w-5xl w-full mx-auto space-y-4 animate-fade-slide-up">
              <div className="bento-card p-5 rounded-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">Tamamlanan İndirmeler</h2>
                    <p style={{ color: "var(--text-secondary)" }} className="text-xs">
                      İndirilen dosyaları doğrudan açabilir veya klasörde gösterebilirsiniz
                    </p>
                  </div>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      style={{ color: "var(--text-secondary)" }}
                      className="text-xs hover:text-[#F43F5E] transition-colors cursor-pointer"
                    >
                      Geçmişi Temizle
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <p style={{ color: "var(--text-secondary)" }} className="text-xs py-10 text-center">
                    Henüz tamamlanmış bir indirme yok.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          backgroundColor: "var(--bg-input)",
                          borderColor: "var(--border-subtle)",
                        }}
                        className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold truncate">{item.title}</span>
                            <span className="shrink-0 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/25 text-[10px] font-semibold text-sky-400">
                              {item.badge}
                            </span>
                            {item.isCut && (
                              <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-[10px] font-medium text-indigo-400">
                                <Scissors className="w-2.5 h-2.5" />
                                Kesit
                              </span>
                            )}
                          </div>
                          <div
                            style={{ color: "var(--text-secondary)" }}
                            className="flex items-center gap-2 mt-1 text-[11px] tabular-nums"
                          >
                            <span>{formatExactBytes(item.fileSize)}</span>
                            {item.elapsedSeconds && (
                              <>
                                <span>•</span>
                                <span>{item.elapsedSeconds} sn</span>
                              </>
                            )}
                            <span>•</span>
                            <span>{formatDateTr(item.downloadedAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRevealInFolder(item.filePath)}
                            title="Klasörde Göster"
                            style={{ color: "var(--text-secondary)" }}
                            className="p-2 rounded-lg hover:text-sky-400 hover:bg-sky-500/10 transition-colors cursor-pointer"
                          >
                            <FolderOpen className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenFile(item.filePath)}
                            title="Dosyayı Aç"
                            style={{ color: "var(--text-secondary)" }}
                            className="p-2 rounded-lg hover:text-[#10B981] hover:bg-[#10B981]/10 transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setHistory((prev) => prev.filter((h) => h.id !== item.id))
                            }
                            title="Listeden Sil"
                            style={{ color: "var(--text-secondary)" }}
                            className="p-2 rounded-lg hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
