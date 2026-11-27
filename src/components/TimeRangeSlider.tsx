import { useEffect, useState } from "react";
import { Scissors, AlertCircle } from "lucide-react";
import { formatDuration, parseTimeInput } from "../utils/format";

interface TimeRangeSliderProps {
  duration: number;
  startSec: number;
  endSec: number;
  onChange: (start: number, end: number) => void;
  validationError: string | null;
}

export function TimeRangeSlider({
  duration,
  startSec,
  endSec,
  onChange,
  validationError,
}: TimeRangeSliderProps) {
  const safeDuration = Math.max(1, Math.floor(duration));
  const [startText, setStartText] = useState(formatDuration(startSec));
  const [endText, setEndText] = useState(formatDuration(endSec));

  useEffect(() => {
    setStartText(formatDuration(startSec));
  }, [startSec]);

  useEffect(() => {
    setEndText(formatDuration(endSec));
  }, [endSec]);

  const startPercent = Math.min(100, Math.max(0, (startSec / safeDuration) * 100));
  const endPercent = Math.min(100, Math.max(0, (endSec / safeDuration) * 100));
  const clipDuration = Math.max(0, endSec - startSec);

  const handleStartSlider = (val: number) => {
    const clamped = Math.min(val, endSec - 1);
    onChange(Math.max(0, clamped), endSec);
  };

  const handleEndSlider = (val: number) => {
    const clamped = Math.max(val, startSec + 1);
    onChange(startSec, Math.min(safeDuration, clamped));
  };

  const commitStartText = () => {
    const parsed = parseTimeInput(startText);
    if (parsed !== null && parsed >= 0 && parsed < endSec && parsed <= safeDuration) {
      onChange(parsed, endSec);
    } else if (parsed !== null) {
      onChange(parsed, endSec);
    } else {
      setStartText(formatDuration(startSec));
    }
  };

  const commitEndText = () => {
    const parsed = parseTimeInput(endText);
    if (parsed !== null) {
      onChange(startSec, parsed);
    } else {
      setEndText(formatDuration(endSec));
    }
  };

  return (
    <div className="mt-3 pt-3 border-t border-white/[0.07] space-y-3 animate-fade-slide-up">

      <div className="relative h-8 flex items-center select-none">

        <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden relative">

          <div
            className="absolute top-0 bottom-0 rounded-full"
            style={{
              left: `${startPercent}%`,
              width: `${Math.max(0, endPercent - startPercent)}%`,
              background: "linear-gradient(90deg, #38BDF8 0%, #A5B4FC 100%)",
              boxShadow: "0 0 14px rgba(56, 189, 248, 0.5)",
            }}
          />
        </div>

        <input
          type="range"
          min={0}
          max={safeDuration}
          step={1}
          value={Math.min(startSec, safeDuration)}
          onChange={(e) => handleStartSlider(Number(e.target.value))}
          className="notload-range-input absolute inset-0 w-full h-full z-20"
          aria-label="Başlangıç zamanı"
        />

        <input
          type="range"
          min={0}
          max={safeDuration}
          step={1}
          value={Math.min(endSec, safeDuration)}
          onChange={(e) => handleEndSlider(Number(e.target.value))}
          className="notload-range-input absolute inset-0 w-full h-full z-20"
          aria-label="Bitiş zamanı"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Başlangıç</span>
            <input
              type="text"
              value={startText}
              onChange={(e) => setStartText(e.target.value)}
              onBlur={commitStartText}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitStartText();
              }}
              placeholder="00:00"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
              className="w-20 px-2.5 py-1.5 rounded-lg border focus:border-sky-400/70 focus:outline-none text-xs font-medium text-center tabular-nums transition-colors"
            />
          </label>

          <span className="text-slate-500 text-xs">→</span>

          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Bitiş</span>
            <input
              type="text"
              value={endText}
              onChange={(e) => setEndText(e.target.value)}
              onBlur={commitEndText}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitEndText();
              }}
              placeholder={formatDuration(safeDuration)}
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
              className="w-20 px-2.5 py-1.5 rounded-lg border focus:border-sky-400/70 focus:outline-none text-xs font-medium text-center tabular-nums transition-colors"
            />
          </label>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-400/25 text-xs text-sky-300 tabular-nums">
          <Scissors className="w-3.5 h-3.5 text-sky-400" />
          <span>Seçili kesit: {formatDuration(clipDuration)}</span>
        </div>
      </div>

      {validationError && (
        <div className="flex items-center gap-1.5 text-xs text-[#F43F5E]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  );
}
