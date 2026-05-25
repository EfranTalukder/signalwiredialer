"use client";

import { Delete } from "lucide-react";

const keys = [
  ["1", ""],
  ["2", "ABC"],
  ["3", "DEF"],
  ["4", "GHI"],
  ["5", "JKL"],
  ["6", "MNO"],
  ["7", "PQRS"],
  ["8", "TUV"],
  ["9", "WXYZ"],
  ["*", ""],
  ["0", "+"],
  ["#", ""],
];

export default function Dialpad({
  onPress,
  onBackspace,
}: {
  onPress: (digit: string) => void;
  onBackspace: () => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {keys.map(([d, sub]) => (
        <button
          key={d}
          type="button"
          onClick={() => onPress(d)}
          className="aspect-square min-h-[60px] rounded-2xl bg-elevated hover:bg-border/80 active:scale-[0.93] flex flex-col items-center justify-center select-none touch-manipulation transition-all duration-150 ease-premium"
        >
          <span className="text-2xl sm:text-3xl font-medium leading-none">{d}</span>
          {sub && (
            <span className="text-[9px] tracking-[0.2em] text-muted mt-1 font-medium">
              {sub}
            </span>
          )}
        </button>
      ))}
      <div />
      <button
        type="button"
        onClick={onBackspace}
        className="aspect-square min-h-[60px] rounded-2xl bg-elevated hover:bg-border/80 active:scale-[0.93] flex items-center justify-center text-muted hover:text-text touch-manipulation transition-all duration-150 ease-premium"
        aria-label="Backspace"
      >
        <Delete size={22} />
      </button>
      <div />
    </div>
  );
}
