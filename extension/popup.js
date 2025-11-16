const API_BASE = "http://localhost:4000";

const state = {
  deviceId: null,
  threadText: null,
  usage: null,
  result: null,
};

async function init() {
  state.deviceId = await getOrCreateDeviceId();
  attachEventHandlers();
  await Promise.all([loadUsage(), captureThread()]);
}

function attachEventHandlers() {
  document.getElementById("sliceBtn").addEventListener("click", handleSlice);
  document.getElementById("upgradeBtn").addEventListener("click", handleUpgrade);
  document.querySelectorAll(".copy").forEach((btn) => btn.addEventListener("click", handleCopy));
}

async function getOrCreateDeviceId() {
  const data = await chrome.storage.sync.get(["deviceId"]);
  if (data.deviceId) return data.deviceId;
  const newId = crypto.randomUUID();
  await chrome.storage.sync.set({ deviceId: newId });
  return newId;
}

async function loadUsage() {
  const statusEl = document.getElementById("status");
  try {
    const res = await fetch(`${API_BASE}/api/me?deviceId=${encodeURIComponent(state.deviceId)}`);
    if (!res.ok) throw new Error(`Usage request failed (${res.status})`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.message || "Failed to load usage");
    state.usage = data.user;
    document.getElementById("usageInfo").textContent = `Used ${state.usage.usage_count}/${state.usage.limit} this period`;
    updateSliceButtonAvailability();
  } catch (err) {
    console.error(err);
    state.usage = null;
    document.getElementById("usageInfo").textContent = "Usage unavailable";
    statusEl.textContent = err.message || "Unable to load usage info.";
    updateSliceButtonAvailability();
  }
}

function updateSliceButtonAvailability() {
  const btn = document.getElementById("sliceBtn");
  if (!state.usage) {
    btn.disabled = false;
    return;
  }
  const overLimit = state.usage.usage_count >= state.usage.limit;
  btn.disabled = overLimit;
  if (overLimit) {
    setStatus("You've hit the limit. Upgrade to continue.");
  }
}

async function captureThread() {
  setStatus("Detecting Gmail thread...");
  try {
    state.threadText = await getThreadTextFromGmail();
    setStatus("Thread detected. Ready to slice.");
  } catch (err) {
    state.threadText = null;
    setStatus(err.message || "Open a Gmail thread to slice it.");
  }
}

async function getThreadTextFromGmail() {
  const tab = await new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) {
        reject(new Error("Unable to access current tab. Refresh Gmail and try again."));
        return;
      }
      if (!tabs || !tabs.length) {
        reject(new Error("No active tab found."));
        return;
      }
      resolve(tabs[0]);
    });
  });

  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, { type: "GET_THREAD_TEXT" }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error("Cannot reach Gmail tab. Refresh and try again."));
        return;
      }
      if (!response) {
        reject(new Error("No response from Gmail tab."));
        return;
      }
      if (!response.ok) {
        reject(new Error(response.error || "No Gmail thread detected."));
        return;
      }
      if (!response.threadText) {
        reject(new Error("No Gmail thread detected."));
        return;
      }
      resolve(response.threadText);
    });
  });
}

async function handleSlice() {
  if (!state.threadText || !state.threadText.trim()) {
    setStatus("No Gmail thread detected. Open a conversation and try again.");
    return;
  }
  const btn = document.getElementById("sliceBtn");
  btn.disabled = true;
  setStatus("Slicing thread...");
  try {
    const res = await fetch(`${API_BASE}/api/summarize-thread`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: state.deviceId, threadText: state.threadText }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      if (data?.code === "LIMIT_REACHED") {
        state.usage = data.usage;
        document.getElementById("usageInfo").textContent = `Used ${state.usage.usage_count}/${state.usage.limit} this period`;
        setStatus(data.message);
        return;
      }
      throw new Error(data?.message || `Server error (${res.status})`);
    }
    if (!data.ok) {
      if (data.code === "LIMIT_REACHED") {
        state.usage = data.usage;
        document.getElementById("usageInfo").textContent = `Used ${state.usage.usage_count}/${state.usage.limit} this period`;
        setStatus(data.message);
        return;
      }
      throw new Error(data.message || "Failed to summarize.");
    }
    state.result = data.result;
    state.usage = data.usage;
    renderResult();
    document.getElementById("usageInfo").textContent = `Used ${state.usage.usage_count}/${state.usage.limit} this period`;
    setStatus("Thread sliced.");
  } catch (err) {
    console.error(err);
    setStatus(err.message || "Failed to summarize thread.");
  } finally {
    updateSliceButtonAvailability();
  }
}

function renderResult() {
  if (!state.result) return;
  document.getElementById("results").classList.remove("hidden");
  document.getElementById("summaryText").textContent = state.result.summary || "No summary returned.";
  fillList("actionsList", state.result.actions);
  fillList("deadlinesList", state.result.deadlines);
  fillList("decisionsList", state.result.decisions);
  fillList("questionsList", state.result.open_questions);
}

function fillList(id, items) {
  const list = document.getElementById(id);
  list.innerHTML = "";
  (items && items.length ? items : ["None"]).forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    list.appendChild(li);
  });
}

async function handleCopy(event) {
  const target = event.currentTarget.dataset.copy;
  if (!target) return;
  let text = "";
  if (target === "summary") {
    text = document.getElementById("summaryText").textContent;
  } else if (target === "actions") {
    text = Array.from(document.querySelectorAll("#actionsList li")).map((li) => `- ${li.textContent}`).join("\n");
  } else if (target === "deadlines") {
    text = Array.from(document.querySelectorAll("#deadlinesList li")).map((li) => `- ${li.textContent}`).join("\n");
  } else if (target === "decisions") {
    text = Array.from(document.querySelectorAll("#decisionsList li")).map((li) => `- ${li.textContent}`).join("\n");
  } else if (target === "open_questions") {
    text = Array.from(document.querySelectorAll("#questionsList li")).map((li) => `- ${li.textContent}`).join("\n");
  } else if (target === "all") {
    text = buildAllText();
  }

  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    event.currentTarget.textContent = "Copied";
    setTimeout(() => (event.currentTarget.textContent = event.currentTarget.dataset.copy === "all" ? "Copy All" : "Copy"), 1200);
  } catch (err) {
    console.error("Copy failed", err);
  }
}

function buildAllText() {
  if (!state.result) return "";
  const formatSection = (title, arr) => `${title}\n${(arr && arr.length ? arr : ["None"]).join("\n")}`;
  return [
    `Summary\n${state.result.summary || ""}`,
    formatSection("Action Items", state.result.actions),
    formatSection("Deadlines", state.result.deadlines),
    formatSection("Decisions", state.result.decisions),
    formatSection("Open Questions", state.result.open_questions),
  ].join("\n\n");
}

async function handleUpgrade() {
  if (!state.deviceId) return;
  try {
    const res = await fetch(`${API_BASE}/api/billing/create-checkout-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: state.deviceId }),
    });
    if (!res.ok) throw new Error(`Stripe checkout failed (${res.status})`);
    const data = await res.json();
    if (data.url) {
      await chrome.tabs.create({ url: data.url });
    }
  } catch (err) {
    console.error("Upgrade failed", err);
    setStatus("Unable to start checkout right now.");
  }
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

init();
