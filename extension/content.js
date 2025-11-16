// extension/content.js

// Helper to attempt expanding collapsed Gmail messages
async function tryExpandAll() {
  try {
    const ariaMatches = Array.from(
      document.querySelectorAll('[aria-label]')
    ).filter((el) => /expand all/i.test(el.getAttribute("aria-label") || ""));

    const textMatches = Array.from(
      document.querySelectorAll("button, span, div")
    ).filter((el) => /expand all/i.test(el.textContent || ""));

    const targets = [...ariaMatches, ...textMatches];

    const clicked = new Set();
    targets.forEach((el) => {
      if (!clicked.has(el)) {
        el.click();
        clicked.add(el);
        console.log("ThreadSlicer: clicked Expand all");
      }
    });
  } catch (err) {
    console.warn("ThreadSlicer: failed to expand all", err);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Helper to extract visible Gmail message bodies
async function getGmailThreadText() {
  await tryExpandAll();
  await delay(600);

  const bodyNodes = document.querySelectorAll(".a3s");

  let threadText = "";

  if (bodyNodes.length > 0) {
    bodyNodes.forEach((node, index) => {
      const text = node.innerText?.trim();
      if (text) {
        threadText += `\n\n[Message ${index + 1}]\n${text}`;
      }
    });
  }

  if (!threadText.trim()) {
    const fallback = document.body.innerText?.trim();
    if (fallback) {
      threadText = fallback;
    }
  }

  return threadText.trim();
}

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "GET_THREAD_TEXT") {
    (async () => {
      try {
        const threadText = await getGmailThreadText();
        if (!threadText) {
          sendResponse({
            ok: false,
            error: "No Gmail thread detected. Try opening a conversation view.",
          });
        } else {
          sendResponse({
            ok: true,
            threadText,
          });
        }
      } catch (err) {
        console.error("Error in content.js getGmailThreadText:", err);
        sendResponse({
          ok: false,
          error: "Failed to extract Gmail thread.",
        });
      }
    })();
    return true;
  }
});
