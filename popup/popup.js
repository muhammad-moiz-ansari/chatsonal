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

  const ballCfg = config.winter.snowballs;

  amountEl.min = String(config.amount.min);
  amountEl.max = String(config.amount.max);
  amountEl.step = String(config.amount.step);

  maxBallSizeEl.min = String(ballCfg.maxBallSizeMin);
  maxBallSizeEl.max = String(ballCfg.maxBallSizeMax);
  maxBallSizeEl.step = String(ballCfg.maxBallSizeStep);

  maxBallsEl.min = String(ballCfg.maxBallsMin);
  maxBallsEl.max = String(ballCfg.maxBallsMax);
  maxBallsEl.step = String(ballCfg.maxBallsStep);

  const reducedMotionMql = window.matchMedia(config.reducedMotionQuery);

  function getDefaultAmount() {
    return reducedMotionMql.matches
      ? config.amount.reducedMotionCount
      : config.amount.defaultCount;
  }

  function renderUI(enabled, amount, maxBallSize, maxBalls) {
    toggleEl.checked = enabled;
    amountEl.value = String(amount);
    amountEl.disabled = !enabled;
    amountValueEl.textContent = String(amount);

    maxBallSizeEl.value = String(maxBallSize);
    maxBallSizeEl.disabled = !enabled;
    maxBallSizeValueEl.textContent = `${maxBallSize}px`;

    maxBallsEl.value = String(maxBalls);
    maxBallsEl.disabled = !enabled;
    maxBallsValueEl.textContent = String(maxBalls);

    clearBtn.disabled = !enabled;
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

  const settingKeys = [
    config.storageKeys.enabled,
    config.storageKeys.amount,
    config.storageKeys.maxBallSize,
    config.storageKeys.maxBalls,
  ];

  chrome.storage.local.get(settingKeys, (items) => {
    const enabled =
      typeof items[config.storageKeys.enabled] === "boolean"
        ? items[config.storageKeys.enabled]
        : config.defaultEnabled;
    const amount =
      typeof items[config.storageKeys.amount] === "number"
        ? items[config.storageKeys.amount]
        : getDefaultAmount();
    const maxBallSize =
      typeof items[config.storageKeys.maxBallSize] === "number"
        ? items[config.storageKeys.maxBallSize]
        : ballCfg.maxBallSize;
    const maxBalls =
      typeof items[config.storageKeys.maxBalls] === "number"
        ? items[config.storageKeys.maxBalls]
        : ballCfg.maxBalls;

    renderUI(enabled, amount, maxBallSize, maxBalls);
    if (reducedMotionMql.matches && typeof items[config.storageKeys.amount] !== "number") {
      showHint(config.popup.reducedMotionHint);
    }
  });

  toggleEl.addEventListener("change", () => {
    const enabled = toggleEl.checked;
    renderUI(
      enabled,
      Number(amountEl.value),
      Number(maxBallSizeEl.value),
      Number(maxBallsEl.value)
    );
    chrome.storage.local.set({ [config.storageKeys.enabled]: enabled });
  });

  amountEl.addEventListener("input", () => {
    const amount = Number(amountEl.value);
    amountValueEl.textContent = String(amount);
    chrome.storage.local.set({ [config.storageKeys.amount]: amount });
  });

  maxBallSizeEl.addEventListener("input", () => {
    const size = Number(maxBallSizeEl.value);
    maxBallSizeValueEl.textContent = `${size}px`;
    chrome.storage.local.set({ [config.storageKeys.maxBallSize]: size });
  });

  maxBallsEl.addEventListener("input", () => {
    const count = Number(maxBallsEl.value);
    maxBallsValueEl.textContent = String(count);
    chrome.storage.local.set({ [config.storageKeys.maxBalls]: count });
  });

  clearBtn.addEventListener("click", () => {
    chrome.storage.local.set({ [config.storageKeys.clearCommand]: Date.now() });
  });

  resetBtn.addEventListener("click", () => {
    chrome.storage.local.remove(settingKeys, () => {
      renderUI(
        config.defaultEnabled,
        getDefaultAmount(),
        ballCfg.maxBallSize,
        ballCfg.maxBalls
      );
      showHint(reducedMotionMql.matches ? config.popup.reducedMotionHint : "");
    });
  });
})();
