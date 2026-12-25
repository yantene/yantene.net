import { useCallback, useState, useSyncExternalStore } from "react";

interface Stopwatch {
  /** いまの時刻 (秒)。サーバーと最初の描画では null (時計を読めるのはブラウザだけ)。 */
  readonly now: number | null;
  readonly elapsed: number;
  readonly running: boolean;
  readonly start: () => void;
  readonly pause: () => void;
  readonly reset: () => void;
}

interface State {
  /** 計り始めた時刻 (秒)。止まっている間は null。 */
  readonly startedAt: number | null;
  /** 止めるまでに計った秒数。 */
  readonly banked: number;
}

const STOPPED: State = { startedAt: null, banked: 0 };

/**
 * 経過時間を計る。
 *
 * 数を 1 ずつ足さず、始めた時刻との差で出す。裏に回った窓はタイマーが間引かれるので、
 * 足していくと実際より短くなる。
 */
export function useStopwatch(): Stopwatch {
  const now = useSyncExternalStore(everySecond, currentSecond, () => null);
  const [state, setState] = useState<State>(STOPPED);

  const start = useCallback(() => {
    setState((current) =>
      current.startedAt === null ? { ...current, startedAt: currentSecond() } : current,
    );
  }, []);
  const pause = useCallback(() => {
    setState((current) => ({ startedAt: null, banked: elapsedOf(current, currentSecond()) }));
  }, []);
  const reset = useCallback(() => {
    setState((current) => ({
      startedAt: current.startedAt === null ? null : currentSecond(),
      banked: 0,
    }));
  }, []);

  return {
    now,
    elapsed: elapsedOf(state, now ?? 0),
    running: state.startedAt !== null,
    start,
    pause,
    reset,
  };
}

function elapsedOf({ startedAt, banked }: State, now: number): number {
  return startedAt === null ? banked : banked + Math.max(0, now - startedAt);
}

function currentSecond(): number {
  return Math.floor(Date.now() / 1000);
}

function everySecond(notify: () => void): () => void {
  const timer = setInterval(notify, 250);
  return () => {
    clearInterval(timer);
  };
}

/** 秒数を `5:03` / `1:05:03` の形にする。 */
export function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours === 0
    ? `${String(minutes)}:${rest}`
    : `${String(hours)}:${String(minutes).padStart(2, "0")}:${rest}`;
}
