export const UPLOAD_TRIES = 5, FIRST_PAUSE_MS = 2000;

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function retrying(step, { tries = UPLOAD_TRIES, firstPause = FIRST_PAUSE_MS, wait = pause, say = console.log } = {}) {
  return (...args) => {
    for (let attempt = 1; ; attempt++) {
      try { return step(...args); }
      catch (e) {
        if (attempt >= tries) throw e;
        const ms = firstPause * 2 ** (attempt - 1);
        say(`Upload interrupted. Trying again in ${ms / 1000} s (attempt ${attempt + 1} of ${tries}).`);
        wait(ms);
      }
    }
  };
}
