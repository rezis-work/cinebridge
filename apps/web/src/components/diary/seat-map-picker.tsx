"use client";

import React from "react";
import { Armchair, Sparkles } from "lucide-react";

interface SeatMapPickerProps {
  value: string;
  onChange: (seatLabel: string) => void;
}

const ROWS = ["A", "B", "C", "D", "E", "F", "G", "H", "J"] as const;
const SEATS_PER_ROW = 12;

const QUICK_ZONES = [
  { label: "Center Sweet Spot", seat: "Row F, Seat 6" },
  { label: "Front Immersion", seat: "Row C, Seat 6" },
  { label: "Back Row", seat: "Row J, Seat 7" },
  { label: "VIP Lounge", seat: "VIP Row G, Seat 6" },
];

function parseSeatCoord(label: string): { row: string; num: number } | null {
  const m = label.match(/Row\s*([A-J])[^0-9]*(\d{1,2})/i) || label.match(/^([A-J])[-\s]?(\d{1,2})$/i);
  if (!m) return null;
  return { row: m[1]!.toUpperCase(), num: Number(m[2]) };
}

export function SeatMapPicker({ value, onChange }: SeatMapPickerProps) {
  const parsed = parseSeatCoord(value);

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#080b12] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Armchair className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span className="text-xs font-bold text-white">Interactive Seat Map</span>
        </div>
        {value && (
          <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
            {value}
          </span>
        )}
      </div>

      {/* Quick Zone 1-Tap Chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_ZONES.map((zone) => {
          const active = value.toLowerCase() === zone.seat.toLowerCase();
          return (
            <button
              key={zone.label}
              type="button"
              onClick={() => onChange(zone.seat)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                active
                  ? "border-amber-400 bg-amber-400 text-slate-950"
                  : "border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/45 hover:text-white"
              }`}
            >
              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
              {zone.label}
            </button>
          );
        })}
      </div>

      {/* Curved Cinema Screen Arc */}
      <div className="pt-2">
        <div className="mx-auto max-w-sm">
          <div className="h-2 w-full rounded-t-[100%] bg-gradient-to-r from-amber-500/20 via-amber-300/80 to-amber-500/20" />
          <p className="mt-1 text-center text-[9px] font-bold uppercase tracking-[0.35em] text-slate-500">
            Screen
          </p>
        </div>
      </div>

      {/* Mini Auditorium Seat Grid */}
      <div className="overflow-x-auto pb-1">
        <div className="mx-auto flex w-fit flex-col gap-1.5">
          {ROWS.map((row) => {
            const isSweetRow = row === "E" || row === "F" || row === "G";
            return (
              <div key={row} className="flex items-center gap-1">
                <span className="w-4 text-center font-mono text-[10px] font-bold text-slate-500">
                  {row}
                </span>
                {Array.from({ length: SEATS_PER_ROW }, (_, i) => i + 1).map((num) => {
                  const isSelected = parsed?.row === row && parsed?.num === num;
                  const isSweetSeat = isSweetRow && num >= 4 && num <= 9;
                  return (
                    <React.Fragment key={num}>
                      {num === 7 && <span className="w-2.5" aria-hidden="true" />}
                      <button
                        type="button"
                        onClick={() => onChange(`Row ${row}, Seat ${num}`)}
                        title={`Row ${row}, Seat ${num}`}
                        aria-label={`Select Row ${row}, Seat ${num}`}
                        aria-pressed={isSelected}
                        className={`flex h-5 w-5 items-center justify-center rounded-t-md rounded-b-sm border text-[9px] font-bold transition sm:h-6 sm:w-6 ${
                          isSelected
                            ? "scale-110 border-amber-300 bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/50"
                            : isSweetSeat
                              ? "border-amber-400/25 bg-amber-500/10 text-amber-200/80 hover:border-amber-400 hover:bg-amber-400/25"
                              : "border-white/10 bg-[#141926] text-slate-400 hover:border-white/35 hover:text-white"
                        }`}
                      >
                        {num}
                      </button>
                    </React.Fragment>
                  );
                })}
                <span className="w-4 text-center font-mono text-[10px] font-bold text-slate-500">
                  {row}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2 text-[10px] text-slate-400">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-amber-400/35 bg-amber-500/15" />
            Sweet Spot
          </span>
        </div>
        <span>Or type any custom seat below</span>
      </div>
    </div>
  );
}
