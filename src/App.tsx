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
} from "lucide-react";

import { TitleBar } from "./components/TitleBar";
import { TimeRangeSlider } from "./components/TimeRangeSlider";
import { HistoryDrawer } from "./components/HistoryDrawer";
import {
  AudioFormat,
  DownloadMode,
  DownloadProgressPayload,
  DownloadResult,
  HistoryItem,
  ToastNotification,
  VideoInfo,
} from "./types";
import {
  extractUrlFromText,
  formatBytes,
  formatDuration,
  formatExactBytes,
} from "./utils/format";

const STORAGE_DIR_KEY = "notload_output_dir";
const STORAGE_HISTORY_KEY = "notload_download_history";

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

export default function App() {
  const [urlInput, setUrlInput] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);

  const [mode, setMode] = useState<DownloadMode>("video");
  const [selectedFormatId, setSelectedFormatId] = useState<string>("");
  const [selectedAudioFormat, setSelectedAudioFormat] = useState<AudioFormat>("mp3");

  const [cutEnabled, setCutEnabled] = useState(false);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);

  const [outputDir, setOutputDir] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgressPayload>({
    percent: 0,
    speed: "—",
    eta: "—",
    stage: "Hazırlanıyor...",
  });
  const [downloadResult, setDownloadResult] = useState<DownloadResult | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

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

      setIsAnalyzing(true);
      setAnalyzeError(null);
      setDownloadResult(null);
      setDownloadError(null);
      setToasts((prev) => prev.filter((t) => t.type !== "clipboard"));

      try {
        const info = await invoke<VideoInfo>("analyze_url", { url: urlToAnalyze });
        setVideoInfo(info);
        if (info.formats.length > 0) {
          const best = info.formats.find((f) => f.isBest) ?? info.formats[0];
          setSelectedFormatId(best.id);
          setMode("video");
        } else {
          setSelectedFormatId("");
          setMode("audio");
        }
        const dur = Math.max(0, Math.floor(info.duration));
        setCutEnabled(false);
        setStartSec(0);
        setEndSec(dur);
      } catch (err) {
        const message = typeof err === "string" ? err : "Video analiz edilirken bir hata oluştu.";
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
              message: "Yalnızca tarayıcı bağlantısı veya link içeren .txt dosyası bırakabilirsiniz.",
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
    const uriList = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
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
        const cleaned = text.trim();
        setUrlInput(cleaned);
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

  const selectedFormat = useMemo(
    () => videoInfo?.formats.find((f) => f.id === selectedFormatId) ?? null,
    [videoInfo, selectedFormatId]
  );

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
      eta: "—",
      stage: cutEnabled ? "Kesit indiriliyor ve işleniyor..." : "İndirme başlatılıyor...",
    });

    try {
      const res = await invoke<DownloadResult>("start_download", {
        options: {
          url: videoInfo.url,
          mode,
          formatId: mode === "video" ? selectedFormatId : null,
          hasAudio: mode === "video" ? selectedFormat?.hasAudio ?? false : null,
          audioFormat: mode === "audio" ? selectedAudioFormat : null,
          outputDir,
          cutEnabled,
          startSec: cutEnabled ? startSec : null,
          endSec: cutEnabled ? endSec : null,
        },
      });

      setDownloadResult(res);
      const badge =
        mode === "audio"
          ? selectedAudioFormat.toUpperCase()
          : selectedFormat?.label ?? "Video";

      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          title: videoInfo.title,
          badge,
          isCut: cutEnabled,
          filePath: res.filePath,
          fileSize: res.fileSize,
          downloadedAt: new Date().toISOString(),
        },
        ...prev,
      ]);

      addToast({
        type: "success",
        message: "İndirme başarıyla tamamlandı!",
      });
    } catch (err) {
      const msg = typeof err === "string" ? err : "İndirme sırasında bir hata oluştu.";
      setDownloadError(msg);
    } finally {
      setIsDownloading(false);
    }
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

  return (
    <div
      onDragOver={handleHtmlDragOver}
      onDragLeave={handleHtmlDragLeave}
      onDrop={handleHtmlDrop}
      className={`h-screen w-screen flex flex-col bg-[#0B0D12] text-slate-100 relative overflow-hidden transition-shadow duration-300 ${
        isDraggingOver ? "ring-2 ring-inset ring-purple-500/70" : ""
      }`}
    >

      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 45% at 50% 0%, rgba(99, 102, 241, 0.12) 0%, rgba(139, 92, 246, 0.06) 45%, transparent 80%)",
        }}
      />

      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-3 z-40 rounded-2xl border-2 border-dashed border-purple-400/70 bg-purple-500/[0.06] backdrop-blur-[2px] flex items-center justify-center">
          <div className="px-6 py-4 rounded-2xl bg-[#141821]/95 border border-purple-400/30 shadow-2xl flex items-center gap-3">
            <UploadCloud className="w-6 h-6 text-purple-400 animate-bounce" />
            <span className="text-sm font-medium text-purple-100">
              Video bağlantısını veya .txt dosyasını buraya bırakın
            </span>
          </div>
        </div>
      )}

      <TitleBar
        isUpdatingEngine={isUpdatingEngine}
        onUpdateEngine={handleUpdateEngine}
      />

      <div className="fixed top-14 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border backdrop-blur-md shadow-xl animate-fade-slide-up ${
              toast.type === "success"
                ? "bg-[#10B981]/15 border-[#10B981]/35 text-emerald-100"
                : toast.type === "error"
                ? "bg-[#F43F5E]/15 border-[#F43F5E]/35 text-rose-100"
                : toast.type === "clipboard"
                ? "bg-[#141821]/95 border-indigo-500/40 text-slate-100 shadow-indigo-500/15"
                : "bg-[#141821]/95 border-white/10 text-slate-200"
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
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white hover:brightness-110 transition cursor-pointer"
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
                className="p-1 rounded-md text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <main className="relative z-10 flex-1 overflow-y-auto px-6 py-5 flex flex-col">
        {!videoInfo && !isAnalyzing ? (

          <div className="flex-1 flex flex-col items-center justify-center max-w-2xl w-full mx-auto animate-fade-slide-up">
            <div className="w-full p-7 rounded-2xl border border-dashed border-white/[0.14] bg-[#141821]/60 backdrop-blur-xl shadow-2xl">
              <div className="text-center mb-6">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-400/20 text-xs font-medium text-indigo-300 mb-3">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ultra Hızlı Video & Ses İndirici</span>
                </div>
                <h1 className="text-xl font-semibold text-white tracking-tight">
                  İndirmek istediğiniz bağlantıyı girin
                </h1>
                <p className="text-xs text-slate-400 mt-1.5">
                  Bağlantıyı yapıştırın ya da tarayıcıdan bir link veya .txt dosyası sürükleyip bırakın
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAnalyze();
                }}
                className="flex items-center gap-2.5"
              >
                <div className="relative flex-1 flex items-center">
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (analyzeError) setAnalyzeError(null);
                    }}
                    placeholder="YouTube, TikTok, Instagram, X, Twitch, Reddit... video linkini yapıştır"
                    className="w-full pl-4 pr-24 py-3.5 rounded-xl bg-[#0B0D12]/90 border border-white/[0.1] focus:border-indigo-500/70 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={handlePasteButton}
                    className="absolute right-2 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] transition-colors cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Yapıştır</span>
                  </button>
                </div>

                <button
                  type="submit"
                  className="shrink-0 flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
                  style={{
                    background: "linear-gradient(135deg, #6366F1 0%, #8B5CF6 50%, #A855F7 100%)",
                  }}
                >
                  <Search className="w-4 h-4" />
                  <span>Analiz Et</span>
                </button>
              </form>

              {analyzeError && (
                <div className="mt-4 flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#F43F5E]/12 border border-[#F43F5E]/30 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-[#F43F5E] shrink-0" />
                  <span>{analyzeError}</span>
                </div>
              )}
            </div>
          </div>
        ) : isAnalyzing ? (

          <div className="max-w-3xl w-full mx-auto space-y-4 animate-fade-slide-up">
            <div className="p-5 rounded-2xl bg-[#141821]/85 border border-white/[0.08] flex gap-4">
              <div className="w-44 h-26 rounded-xl bg-white/[0.06] animate-pulse shrink-0" />
              <div className="flex-1 space-y-3 py-1">
                <div className="h-4 w-24 rounded-md bg-white/[0.08] animate-pulse" />
                <div className="h-5 w-4/5 rounded-md bg-white/[0.08] animate-pulse" />
                <div className="h-4 w-1/3 rounded-md bg-white/[0.06] animate-pulse" />
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-[#141821]/85 border border-white/[0.08] space-y-3">
              <div className="h-9 w-56 rounded-xl bg-white/[0.06] animate-pulse" />
              <div className="grid grid-cols-3 gap-2.5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-16 rounded-xl bg-white/[0.05] animate-pulse" />
                ))}
              </div>
            </div>
            <p className="text-center text-xs text-slate-400">
              Video bilgileri ve mevcut kaliteler analiz ediliyor...
            </p>
          </div>
        ) : videoInfo ? (

          <div className="max-w-3xl w-full mx-auto space-y-4 pb-2 animate-fade-slide-up">

            <div className="p-4 rounded-2xl bg-[#141821]/85 backdrop-blur-xl border border-white/[0.08] flex gap-4 items-start">
              <div className="relative w-44 aspect-video rounded-xl overflow-hidden bg-black/40 shrink-0 border border-white/[0.06]">
                {videoInfo.thumbnail ? (
                  <img
                    src={videoInfo.thumbnail}
                    alt={videoInfo.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-600">
                    <Film className="w-8 h-8" />
                  </div>
                )}
                {videoInfo.duration > 0 && (
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-[11px] font-semibold text-white tabular-nums">
                    {formatDuration(videoInfo.duration)}
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-[11px] font-semibold text-indigo-300">
                    {videoInfo.platform}
                  </span>
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={isDownloading}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Yeni Link</span>
                  </button>
                </div>

                <h2 className="mt-1.5 text-sm font-semibold text-white line-clamp-2 leading-snug">
                  {videoInfo.title}
                </h2>
                <p className="mt-1 text-xs text-slate-400 truncate">{videoInfo.uploader}</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#141821]/85 backdrop-blur-xl border border-white/[0.08] space-y-4">

              <div className="inline-flex p-1 rounded-xl bg-[#0B0D12]/90 border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setMode("video")}
                  disabled={isDownloading || videoInfo.formats.length === 0}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    mode === "video"
                      ? "bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/25"
                      : "text-slate-400 hover:text-slate-200"
                  } disabled:opacity-40`}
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
                      ? "bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/25"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Sadece Ses</span>
                </button>
              </div>

              {mode === "video" ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {videoInfo.formats.map((fmt) => {
                    const active = selectedFormatId === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        disabled={isDownloading}
                        onClick={() => setSelectedFormatId(fmt.id)}
                        className={`relative text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? "bg-indigo-500/15 border-indigo-400/70 shadow-md shadow-indigo-500/10"
                            : "bg-[#0B0D12]/60 border-white/[0.07] hover:border-white/[0.16] hover:bg-white/[0.04]"
                        } disabled:opacity-60`}
                      >
                        {fmt.isBest && (
                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-[10px] font-semibold text-white">
                            En İyi
                          </span>
                        )}
                        <div className="text-sm font-semibold text-white pr-10 tabular-nums">
                          {fmt.label}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                          <span>{formatBytes(fmt.filesize)}</span>
                          <span>•</span>
                          <span className="text-slate-300">{fmt.codec}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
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
                        className={`relative text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? "bg-indigo-500/15 border-indigo-400/70 shadow-md shadow-indigo-500/10"
                            : "bg-[#0B0D12]/60 border-white/[0.07] hover:border-white/[0.16] hover:bg-white/[0.04]"
                        } disabled:opacity-60`}
                      >
                        <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-medium text-indigo-300">
                          {opt.badge}
                        </span>
                        <div className="text-sm font-semibold text-white">{opt.title}</div>
                        <div className="mt-1 text-[11px] text-slate-400">{opt.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              )}

              {videoInfo.duration > 1 && (
                <div className="pt-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Scissors className="w-4 h-4 text-sky-400" />
                      <span className="text-xs font-medium text-slate-200">
                        Belirli bir aralığı indir
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cutEnabled}
                      disabled={isDownloading}
                      onClick={() => setCutEnabled((prev) => !prev)}
                      className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                        cutEnabled ? "bg-sky-500" : "bg-white/[0.12]"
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
            </div>

            <div className="p-4 rounded-2xl bg-[#141821]/85 backdrop-blur-xl border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSelectFolder}
                disabled={isDownloading}
                title={outputDir}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0B0D12]/80 hover:bg-[#0B0D12] border border-white/[0.08] hover:border-white/[0.16] text-left max-w-md min-w-0 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Kayıt Klasörü
                  </div>
                  <div className="text-xs font-medium text-slate-200 truncate">
                    {outputDir || "Klasör seçilmedi"}
                  </div>
                </div>
              </button>

              {!isDownloading ? (
                <button
                  type="button"
                  onClick={handleStartDownload}
                  disabled={Boolean(cutEnabled && cutValidationError)}
                  className="flex items-center gap-2 px-7 py-3 rounded-xl text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
                  style={{
                    background: "linear-gradient(135deg, #6366F1 0%, #8B5CF6 50%, #A855F7 100%)",
                  }}
                >
                  <Download className="w-4 h-4" />
                  <span>İndir</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelDownload}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-[#F43F5E] hover:bg-[#F43F5E]/90 shadow-lg shadow-rose-500/20 transition-all cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>İptal Et</span>
                </button>
              )}
            </div>

            {isDownloading && (
              <div className="p-4 rounded-2xl bg-[#141821]/90 border border-indigo-500/30 space-y-2.5 animate-fade-slide-up">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-indigo-200">{progress.stage}</span>
                  <span className="font-semibold text-white tabular-nums">
                    %{progress.percent.toFixed(1)}
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, Math.max(2, progress.percent))}%`,
                      background: "linear-gradient(90deg, #6366F1 0%, #8B5CF6 50%, #38BDF8 100%)",
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>Hız: {progress.speed}</span>
                  <span>Kalan Süre: {progress.eta}</span>
                </div>
              </div>
            )}

            {downloadError && !isDownloading && (
              <div className="p-4 rounded-2xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 flex items-center gap-2.5 text-xs text-rose-200 animate-fade-slide-up">
                <AlertTriangle className="w-4 h-4 text-[#F43F5E] shrink-0" />
                <span>{downloadError}</span>
              </div>
            )}

            {downloadResult && !isDownloading && (
              <div className="p-4 rounded-2xl bg-[#10B981]/12 border border-[#10B981]/35 flex flex-wrap items-center justify-between gap-3 animate-fade-slide-up">
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-emerald-200">
                      İndirme Tamamlandı ({formatExactBytes(downloadResult.fileSize)})
                    </div>
                    <div className="text-[11px] text-emerald-100/75 truncate max-w-md">
                      {downloadResult.filePath}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRevealInFolder(downloadResult.filePath)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-100 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Klasörde Göster</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenFile(downloadResult.filePath)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-[#10B981] hover:bg-[#10B981]/90 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Dosyayı Aç</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>

      <HistoryDrawer
        items={history}
        onReveal={handleRevealInFolder}
        onRemove={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
        onClearAll={() => setHistory([])}
      />
    </div>
  );
}
