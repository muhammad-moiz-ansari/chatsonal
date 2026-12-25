(function () {
  "use strict";

  const root = (window.Chatsonal = window.Chatsonal || {});
  const config = root.config;
  const Engine = root.Engine;

  if (!config || !Engine) {
    return;
  }

  function findMatchingSite(hostname) {
    const sites = root.sites || {};
    const keys = Object.keys(sites);
    for (let i = 0; i < keys.length; i += 1) {
      const site = sites[keys[i]];
      if (site && typeof site.matches === "function" && site.matches(hostname)) {
        return site;
      }
    }
    return null;
  }

  const site = findMatchingSite(window.location.hostname);
  const season = root.seasons ? root.seasons[config.defaultSeason] : null;
  if (!site || !season) {
    return;
  }

  const reducedMotionMql = window.matchMedia(config.reducedMotionQuery);
  const engine = new Engine(config);
  engine.setSite(site);
  engine.setSeason(season);

  let enabled = config.defaultEnabled;
  let storedAmount = null;
  let storedMaxBallSize = null;
  let storedMaxBalls = null;
  let lastClearSeq = null;

  function getEffectiveAmount() {
    if (typeof storedAmount === "number") {
      return storedAmount;
    }
    return reducedMotionMql.matches
      ? config.amount.reducedMotionCount
      : config.amount.defaultCount;
  }

  function getOverrides() {
    return {
      maxBallSize:
        typeof storedMaxBallSize === "number"
          ? storedMaxBallSize
          : config.winter.snowballs.maxBallSize,
      maxBalls:
        typeof storedMaxBalls === "number"
          ? storedMaxBalls
          : config.winter.snowballs.maxBalls,
    };
  }

  function applyState() {
    engine.setAmount(getEffectiveAmount());
    engine.setOverrides(getOverrides());
    if (enabled) {
      engine.start();
    } else {
      engine.stop();
    }
  }

  function loadInitialSettings() {
    const keys = [
      config.storageKeys.enabled,
      config.storageKeys.amount,
      config.storageKeys.maxBallSize,
      config.storageKeys.maxBalls,
      config.storageKeys.clearCommand,
    ];
    chrome.storage.local.get(keys, (items) => {
      if (chrome.runtime.lastError) {
        applyState();
        return;
      }
      if (typeof items[config.storageKeys.enabled] === "boolean") {
        enabled = items[config.storageKeys.enabled];
      }
      if (typeof items[config.storageKeys.amount] === "number") {
        storedAmount = items[config.storageKeys.amount];
      }
      if (typeof items[config.storageKeys.maxBallSize] === "number") {
        storedMaxBallSize = items[config.storageKeys.maxBallSize];
      }
      if (typeof items[config.storageKeys.maxBalls] === "number") {
        storedMaxBalls = items[config.storageKeys.maxBalls];
      }
      if (typeof items[config.storageKeys.clearCommand] === "number") {
        lastClearSeq = items[config.storageKeys.clearCommand];
      }
      applyState();
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }
    let changed = false;
    if (changes[config.storageKeys.enabled]) {
      const next = changes[config.storageKeys.enabled].newValue;
      enabled = typeof next === "boolean" ? next : config.defaultEnabled;
      changed = true;
    }
    if (changes[config.storageKeys.amount]) {
      const next = changes[config.storageKeys.amount].newValue;
      storedAmount = typeof next === "number" ? next : null;
      changed = true;
    }
    if (changes[config.storageKeys.maxBallSize]) {
      const next = changes[config.storageKeys.maxBallSize].newValue;
      storedMaxBallSize = typeof next === "number" ? next : null;
      changed = true;
    }
    if (changes[config.storageKeys.maxBalls]) {
      const next = changes[config.storageKeys.maxBalls].newValue;
      storedMaxBalls = typeof next === "number" ? next : null;
      changed = true;
    }
    if (changes[config.storageKeys.clearCommand]) {
      const next = changes[config.storageKeys.clearCommand].newValue;
      if (typeof next === "number" && next !== lastClearSeq) {
        lastClearSeq = next;
        engine.clearInteractive();
      }
    }
    if (changed) {
      applyState();
    }
  });

  if (typeof reducedMotionMql.addEventListener === "function") {
    reducedMotionMql.addEventListener("change", () => {
      if (storedAmount === null) {
        applyState();
      }
    });
  }

  window.addEventListener("beforeunload", () => {
    engine.destroy();
  });

  root.instance = engine;
  loadInitialSettings();
})();
