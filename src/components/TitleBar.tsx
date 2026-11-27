import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Copy, X, RefreshCw } from "lucide-react";
import logoImg from "../assets/logo.png";

interface TitleBarProps {
  isUpdatingEngine: boolean;
  onUpdateEngine: () => void;
}

export function TitleBar({ isUpdatingEngine, onUpdateEngine }: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    appWindow.isMaximized().then(setIsMaximized).catch(() => {});

    const unlistenPromise = appWindow.onResized(() => {
      appWindow.isMaximized().then(setIsMaximized).catch(() => {});
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  const handleMinimize = () => {
    getCurrentWindow().minimize().catch(() => {});
  };

  const handleToggleMaximize = async () => {
    const win = getCurrentWindow();
    await win.toggleMaximize().catch(() => {});
    const max = await win.isMaximized().catch(() => false);
    setIsMaximized(max);
  };

  const handleClose = () => {
    getCurrentWindow().close().catch(() => {});
  };

  return (
    <header
      data-tauri-drag-region
      className="h-11 shrink-0 flex items-center justify-between px-4 border-b border-white/[0.06] bg-[#0B0D12]/90 backdrop-blur-md select-none z-30"
    >

      <div
        data-tauri-drag-region
        className="flex items-center gap-2.5 pointer-events-none"
      >
        <img
          src={logoImg}
          alt="notload"
          className="w-6 h-6 rounded-md object-cover shadow-sm shadow-indigo-500/20"
        />
        <span className="text-[15px] font-semibold tracking-wide lowercase text-slate-100">
          notload
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onUpdateEngine}
          disabled={isUpdatingEngine}
          title="yt-dlp motorunu güncelle"
          className="mr-2 flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] transition-all disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-indigo-400 ${
              isUpdatingEngine ? "animate-spin" : ""
            }`}
          />
          <span>{isUpdatingEngine ? "Güncelleniyor..." : "Motoru Güncelle"}</span>
        </button>

        <button
          type="button"
          onClick={handleMinimize}
          aria-label="Küçült"
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.07] transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleToggleMaximize}
          aria-label={isMaximized ? "Küçült" : "Tam Ekran"}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.07] transition-colors cursor-pointer"
        >
          {isMaximized ? (
            <Copy className="w-3.5 h-3.5" />
          ) : (
            <Square className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Kapat"
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#F43F5E]/90 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
