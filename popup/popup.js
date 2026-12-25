(function () {
  "use strict";

  const config = window.Chatsonal && window.Chatsonal.config;
  if (!config) {
    return;
  }

  const toggleEl = document.getElementById("toggle-enabled");
  const amountEl = document.getElementById("snow-amount");
  const amountValueEl = document.getElementById("snow-amount-value");
  const maxBallSizeEl = document.getElementById("max-ball-size");
  const maxBallSizeValueEl = document.getElementById("max-ball-size-value");
  const maxBallsEl = document.getElementById("max-balls");
  const maxBallsValueEl = document.getElementById("max-balls-value");
  const clearBtn = document.getElementById("clear-snowballs");
  const resetBtn = document.getElementById("reset-defaults");
  const hintEl = document.getElementById("status-hint");

  amountEl.min = String(config.amount.min);
  amountEl.max = String(config.amount.max);
  amountEl.step = String(config.amount.step);

  maxBallSizeEl.min = String(config.snowballs.maxBallSizeMin);
  maxBallSizeEl.max = String(config.snowballs.maxBallSizeMax);
  maxBallSizeEl.step = String(config.snowballs.maxBallSizeStep);

  maxBallsEl.min = String(config.snowballs.maxBallsMin);
  maxBallsEl.max = String(config.snowballs.maxBallsMax);
  maxBallsEl.step = String(config.snowballs.maxBallsStep);

  const reducedMotionMql = window.matchMedia(config.reducedMotionQuery);

  function getDefaultAmount() {
    return reducedMotionMql.matches
      ? config.amount.reducedMotionCount
      : config.amount.defaultCount;
  }

  function renderUI(state) {
    toggleEl.checked = state.enabled;
    amountEl.value = String(state.amount);
    amountValueEl.textContent = String(state.amount);
    maxBallSizeEl.value = String(state.maxBallSize);
    maxBallSizeValueEl.textContent = `${state.maxBallSize}px`;
    maxBallsEl.value = String(state.maxBalls);
    maxBallsValueEl.textContent = String(state.maxBalls);

    const disabled = !state.enabled;
    amountEl.disabled = disabled;
    maxBallSizeEl.disabled = disabled;
    maxBallsEl.disabled = disabled;
    clearBtn.disabled = disabled;
  }

  function showHint(text) {
    if (!text) {
      hintEl.hidden = true;
      hintEl.textContent = "";
      return;
    }
    hintEl.textContent = text;
    hintEl.hidden = false;
  }

  function readStateFromUI() {
    return {
      enabled: toggleEl.checked,
      amount: Number(amountEl.value),
      maxBallSize: Number(maxBallSizeEl.value),
      maxBalls: Number(maxBallsEl.value),
    };
  }

  const keys = [
    config.storageKeys.enabled,
    config.storageKeys.amount,
    config.storageKeys.maxBallSize,
    config.storageKeys.maxBalls,
  ];

  chrome.storage.local.get(keys, (items) => {
    const state = {
      enabled:
        typeof items[config.storageKeys.enabled] === "boolean"
          ? items[config.storageKeys.enabled]
          : config.defaultEnabled,
      amount:
        typeof items[config.storageKeys.amount] === "number"
          ? items[config.storageKeys.amount]
          : getDefaultAmount(),
      maxBallSize:
        typeof items[config.storageKeys.maxBallSize] === "number"
          ? items[config.storageKeys.maxBallSize]
          : config.snowballs.maxBallSize,
      maxBalls:
        typeof items[config.storageKeys.maxBalls] === "number"
          ? items[config.storageKeys.maxBalls]
          : config.snowballs.maxBalls,
    };

    renderUI(state);
    if (reducedMotionMql.matches && typeof items[config.storageKeys.amount] !== "number") {
      showHint(config.popup.reducedMotionHint);
    }
  });

  toggleEl.addEventListener("change", () => {
    const state = readStateFromUI();
    renderUI(state);
    chrome.storage.local.set({ [config.storageKeys.enabled]: state.enabled });
  });

  amountEl.addEventListener("input", () => {
    const amount = Number(amountEl.value);
    amountValueEl.textContent = String(amount);
    chrome.storage.local.set({ [config.storageKeys.amount]: amount });
  });

  maxBallSizeEl.addEventListener("input", () => {
    const maxBallSize = Number(maxBallSizeEl.value);
    maxBallSizeValueEl.textContent = `${maxBallSize}px`;
    chrome.storage.local.set({ [config.storageKeys.maxBallSize]: maxBallSize });
  });

  maxBallsEl.addEventListener("input", () => {
    const maxBalls = Number(maxBallsEl.value);
    maxBallsValueEl.textContent = String(maxBalls);
    chrome.storage.local.set({ [config.storageKeys.maxBalls]: maxBalls });
  });

  clearBtn.addEventListener("click", () => {
    chrome.storage.local.set({ [config.storageKeys.clearToken]: Date.now() });
  });

  resetBtn.addEventListener("click", () => {
    const defaults = {
      enabled: config.defaultEnabled,
      amount: getDefaultAmount(),
      maxBallSize: config.snowballs.maxBallSize,
      maxBalls: config.snowballs.maxBalls,
    };
    renderUI(defaults);
    showHint(reducedMotionMql.matches ? config.popup.reducedMotionHint : "");
    chrome.storage.local.remove(keys, () => {
      chrome.storage.local.set({ [config.storageKeys.clearToken]: Date.now() });
    });
  });
})();
