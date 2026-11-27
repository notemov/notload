import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Copy, X, RefreshCw, Sun, Moon } from "lucide-react";
import piconImg from "../assets/picon.png";

interface TitleBarProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  isUpdatingEngine: boolean;
  onUpdateEngine: () => void;
}

export function TitleBar({
  theme,
  onToggleTheme,
  isUpdatingEngine,
  onUpdateEngine,
}: TitleBarProps) {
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
      style={{
        backgroundColor: "var(--bg-sidebar)",
        borderColor: "var(--border-subtle)",
      }}
      className="h-11 shrink-0 flex items-center justify-between px-4 border-b backdrop-blur-md select-none z-30"
    >
      <div
        data-tauri-drag-region
        className="flex items-center gap-2.5 pointer-events-none"
      >
        <img
          src={piconImg}
          alt="notload"
          className="w-6 h-6 rounded-md object-cover shadow-sm"
        />
        <span
          style={{ color: "var(--text-primary)" }}
          className="text-[15px] font-semibold tracking-wide lowercase"
        >
          notload
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Beyaz Temaya Geç" : "Siyah Temaya Geç"}
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border hover:opacity-90 transition-all cursor-pointer"
        >
          {theme === "dark" ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Beyaz Tema</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-indigo-500" />
              <span className="hidden sm:inline">Siyah Tema</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onUpdateEngine}
          disabled={isUpdatingEngine}
          title="yt-dlp motorunu güncelle"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
          className="mr-1.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border hover:opacity-90 transition-all disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-sky-400 ${
              isUpdatingEngine ? "animate-spin" : ""
            }`}
          />
          <span className="hidden sm:inline">
            {isUpdatingEngine ? "Güncelleniyor..." : "Motoru Güncelle"}
          </span>
        </button>

        <button
          type="button"
          onClick={handleMinimize}
          aria-label="Küçült"
          style={{ color: "var(--text-secondary)" }}
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleToggleMaximize}
          aria-label={isMaximized ? "Küçült" : "Tam Ekran"}
          style={{ color: "var(--text-secondary)" }}
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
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
          style={{ color: "var(--text-secondary)" }}
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:text-white hover:bg-[#F43F5E]/90 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
