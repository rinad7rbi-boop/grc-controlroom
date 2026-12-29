(function attachStateManager(root) {
  "use strict";

  root.createTadreeBoxStateManager = function createTadreeBoxStateManager(config) {
    const {
      seedPending, seedSama, seedFinding, seedFinal, seedVendors, seedControls,
      validStatus, clamp, storage, storageKey, schemaVersion, getState
    } = config;

    function defaultState() {
      const pend = {}, sama = {}, find = {}, fa = {}, vTier = {}, ctrls = {};
      seedPending.forEach((item) => { pend[item.id] = { l: "", i: "", chk: false }; });
      seedSama.forEach((item) => { sama[item.id] = ""; });
      seedFinding.forEach((item) => { find[item.id] = ""; });
      seedFinal.forEach((item) => { fa[item.id] = { st: "", note: "" }; });
      seedVendors.forEach((item) => { vTier[item.id] = item.defTier; });
      seedControls.forEach((item) => { ctrls[item.id] = { st: "unassessed", just: "", ev: item.ev || "" }; });
      return {
        lang: "ar",
        mode: "sandbox",
        simDate: "2026-11-15",
        theme: "light",
        sampleLoaded: false,
        missionsDone: [],
        bannerDismissed: false,
        pend, sama, find, fa, vTier, ctrls,
        breachAns: "",
        finalSubmitted: false,
        ale: { asset: "تعطل منصة التوجيه الطبي", av: 250000, ef: 40, aro: 0.5, cost: 20000, red: 70 }
      };
    }

    function sanitizeState(raw) {
      const state = defaultState();
      if (!raw || typeof raw !== "object") return state;
      state.lang = raw.lang === "en" ? "en" : "ar";
      state.mode = raw.mode === "guided" ? "guided" : "sandbox";
      state.simDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.simDate || "")) ? String(raw.simDate) : "2026-11-15";
      state.theme = raw.theme === "dark" ? "dark" : "light";
      state.sampleLoaded = Boolean(raw.sampleLoaded);
      if (Array.isArray(raw.missionsDone)) {
        state.missionsDone = [...new Set(raw.missionsDone.filter((n) => Number.isInteger(n) && n >= 1 && n <= 14))];
      }
      state.bannerDismissed = Boolean(raw.bannerDismissed);
      if (raw.pend && typeof raw.pend === "object") seedPending.forEach((item) => {
        const value = raw.pend[item.id];
        if (value) state.pend[item.id] = {
          l: value.l >= 1 && value.l <= 5 ? Number(value.l) : "",
          i: value.i >= 1 && value.i <= 5 ? Number(value.i) : "",
          chk: Boolean(value.chk)
        };
      });
      if (raw.sama && typeof raw.sama === "object") seedSama.forEach((item) => {
        const value = raw.sama[item.id];
        if (value !== "" && value >= 0 && value <= 5) state.sama[item.id] = Number(value);
      });
      if (raw.find && typeof raw.find === "object") seedFinding.forEach((item) => {
        state.find[item.id] = String(raw.find[item.id] ?? "").slice(0, 24);
      });
      if (raw.fa && typeof raw.fa === "object") seedFinal.forEach((item) => {
        const value = raw.fa[item.id];
        if (value) state.fa[item.id] = {
          st: validStatus.has(value.st) ? value.st : "",
          note: String(value.note ?? "").slice(0, 240)
        };
      });
      if (raw.vTier && typeof raw.vTier === "object") seedVendors.forEach((item) => {
        if (["1", "2", "3"].includes(String(raw.vTier[item.id]))) state.vTier[item.id] = String(raw.vTier[item.id]);
      });
      if (raw.ctrls && typeof raw.ctrls === "object") seedControls.forEach((item) => {
        const value = raw.ctrls[item.id];
        if (value) state.ctrls[item.id] = {
          st: validStatus.has(value.st) ? value.st : "unassessed",
          just: String(value.just ?? "").slice(0, 240),
          ev: String(value.ev ?? "").slice(0, 20)
        };
      });
      state.breachAns = String(raw.breachAns ?? "").slice(0, 32);
      state.finalSubmitted = Boolean(raw.finalSubmitted);
      if (raw.ale && typeof raw.ale === "object") {
        state.ale = {
          asset: String(raw.ale.asset ?? state.ale.asset).slice(0, 100),
          av: clamp(raw.ale.av ?? 250000, 0),
          ef: clamp(raw.ale.ef ?? 40, 0, 100),
          aro: clamp(raw.ale.aro ?? 0.5, 0),
          cost: clamp(raw.ale.cost ?? 20000, 0),
          red: clamp(raw.ale.red ?? 70, 0, 100)
        };
      }
      return state;
    }

    function loadState() {
      try {
        const raw = storage.getItem(storageKey);
        return raw ? sanitizeState(JSON.parse(raw)) : defaultState();
      } catch {
        return defaultState();
      }
    }

    function saveState() {
      try {
        storage.setItem(storageKey, JSON.stringify({ schemaVersion, ...getState() }));
      } catch {
        // Preserve the current app behavior; visible save-error handling is a separate follow-up.
      }
    }

    return { defaultState, sanitizeState, loadState, saveState };
  };
})(window);
