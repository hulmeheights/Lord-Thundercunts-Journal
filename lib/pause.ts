/**
 * The pause switch for the Pass plan and Autopilot. While true: no orders are sent
 * to TopstepX (every card behaves as a dry run, Autopilot as Off), and your Mac checks
 * in once every few hours instead of all session, so the database can sleep and the
 * journal stays within the free compute allowance. Every card, setting and alert stays
 * as it is, and the track record keeps recording each signal; your Mac settles the
 * results from the 1-minute bars at its next check-in. Set to false to resume.
 */
export const TRADING_PAUSED = true;

/** While paused, the Mac does real work only in the first 15 minutes of every third hour (UTC). */
export function pausedCatchUp(now = new Date()): boolean {
  return now.getUTCHours() % 3 === 0 && now.getUTCMinutes() < 15;
}
