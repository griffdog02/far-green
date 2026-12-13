import { dateKey, formatScorecard, type DailyRun, type StrokeMark } from '../sim/daily';
import { save } from '../store';

/**
 * Daily leaderboards. The game only talks to this interface, so the local adapter can be swapped for the Worker in
 * Phase 2 without touching the UI:
 *   POST /api/daily/:date/runs           body DailyRun   -> Worker replays it with replayDaily() and writes D1
 *   GET  /api/daily/:date/board?league=  -> top entries for everyone, or for one group-chat league
 *   POST /api/leagues                    -> creates a league and returns a short invite code to paste in a chat
 */
export interface LeaderboardEntry { name: string; strokes: number; diff: number; marks: StrokeMark[]; glimpses?: number; you: boolean; verified: boolean }
export interface Board { dateKey: string; league: string | null; entries: LeaderboardEntry[] }
export interface LeaderboardClient {
  readonly online: boolean;
  submit(run: DailyRun, name: string): Promise<{ accepted: boolean; rank: number | null }>;
  board(date: string, league?: string | null): Promise<Board>;
}

/** Keeps everything on this device: the board only ever holds your own run. */
export class LocalLeaderboard implements LeaderboardClient {
  readonly online = false;
  async submit(run: DailyRun) { return { accepted: !!save.daily[run.dateKey], rank: 1 }; }
  async board(date = dateKey(), league: string | null = null): Promise<Board> {
    const r = save.daily[date];
    const entries: LeaderboardEntry[] = r?.status === 'done'
      ? [{ name: save.profile.name, strokes: r.strokes!, diff: r.strokes! - r.par!, marks: r.marks ?? [], glimpses: r.glimpses, you: true, verified: false }] : [];
    return { dateKey: date, league, entries };
  }
}

export const leaderboard: LeaderboardClient = new LocalLeaderboard();
export { formatScorecard };
