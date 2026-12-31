/** Runs `task` once nothing is busy, waiting for change notices if it has to.
 * Asking again while waiting doesn't queue it twice. */
export function idleRunner(
  busy: () => boolean,
  subscribe: ((listener: () => void) => () => void)[],
  task: () => unknown,
  settleMs = 0,
) {
  let stop: (() => void)[] = [];
  /** True if it ran straight away. */
  return function run(): boolean {
    if (!busy()) {
      stop.forEach((s) => s());
      stop = [];
      task();
      return true;
    }
    if (!stop.length) {
      // A moment's grace, so the hang-up message gets out first.
      stop = subscribe.map((s) => s(() => !busy() && setTimeout(run, settleMs)));
    }
    return false;
  };
}
