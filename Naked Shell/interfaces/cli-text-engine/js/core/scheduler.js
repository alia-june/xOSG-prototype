export function createDebouncedFunction(callback, delayMs) {
  let timeoutId = null;
  let lastArgs = [];

  function debounced(...args) {
    lastArgs = args;

    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }

    timeoutId = window.setTimeout(() => {
      timeoutId = null;
      callback(...lastArgs);
    }, delayMs);
  }

  debounced.flush = () => {
    if (timeoutId === null) {
      return;
    }

    window.clearTimeout(timeoutId);
    timeoutId = null;
    callback(...lastArgs);
  };

  debounced.cancel = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }

    timeoutId = null;
  };

  return debounced;
}

export function createAnimationFrameScheduler(callback) {
  let animationFrameId = null;
  let lastArgs = [];

  function scheduled(...args) {
    lastArgs = args;

    if (animationFrameId !== null) {
      return;
    }

    animationFrameId = window.requestAnimationFrame(() => {
      animationFrameId = null;
      callback(...lastArgs);
    });
  }

  scheduled.flush = () => {
    if (animationFrameId === null) {
      return;
    }

    window.cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
    callback(...lastArgs);
  };

  scheduled.cancel = () => {
    if (animationFrameId !== null) {
      window.cancelAnimationFrame(animationFrameId);
    }

    animationFrameId = null;
  };

  return scheduled;
}
