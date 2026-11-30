import { TRADING_PAUSED } from "@/lib/pause";

/** Shown on the Pass plan and Autopilot while trading is paused. */
export function PausedNote() {
  if (!TRADING_PAUSED) return null;
  return (
    <p className="mb-5 max-w-3xl border border-gold/60 p-3 font-mono text-[11px] leading-[1.8] text-gold">
      Paused: no orders go to TopstepX, and every card runs as a dry run. Your cards and settings are kept as they are. The
      track record still logs every signal, and your Mac settles each result from the 1-minute bars every few hours.
    </p>
  );
}
