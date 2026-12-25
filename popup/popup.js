(function () {
  "use strict";

  const config = window.Chatsonal && window.Chatsonal.config;
  if (!config) {
    return;
  }

  const toggleEl = document.getElementById("toggle-enabled");
  const amountEl = document.getElementById("snow-amount");
  const amountValueEl = document.getElementById("snow-amount-value");
  const hintEl = document.getElementById("status-hint");

  amountEl.min = String(config.amount.min);
  amountEl.max = String(config.amount.max);
  amountEl.step = String(config.amount.step);

  const reducedMotionMql = window.matchMedia(config.reducedMotionQuery);

  function getDefaultAmount() {
    return reducedMotionMql.matches
      ? config.amount.reducedMotionCount
      : config.amount.defaultCount;
  }

  function renderUI(enabled, amount) {
    toggleEl.checked = enabled;
    amountEl.value = String(amount);
    amountEl.disabled = !enabled;
    amountValueEl.textContent = String(amount);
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

  const keys = [config.storageKeys.enabled, config.storageKeys.amount];
  chrome.storage.local.get(keys, (items) => {
    const enabled =
      typeof items[config.storageKeys.enabled] === "boolean"
        ? items[config.storageKeys.enabled]
        : config.defaultEnabled;
    const amount =
      typeof items[config.storageKeys.amount] === "number"
        ? items[config.storageKeys.amount]
        : getDefaultAmount();

    renderUI(enabled, amount);
    if (reducedMotionMql.matches && typeof items[config.storageKeys.amount] !== "number") {
      showHint(config.popup.reducedMotionHint);
    }
  });

  toggleEl.addEventListener("change", () => {
    const enabled = toggleEl.checked;
    const amount = Number(amountEl.value);
    renderUI(enabled, amount);
    chrome.storage.local.set({ [config.storageKeys.enabled]: enabled });
  });

  amountEl.addEventListener("input", () => {
    const amount = Number(amountEl.value);
    amountValueEl.textContent = String(amount);
    chrome.storage.local.set({ [config.storageKeys.amount]: amount });
  });
})();
