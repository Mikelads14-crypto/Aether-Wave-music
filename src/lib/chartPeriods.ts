import type { Track } from '../types/music';

export type ChartPeriod = 'day' | 'week' | 'month';

export interface ChartPeriodConfig {
  id: ChartPeriod;
  label: string;
  shortLabel: string;
  limit: number;
  windowLabel: string;
}

export const CHART_PERIODS: ChartPeriodConfig[] = [
  { id: 'day', label: 'Daily', shortLabel: 'Today', limit: 10, windowLabel: 'per day' },
  { id: 'week', label: 'Weekly', shortLabel: 'This Week', limit: 20, windowLabel: 'per week' },
  { id: 'month', label: 'Monthly', shortLabel: 'This Month', limit: 50, windowLabel: 'per month' },
];

export const CHART_PERIOD_MAP: Record<ChartPeriod, ChartPeriodConfig> = {
  day: CHART_PERIODS[0],
  week: CHART_PERIODS[1],
  month: CHART_PERIODS[2],
};

export interface PeriodKeys {
  day: string;
  week: string;
  month: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getUtcDayKey(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function getUtcMonthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
}

// ISO-8601 week key (Monday start) in UTC: YYYY-Www
export function getUtcWeekKey(date: Date): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${pad2(weekNo)}`;
}

export function getCurrentPeriodKeys(now = new Date()): PeriodKeys {
  return {
    day: getUtcDayKey(now),
    week: getUtcWeekKey(now),
    month: getUtcMonthKey(now),
  };
}

function getKeyForPeriod(date: Date, period: ChartPeriod): string {
  if (period === 'day') return getUtcDayKey(date);
  if (period === 'week') return getUtcWeekKey(date);
  return getUtcMonthKey(date);
}

export function formatPeriodDateLabel(period: ChartPeriod, now = new Date()): string {
  if (period === 'day') {
    return now.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (period === 'week') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayNum = start.getUTCDay() || 7;
    start.setUTCDate(start.getUTCDate() - (dayNum - 1));
    return `Week of ${start.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })}`;
  }
  return now.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export interface TrackPeriodStats {
  plays: number;
  votes: number;
  createdInPeriod: boolean;
  activeInPeriod: boolean;
}

export function getTrackPeriodStats(
  track: Track,
  period: ChartPeriod,
  keys: PeriodKeys = getCurrentPeriodKeys()
): TrackPeriodStats {
  const currentKey = keys[period];
  const parsedCreated = track.createdAt ? Date.parse(track.createdAt) : Number.NaN;
  const createdKey = Number.isFinite(parsedCreated)
    ? getKeyForPeriod(new Date(parsedCreated), period)
    : '';
  // Treat >= currentKey as created in period to tolerate minor client clock skew.
  const createdInPeriod = Boolean(createdKey && createdKey >= currentKey);

  // If a track was released in this period, all of its lifetime plays/votes happened in it.
  if (createdInPeriod) {
    return {
      plays: Math.max(0, Number(track.playCount) || 0),
      votes: Math.max(0, Number(track.voteCount) || 0),
      createdInPeriod: true,
      activeInPeriod: true,
    };
  }

  const storedKey =
    period === 'day' ? track.dayKey : period === 'week' ? track.weekKey : track.monthKey;
  const storedPlays =
    period === 'day' ? track.dayPlays : period === 'week' ? track.weekPlays : track.monthPlays;
  const storedVotes =
    period === 'day' ? track.dayVotes : period === 'week' ? track.weekVotes : track.monthVotes;

  if (storedKey && storedKey >= currentKey) {
    const plays = Math.max(0, Number(storedPlays) || 0);
    const votes = Math.max(0, Number(storedVotes) || 0);
    return {
      plays,
      votes,
      createdInPeriod: false,
      activeInPeriod: plays > 0 || votes > 0,
    };
  }

  return { plays: 0, votes: 0, createdInPeriod: false, activeInPeriod: false };
}

type PeriodFieldTriplet = [
  'dayKey' | 'weekKey' | 'monthKey',
  'dayPlays' | 'weekPlays' | 'monthPlays',
  'dayVotes' | 'weekVotes' | 'monthVotes',
  ChartPeriod,
];

const PERIOD_FIELDS: PeriodFieldTriplet[] = [
  ['dayKey', 'dayPlays', 'dayVotes', 'day'],
  ['weekKey', 'weekPlays', 'weekVotes', 'week'],
  ['monthKey', 'monthPlays', 'monthVotes', 'month'],
];

export function applyLocalPeriodPlay(track: Track, now = new Date()): Track {
  const keys = getCurrentPeriodKeys(now);
  const next: Track = { ...track, playCount: (Number(track.playCount) || 0) + 1 };
  for (const [keyF, playsF, votesF, period] of PERIOD_FIELDS) {
    const targetKey = keys[period];
    const curKey = track[keyF];
    if (curKey === targetKey) {
      next[playsF] = (Number(track[playsF]) || 0) + 1;
    } else if (!curKey || targetKey > curKey) {
      next[keyF] = targetKey;
      next[playsF] = 1;
      next[votesF] = 0;
    }
  }
  return next;
}

export function applyLocalPeriodVote(track: Track, delta: 1 | -1, now = new Date()): Track {
  const keys = getCurrentPeriodKeys(now);
  const next: Track = { ...track, voteCount: Math.max(0, (Number(track.voteCount) || 0) + delta) };
  for (const [keyF, playsF, votesF, period] of PERIOD_FIELDS) {
    const targetKey = keys[period];
    const curKey = track[keyF];
    const curVotes = Math.max(0, Number(track[votesF]) || 0);
    if (delta === 1) {
      if (curKey === targetKey) {
        next[votesF] = curVotes + 1;
      } else if (!curKey || targetKey > curKey) {
        next[keyF] = targetKey;
        next[playsF] = 0;
        next[votesF] = 1;
      }
    } else if (curKey === targetKey && curVotes > 0) {
      next[votesF] = curVotes - 1;
    }
  }
  return next;
}

export function buildFirestorePeriodPlayPatch(
  track: Track | undefined,
  inc: (n: number) => unknown,
  now = new Date()
): Record<string, unknown> {
  const patch: Record<string, unknown> = { playCount: inc(1) };
  const keys = getCurrentPeriodKeys(now);
  for (const [keyF, playsF, votesF, period] of PERIOD_FIELDS) {
    const targetKey = keys[period];
    const curKey = track?.[keyF];
    if (curKey === targetKey) {
      patch[playsF] = inc(1);
    } else if (!curKey || targetKey > curKey) {
      patch[keyF] = targetKey;
      patch[playsF] = 1;
      patch[votesF] = 0;
    }
  }
  return patch;
}

export function buildFirestorePeriodVotePatch(
  track: Track | undefined,
  delta: 1 | -1,
  inc: (n: number) => unknown,
  now = new Date()
): Record<string, unknown> {
  const patch: Record<string, unknown> = { voteCount: inc(delta) };
  const keys = getCurrentPeriodKeys(now);
  for (const [keyF, playsF, votesF, period] of PERIOD_FIELDS) {
    const targetKey = keys[period];
    const curKey = track?.[keyF];
    const curVotes = Math.max(0, Number(track?.[votesF]) || 0);
    if (delta === 1) {
      if (curKey === targetKey) {
        patch[votesF] = inc(1);
      } else if (!curKey || targetKey > curKey) {
        patch[keyF] = targetKey;
        patch[playsF] = 0;
        patch[votesF] = 1;
      }
    } else if (curKey === targetKey && curVotes > 0) {
      patch[votesF] = inc(-1);
    }
  }
  return patch;
}
