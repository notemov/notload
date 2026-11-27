import { useState } from "react";
import { ChevronUp, ChevronDown, FolderOpen, Trash2, History, Scissors } from "lucide-react";
import { HistoryItem } from "../types";
import { formatDateTr, formatExactBytes } from "../utils/format";

interface HistoryDrawerProps {
  items: HistoryItem[];
  onReveal: (path: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export function HistoryDrawer({
  items,
  onReveal,
  onRemove,
  onClearAll,
}: HistoryDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <section className="shrink-0 border-t border-white/[0.08] bg-[#10131B]/95 backdrop-blur-md">
      <div className="px-5 py-2.5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <History className="w-3.5 h-3.5 text-indigo-400" />
          <span>Son İndirilenler</span>
          <span className="px-1.5 py-0.5 rounded-full bg-white/[0.07] text-[11px] text-slate-300 tabular-nums">
            {items.length}
          </span>
          {isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {isOpen && items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] text-slate-400 hover:text-[#F43F5E] transition-colors cursor-pointer"
          >
            Geçmişi Temizle
          </button>
        )}
      </div>

      {isOpen && (
        <div className="max-h-44 overflow-y-auto px-5 pb-3 space-y-1.5">
          {items.length === 0 ? (
            <p className="text-xs text-slate-500 py-3 text-center">
              Henüz tamamlanmış bir indirme yok.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.06] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-200 truncate">
                      {item.title}
                    </span>
                    <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-[10px] font-medium text-indigo-300">
                      {item.badge}
                    </span>
                    {item.isCut && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/25 text-[10px] font-medium text-sky-300">
                        <Scissors className="w-2.5 h-2.5" />
                        Kesit
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400 tabular-nums">
                    <span>{formatExactBytes(item.fileSize)}</span>
                    <span>•</span>
                    <span>{formatDateTr(item.downloadedAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onReveal(item.filePath)}
                    title="Klasörde Göster"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-indigo-500/10 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    title="Listeden Sil"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
