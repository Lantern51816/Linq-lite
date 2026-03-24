const STORAGE_KEY = "lingq-lite-state-v4";
const WORDS_API_URL = "/api/words";
const TARGET_PAGE_WORDS = 200;
const MAX_PAGE_WORDS = 300;

const sampleLesson = {
  title: "The Slow Strength of Daily Reading",
  text: `Learning a language rarely feels dramatic. Most days it looks like ten quiet minutes with a paragraph, a few words that do not stick, and one sentence that suddenly makes sense.

That small moment matters. When reading becomes regular, the language stops feeling like a puzzle made for someone else. It starts becoming familiar, flexible, and usable.

Some progress is invisible while it is happening. You only notice it later, when a line that looked dense last week feels ordinary today.`
};

const state = {
  lessonTitle: "",
  lessonText: "",
  pages: [],
  currentPageIndex: 0,
  selectedWord: null,
  words: {},
  knownWords: {},
  syncAvailable: false,
  clientLogs: []
};

const elements = {
  lessonTitle: document.getElementById("lessonTitle"),
  lessonText: document.getElementById("lessonText"),
  lessonFile: document.getElementById("lessonFile"),
  importStatus: document.getElementById("importStatus"),
  renderLessonBtn: document.getElementById("renderLessonBtn"),
  clearLessonBtn: document.getElementById("clearLessonBtn"),
  loadSampleBtn: document.getElementById("loadSampleBtn"),
  aiBaseUrl: document.getElementById("aiBaseUrl"),
  aiApiKey: document.getElementById("aiApiKey"),
  aiModel: document.getElementById("aiModel"),
  saveAiConfigBtn: document.getElementById("saveAiConfigBtn"),
  refreshLogsBtn: document.getElementById("refreshLogsBtn"),
  aiLogs: document.getElementById("aiLogs"),
  readerTitle: document.getElementById("readerTitle"),
  readerEmpty: document.getElementById("readerEmpty"),
  sentenceControls: document.getElementById("sentenceControls"),
  prevSentenceBtn: document.getElementById("prevSentenceBtn"),
  nextSentenceBtn: document.getElementById("nextSentenceBtn"),
  sentenceCounter: document.getElementById("sentenceCounter"),
  sentenceModeLabel: document.getElementById("sentenceModeLabel"),
  readerContent: document.getElementById("readerContent"),
  wordEmpty: document.getElementById("wordEmpty"),
  wordCard: document.getElementById("wordCard"),
  selectedWord: document.getElementById("selectedWord"),
  selectedStatusBadge: document.getElementById("selectedStatusBadge"),
  aiExplainBtn: document.getElementById("aiExplainBtn"),
  wordMeaning: document.getElementById("wordMeaning"),
  wordAnalysis: document.getElementById("wordAnalysis"),
  wordContext: document.getElementById("wordContext"),
  knownCount: document.getElementById("knownCount"),
  learningCount: document.getElementById("learningCount"),
  newCount: document.getElementById("newCount"),
  reviewEmpty: document.getElementById("reviewEmpty"),
  reviewList: document.getElementById("reviewList"),
  exportCardsBtn: document.getElementById("exportCardsBtn"),
  shuffleReviewBtn: document.getElementById("shuffleReviewBtn"),
  resetProgressBtn: document.getElementById("resetProgressBtn"),
  reviewItemTemplate: document.getElementById("reviewItemTemplate")
};

async function fetchAiConfig() {
  try {
    const response = await fetch("/api/ai-config");
    if (!response.ok) {
      throw new Error("Failed to load AI config");
    }
    return response.json();
  } catch {
    return {
      baseUrl: "",
      apiKey: "",
      model: ""
    };
  }
}

async function saveAiConfig() {
  const payload = {
    baseUrl: elements.aiBaseUrl.value.trim(),
    apiKey: elements.aiApiKey.value.trim(),
    model: elements.aiModel.value.trim()
  };

  const response = await fetch("/api/ai-config", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Failed to save AI config" }));
    throw new Error(error.error || "Failed to save AI config");
  }

  return response.json();
}

async function fetchAiLogs() {
  try {
    const response = await fetch("/api/ai-logs");
    if (!response.ok) {
      throw new Error("Failed to load AI logs");
    }
    return response.json();
  } catch (error) {
    return {
      logs: [`Failed to load logs: ${error.message || "unknown error"}`]
    };
  }
}

async function refreshAiLogs() {
  const result = await fetchAiLogs();
  const serverLogs = Array.isArray(result.logs) ? result.logs : [];
  const clientLogs = state.clientLogs.length ? state.clientLogs : [];
  const sections = [];

  if (clientLogs.length) {
    sections.push("[Client]");
    sections.push(...clientLogs);
  }

  if (serverLogs.length) {
    sections.push("[Server]");
    sections.push(...serverLogs);
  }

  elements.aiLogs.textContent = sections.length ? sections.join("\n") : "No logs yet.";
}

function logClient(message, extra = "") {
  const line = [`[${new Date().toISOString()}]`, message, extra].filter(Boolean).join(" ");
  state.clientLogs = [line, ...state.clientLogs].slice(0, 80);
  elements.aiLogs.textContent = ["[Client]", ...state.clientLogs].join("\n");
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    state.lessonTitle = parsed.lessonTitle || "";
    state.lessonText = parsed.lessonText || "";
    state.words = parsed.words || {};
    state.currentPageIndex = parsed.currentPageIndex || 0;
    state.selectedWord = null;
    state.pages = buildPages(state.lessonText);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function saveState() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      lessonTitle: state.lessonTitle,
      lessonText: state.lessonText,
      words: state.words,
      currentPageIndex: state.currentPageIndex
    })
  );
}

function normalizeWord(word) {
  return word.toLowerCase();
}

function tokenize(text) {
  return text.match(/[\p{L}\p{N}'-]+|[^\s]/gu) || [];
}

function isWordToken(token) {
  return /[\p{L}\p{N}]/u.test(token);
}

function countWords(text) {
  return tokenize(text).filter(isWordToken).length;
}

function splitIntoParagraphs(text) {
  return text
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function splitIntoSentences(text) {
  return text
    .replace(/\r/g, " ")
    .split(/(?<=[.!?])\s+/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function buildPages(text) {
  const paragraphs = splitIntoParagraphs(text);
  if (!paragraphs.length) {
    return [];
  }

  const pages = [];
  let currentParagraphs = [];
  let currentWordCount = 0;

  paragraphs.forEach((paragraph) => {
    const paragraphWordCount = countWords(paragraph);
    const wouldExceedMax = currentParagraphs.length > 0 && currentWordCount + paragraphWordCount > MAX_PAGE_WORDS;
    const alreadyHitTarget = currentParagraphs.length > 0 && currentWordCount >= TARGET_PAGE_WORDS;

    if (wouldExceedMax || alreadyHitTarget) {
      pages.push({
        paragraphs: currentParagraphs,
        wordCount: currentWordCount
      });
      currentParagraphs = [];
      currentWordCount = 0;
    }

    currentParagraphs.push(paragraph);
    currentWordCount += paragraphWordCount;
  });

  if (currentParagraphs.length) {
    pages.push({
      paragraphs: currentParagraphs,
      wordCount: currentWordCount
    });
  }

  return pages;
}

function parseSrt(text) {
  return text
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => block.split("\n").slice(2).join(" ").trim())
    .filter(Boolean)
    .join("\n\n");
}

function dirname(path) {
  const normalized = path.replace(/\\/g, "/");
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash === -1) {
    return "";
  }
  return normalized.slice(0, lastSlash);
}

function resolvePath(base, target) {
  if (!target) {
    return base || "";
  }

  const cleanedTarget = target.replace(/\\/g, "/");
  if (/^[a-z]+:/i.test(cleanedTarget)) {
    return cleanedTarget;
  }

  const stack = [];
  const baseParts = (base || "").split("/").filter(Boolean);
  const targetParts = cleanedTarget.split("/").filter(Boolean);

  if (!cleanedTarget.startsWith("/")) {
    stack.push(...baseParts);
  }

  targetParts.forEach((part) => {
    if (part === ".") {
      return;
    }
    if (part === "..") {
      stack.pop();
      return;
    }
    stack.push(part);
  });

  return stack.join("/");
}

function getFirstTagText(doc, tagName) {
  const direct = doc.getElementsByTagName(tagName)[0];
  if (direct?.textContent) {
    return direct.textContent.trim();
  }

  const anyNs = doc.getElementsByTagNameNS("*", tagName)[0];
  return anyNs?.textContent?.trim() || "";
}

function getHtmlText(htmlString) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, "text/html");
  const blockSelectors = "p, div, li, h1, h2, h3, h4, h5, h6, blockquote";
  const blocks = [...doc.body.querySelectorAll(blockSelectors)]
    .map((node) => node.textContent.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (blocks.length) {
    return blocks.join("\n\n");
  }

  return doc.body.textContent.replace(/\s+/g, " ").trim();
}

async function parseEpub(file) {
  if (!window.JSZip) {
    throw new Error("JSZip failed to load.");
  }

  const zip = await window.JSZip.loadAsync(file);
  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) {
    throw new Error("Invalid EPUB: missing container.xml");
  }

  const containerXml = await containerFile.async("string");
  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXml, "application/xml");
  const opfPath = containerDoc.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) {
    throw new Error("Invalid EPUB: missing OPF package path");
  }

  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error("Invalid EPUB: OPF package not found");
  }

  const opfXml = await opfFile.async("string");
  const opfDoc = parser.parseFromString(opfXml, "application/xml");
  const metadataTitle = getFirstTagText(opfDoc, "title");
  const opfDir = dirname(opfPath);

  const manifestMap = new Map(
    [...opfDoc.querySelectorAll("manifest > item")].map((item) => [
      item.getAttribute("id"),
      {
        href: item.getAttribute("href") || "",
        mediaType: item.getAttribute("media-type") || ""
      }
    ])
  );

  const spineItems = [...opfDoc.querySelectorAll("spine > itemref")]
    .map((itemref) => manifestMap.get(itemref.getAttribute("idref")))
    .filter((item) => item && /html|xhtml/i.test(item.mediaType));

  const sections = [];
  for (const item of spineItems) {
    const sectionPath = resolvePath(opfDir, item.href);
    const sectionFile = zip.file(sectionPath);
    if (!sectionFile) {
      continue;
    }
    const sectionHtml = await sectionFile.async("string");
    const sectionText = getHtmlText(sectionHtml);
    if (sectionText) {
      sections.push(sectionText);
    }
  }

  if (!sections.length) {
    throw new Error("EPUB contains no readable text sections");
  }

  return {
    title: metadataTitle || file.name.replace(/\.[^.]+$/, ""),
    text: sections.join("\n\n")
  };
}

function clampPageIndex() {
  if (!state.pages.length) {
    state.currentPageIndex = 0;
    return;
  }

  if (state.currentPageIndex < 0) {
    state.currentPageIndex = 0;
  }

  if (state.currentPageIndex >= state.pages.length) {
    state.currentPageIndex = state.pages.length - 1;
  }
}

function mergeWords(target, source) {
  Object.entries(source || {}).forEach(([key, value]) => {
    target[key] = {
      ...(target[key] || {}),
      ...value
    };
  });
}

function getKnownWordEntry(key) {
  const knownEntry = state.knownWords[key];
  if (!knownEntry) {
    return null;
  }

  return {
    original: knownEntry.original || key,
    status: "known",
    meaning: knownEntry.meaning || "",
    analysis: knownEntry.analysis || "",
    context: knownEntry.context || "",
    reviewAddedAt: knownEntry.reviewAddedAt || 0
  };
}

function getWordEntry(word, context = "") {
  const key = normalizeWord(word);
  const knownEntry = getKnownWordEntry(key);

  if (!state.words[key]) {
    state.words[key] = knownEntry || {
      original: word,
      status: "new",
      meaning: "",
      analysis: "",
      context,
      reviewAddedAt: Date.now()
    };
  }

  if (!state.words[key].original) {
    state.words[key].original = word;
  }

  if (knownEntry && state.words[key].status !== "learning") {
    state.words[key].status = "known";
    state.words[key].meaning = state.words[key].meaning || knownEntry.meaning;
    state.words[key].analysis = state.words[key].analysis || knownEntry.analysis;
  }

  if (context) {
    state.words[key].context = context;
  }

  return state.words[key];
}

function getStatusLabel(status) {
  if (status === "known") return "Known";
  if (status === "learning") return "Learning";
  return "New";
}

function sentenceContainsWord(sentence, word) {
  const normalized = normalizeWord(word);
  return tokenize(sentence).some((token) => isWordToken(token) && normalizeWord(token) === normalized);
}

function getSentenceContext(text, word) {
  const sentences = splitIntoSentences(text);
  const match = sentences.find((sentence) => sentenceContainsWord(sentence, word));
  return match || text;
}

function getPageWordKeys(page) {
  const keys = new Set();
  page.paragraphs.forEach((paragraph) => {
    tokenize(paragraph).forEach((token) => {
      if (isWordToken(token)) {
        keys.add(normalizeWord(token));
      }
    });
  });
  return [...keys];
}

async function fetchKnownWords() {
  try {
    const response = await fetch(WORDS_API_URL);
    if (!response.ok) {
      throw new Error("Failed to load word database");
    }
    const payload = await response.json();
    state.knownWords = payload.words || {};
    state.syncAvailable = true;
    mergeWords(state.words, state.knownWords);
  } catch {
    state.syncAvailable = false;
  }
}

async function persistWords(entries) {
  if (!state.syncAvailable || !entries.length) {
    return;
  }

  const payload = {
    words: entries.map((entry) => ({
      word: entry.word,
      original: entry.original,
      status: entry.status,
      meaning: entry.meaning || "",
      analysis: entry.analysis || "",
      context: entry.context || "",
      reviewAddedAt: entry.reviewAddedAt || 0
    }))
  };

  try {
    const response = await fetch(WORDS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error("Failed to save words");
    }

    const data = await response.json();
    state.knownWords = data.words || state.knownWords;
  } catch {
    state.syncAvailable = false;
  }
}

function collectPersistableWords(keys) {
  return keys
    .map((key) => {
      const entry = state.words[key];
      if (!entry) {
        return null;
      }

      return {
        word: key,
        original: entry.original || key,
        status: entry.status || "new",
        meaning: entry.meaning || "",
        analysis: entry.analysis || "",
        context: entry.context || "",
        reviewAddedAt: entry.reviewAddedAt || 0
      };
    })
    .filter(Boolean);
}

async function finalizePage(index) {
  const page = state.pages[index];
  if (!page) {
    return;
  }

  const keys = getPageWordKeys(page);

  keys.forEach((key) => {
    const context = page.paragraphs
      .map((paragraph) => getSentenceContext(paragraph, key))
      .find(Boolean) || page.paragraphs[0] || "";
    const entry = state.words[key] || getWordEntry(key, context);
    entry.context = context;

    if (entry.status === "learning") {
      delete state.knownWords[key];
      return;
    }

    entry.status = "known";
    state.knownWords[key] = {
      original: entry.original || key,
      status: "known",
      meaning: entry.meaning || "",
      analysis: entry.analysis || "",
      context,
      reviewAddedAt: entry.reviewAddedAt || 0
    };
  });

  saveState();
  renderStats();
  renderReviewList();
  renderWordPanel();
  await persistWords(collectPersistableWords(keys));
}

function createTokenNode(token, context) {
  if (!isWordToken(token)) {
    return document.createTextNode(token);
  }

  const sentenceContext = getSentenceContext(context, token);
  const entry = getWordEntry(token, sentenceContext);
  const key = normalizeWord(token);
  const span = document.createElement("span");
  span.textContent = token;
  span.className = `inline-word status-${entry.status}`;
  if (state.selectedWord === key) {
    span.classList.add("is-selected");
  }
  span.dataset.word = key;
  span.addEventListener("click", () => {
    state.selectedWord = key;
    getWordEntry(token, sentenceContext);
    renderReader();
    renderWordPanel();
  });
  return span;
}

function needsSpaceBeforeToken(token, previousToken) {
  if (!previousToken) {
    return false;
  }

  if (/^[,.;:!?%)\]"']$/.test(token)) {
    return false;
  }

  if (/^[([{"]$/.test(previousToken)) {
    return false;
  }

  return true;
}

function appendParagraphContent(paragraphElement, paragraph) {
  const tokens = tokenize(paragraph);

  tokens.forEach((token, index) => {
    const prevToken = index > 0 ? tokens[index - 1] : "";
    if (needsSpaceBeforeToken(token, prevToken)) {
      paragraphElement.appendChild(document.createTextNode(" "));
    }

    paragraphElement.appendChild(createTokenNode(token, paragraph));
  });
}

function renderReader() {
  const text = state.lessonText.trim();
  const title = state.lessonTitle.trim() || "Reader";
  state.pages = buildPages(text);
  clampPageIndex();

  elements.readerTitle.textContent = title;
  elements.readerContent.innerHTML = "";

  if (!text || !state.pages.length) {
    elements.readerEmpty.style.display = "block";
    elements.sentenceControls.classList.add("hidden");
    return;
  }

  const activePage = state.pages[state.currentPageIndex];

  elements.readerEmpty.style.display = "none";
  elements.sentenceControls.classList.remove("hidden");
  elements.sentenceCounter.textContent = `Page ${state.currentPageIndex + 1} / ${state.pages.length}`;
  elements.sentenceModeLabel.textContent = `${activePage.wordCount} words, ${activePage.paragraphs.length} paragraphs`;
  elements.prevSentenceBtn.disabled = state.currentPageIndex === 0;
  elements.nextSentenceBtn.disabled = state.currentPageIndex === state.pages.length - 1;

  activePage.paragraphs.forEach((paragraph) => {
    const paragraphElement = document.createElement("p");
    paragraphElement.className = "reader-paragraph";
    appendParagraphContent(paragraphElement, paragraph);
    elements.readerContent.appendChild(paragraphElement);
  });

  saveState();
}

function renderWordPanel() {
  if (!state.selectedWord) {
    elements.wordEmpty.style.display = "block";
    elements.wordCard.classList.add("hidden");
    return;
  }

  const entry = state.words[state.selectedWord];
  if (!entry) {
    elements.wordEmpty.style.display = "block";
    elements.wordCard.classList.add("hidden");
    return;
  }

  elements.wordEmpty.style.display = "none";
  elements.wordCard.classList.remove("hidden");
  elements.selectedWord.textContent = entry.original;
  elements.selectedStatusBadge.textContent = getStatusLabel(entry.status);
  elements.selectedStatusBadge.className = `status-badge status-${entry.status}`;
  elements.wordMeaning.value = entry.meaning || "";
  elements.wordAnalysis.value = entry.analysis || "";
  elements.wordContext.textContent = entry.context || "No context yet.";
}

function renderStats() {
  const words = Object.values(state.words);
  const counts = words.reduce(
    (acc, item) => {
      acc[item.status] += 1;
      return acc;
    },
    { new: 0, learning: 0, known: 0 }
  );

  elements.newCount.textContent = counts.new;
  elements.learningCount.textContent = counts.learning;
  elements.knownCount.textContent = counts.known;
}

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function renderReviewList() {
  const reviewWords = Object.entries(state.words)
    .filter(([, item]) => item.status === "learning")
    .map(([key, item]) => ({
      key,
      ...item,
      futureCount: countFutureOccurrences(key)
    }))
    .sort((left, right) => {
      if (right.futureCount !== left.futureCount) {
        return right.futureCount - left.futureCount;
      }
      return (right.reviewAddedAt || 0) - (left.reviewAddedAt || 0);
    });

  elements.reviewList.innerHTML = "";

  if (!reviewWords.length) {
    elements.reviewEmpty.style.display = "block";
    return;
  }

  elements.reviewEmpty.style.display = "none";

  reviewWords.forEach((item) => {
    const fragment = elements.reviewItemTemplate.content.cloneNode(true);
    fragment.querySelector(".review-word").textContent = item.original;
    fragment.querySelector(".review-meaning").textContent = item.meaning || "No note yet.";
    fragment.querySelector(".review-context").textContent =
      [item.context || "No saved context.", item.analysis || ""].filter(Boolean).join(" | ");

    fragment.querySelectorAll(".mini-button").forEach((button) => {
      button.addEventListener("click", async () => {
        state.words[item.key].status = button.dataset.action;
        if (button.dataset.action === "learning" || button.dataset.action === "new") {
          state.words[item.key].reviewAddedAt = Date.now();
        }
        if (button.dataset.action === "known") {
          state.knownWords[item.key] = {
            original: state.words[item.key].original,
            status: "known",
            meaning: state.words[item.key].meaning || "",
            analysis: state.words[item.key].analysis || "",
            context: state.words[item.key].context || "",
            reviewAddedAt: state.words[item.key].reviewAddedAt || 0
          };
        } else {
          delete state.knownWords[item.key];
        }
        if (state.selectedWord === item.key) {
          renderWordPanel();
        }
        saveState();
        renderReader();
        renderStats();
        renderReviewList();
        await persistWords(collectPersistableWords([item.key]));
      });
    });

    elements.reviewList.appendChild(fragment);
  });
}

function renderAll() {
  renderReader();
  renderWordPanel();
  renderStats();
  renderReviewList();
}

function countOccurrencesInText(text, key) {
  return tokenize(text).reduce((total, token) => {
    if (!isWordToken(token)) {
      return total;
    }
    return total + (normalizeWord(token) === key ? 1 : 0);
  }, 0);
}

function countFutureOccurrences(key) {
  return state.pages
    .slice(state.currentPageIndex + 1)
    .reduce((total, page) => {
      const pageText = page.paragraphs.join(" ");
      return total + countOccurrencesInText(pageText, key);
    }, 0);
}

async function setLessonContent(title, text) {
  state.lessonTitle = title;
  state.lessonText = text;
  state.pages = buildPages(text);
  state.currentPageIndex = 0;
  state.selectedWord = null;
  elements.lessonTitle.value = title;
  elements.lessonText.value = text;

  state.pages.forEach((page) => {
    page.paragraphs.forEach((paragraph) => {
      tokenize(paragraph).forEach((token) => {
        if (isWordToken(token)) {
          getWordEntry(token, getSentenceContext(paragraph, token));
        }
      });
    });
  });

  saveState();
  renderAll();
}

async function goToPage(nextIndex) {
  const previousIndex = state.currentPageIndex;
  await finalizePage(previousIndex);
  state.currentPageIndex = nextIndex;
  clampPageIndex();
  renderReader();
}

function saveSelectedWordDetails() {
  if (!state.selectedWord || !state.words[state.selectedWord]) {
    return;
  }

  state.words[state.selectedWord].meaning = elements.wordMeaning.value;
  state.words[state.selectedWord].analysis = elements.wordAnalysis.value;
  if (state.words[state.selectedWord].status === "known") {
    state.knownWords[state.selectedWord] = {
      original: state.words[state.selectedWord].original,
      status: "known",
      meaning: state.words[state.selectedWord].meaning || "",
      analysis: state.words[state.selectedWord].analysis || "",
      context: state.words[state.selectedWord].context || "",
      reviewAddedAt: state.words[state.selectedWord].reviewAddedAt || 0
    };
  }
  saveState();
}

async function requestAiExplanation(word) {
  const entry = state.words[word];
  logClient("AI request started", `word=${word}`);
  const response = await fetch("/api/explain-word", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      word,
      sentence: entry?.context || "",
      lessonTitle: state.lessonTitle || ""
    })
  });

  logClient("AI response received", `status=${response.status}`);

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "AI request failed" }));
    logClient("AI response error", error.error || "unknown error");
    throw new Error(error.error || "AI request failed");
  }

  logClient("AI response parsed");
  return response.json();
}

function getExportableWords() {
  return Object.entries(state.words)
    .filter(([, item]) => item.status !== "known" || item.meaning || item.analysis)
    .map(([key, item]) => ({
      word: item.original || key,
      sentence: item.context || "",
      chinese: item.meaning || "",
      analysis: item.analysis || "",
      status: item.status
    }));
}

function downloadTextFile(filename, content, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function exportFlashcards() {
  const cards = getExportableWords();
  if (!cards.length) {
    elements.importStatus.textContent = "No marked words to export";
    return;
  }

  const markdown = cards
    .map((card, index) => {
      const lines = [
        `## Card ${index + 1}: ${card.word}`,
        "",
        `- Word: ${card.word}`,
        `- Example: ${card.sentence || "N/A"}`,
        `- Chinese: ${card.chinese || "N/A"}`,
        `- Analysis: ${card.analysis || "N/A"}`,
        `- Status: ${card.status}`
      ];
      return lines.join("\n");
    })
    .join("\n\n");

  downloadTextFile("lingq-flashcards.md", markdown, "text/markdown;charset=utf-8");
  downloadTextFile("lingq-flashcards.json", JSON.stringify(cards, null, 2), "application/json;charset=utf-8");
  elements.importStatus.textContent = `Exported ${cards.length} flashcards`;
}

elements.renderLessonBtn.addEventListener("click", async () => {
  await setLessonContent(elements.lessonTitle.value, elements.lessonText.value);
});

elements.clearLessonBtn.addEventListener("click", () => {
  state.lessonTitle = "";
  state.lessonText = "";
  state.pages = [];
  state.currentPageIndex = 0;
  state.selectedWord = null;
  state.words = { ...state.knownWords };
  elements.lessonTitle.value = "";
  elements.lessonText.value = "";
  elements.lessonFile.value = "";
  elements.importStatus.textContent = "Supports .txt, .srt, and .epub";
  saveState();
  renderAll();
});

elements.loadSampleBtn.addEventListener("click", async () => {
  await setLessonContent(sampleLesson.title, sampleLesson.text);
  elements.importStatus.textContent = "Sample lesson loaded";
});

elements.lessonFile.addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) {
    return;
  }

  try {
    elements.importStatus.textContent = `Importing ${file.name}...`;

    if (file.name.toLowerCase().endsWith(".epub")) {
      const lesson = await parseEpub(file);
      await setLessonContent(lesson.title, lesson.text);
    } else {
      const rawText = await file.text();
      const lessonText = file.name.toLowerCase().endsWith(".srt") ? parseSrt(rawText) : rawText;
      const title = file.name.replace(/\.[^.]+$/, "");
      await setLessonContent(title, lessonText);
    }

    elements.importStatus.textContent = `${file.name} imported`;
  } catch (error) {
    elements.importStatus.textContent = error.message || "Import failed";
  }
});

elements.wordMeaning.addEventListener("input", async (event) => {
  if (!state.selectedWord) {
    return;
  }

  state.words[state.selectedWord].meaning = event.target.value;
  if (state.words[state.selectedWord].status === "known") {
    state.knownWords[state.selectedWord] = {
      original: state.words[state.selectedWord].original,
      status: "known",
      meaning: state.words[state.selectedWord].meaning || "",
      analysis: state.words[state.selectedWord].analysis || "",
      context: state.words[state.selectedWord].context || "",
      reviewAddedAt: state.words[state.selectedWord].reviewAddedAt || 0
    };
    await persistWords(collectPersistableWords([state.selectedWord]));
  }
  saveState();
  renderReviewList();
});

elements.wordAnalysis.addEventListener("input", async (event) => {
  if (!state.selectedWord) {
    return;
  }

  state.words[state.selectedWord].analysis = event.target.value;
  if (state.words[state.selectedWord].status === "known") {
    state.knownWords[state.selectedWord] = {
      original: state.words[state.selectedWord].original,
      status: "known",
      meaning: state.words[state.selectedWord].meaning || "",
      analysis: state.words[state.selectedWord].analysis || "",
      context: state.words[state.selectedWord].context || "",
      reviewAddedAt: state.words[state.selectedWord].reviewAddedAt || 0
    };
    await persistWords(collectPersistableWords([state.selectedWord]));
  }
  saveState();
  renderReviewList();
});

elements.aiExplainBtn.addEventListener("click", async () => {
  if (!state.selectedWord) {
    logClient("AI click ignored", "no selected word");
    return;
  }

  const previousText = elements.aiExplainBtn.textContent;
  elements.aiExplainBtn.disabled = true;
  elements.aiExplainBtn.textContent = "Thinking...";
  logClient("AI Explain clicked", `word=${state.selectedWord}`);

  try {
    const result = await requestAiExplanation(state.selectedWord);
    state.words[state.selectedWord].meaning = result.chinese_meaning || state.words[state.selectedWord].meaning || "";
    state.words[state.selectedWord].analysis = result.analysis || state.words[state.selectedWord].analysis || "";
    elements.wordMeaning.value = state.words[state.selectedWord].meaning;
    elements.wordAnalysis.value = state.words[state.selectedWord].analysis;
    saveSelectedWordDetails();
    renderReviewList();
    if (state.words[state.selectedWord].status === "known") {
      await persistWords(collectPersistableWords([state.selectedWord]));
    }
    elements.importStatus.textContent = `AI explained ${state.words[state.selectedWord].original}`;
    logClient("AI explain succeeded", `word=${state.selectedWord}`);
    await refreshAiLogs();
  } catch (error) {
    const message = error.message || "AI explanation failed";
    elements.importStatus.textContent = message;
    logClient("AI explain failed", message);
    await refreshAiLogs();
    window.alert(`AI Explain failed: ${message}`);
  } finally {
    elements.aiExplainBtn.disabled = false;
    elements.aiExplainBtn.textContent = previousText;
  }
});

document.querySelectorAll(".status-button").forEach((button) => {
  button.addEventListener("click", async () => {
    if (!state.selectedWord) {
      return;
    }

    const key = state.selectedWord;
    state.words[key].status = button.dataset.status;
    if (button.dataset.status === "learning" || button.dataset.status === "new") {
      state.words[key].reviewAddedAt = Date.now();
    }
    if (button.dataset.status === "known") {
      state.knownWords[key] = {
        original: state.words[key].original,
        status: "known",
        meaning: state.words[key].meaning || "",
        analysis: state.words[key].analysis || "",
        context: state.words[key].context || "",
        reviewAddedAt: state.words[key].reviewAddedAt || 0
      };
    } else {
      delete state.knownWords[key];
    }
    saveState();
    renderReader();
    renderWordPanel();
    renderStats();
    renderReviewList();
    await persistWords(collectPersistableWords([key]));
  });
});

elements.shuffleReviewBtn.addEventListener("click", () => {
  renderReviewList();
});

elements.exportCardsBtn.addEventListener("click", () => {
  exportFlashcards();
});

elements.saveAiConfigBtn.addEventListener("click", async () => {
  const originalText = elements.saveAiConfigBtn.textContent;
  elements.saveAiConfigBtn.disabled = true;
  elements.saveAiConfigBtn.textContent = "Saving...";

  try {
    await saveAiConfig();
    elements.importStatus.textContent = "AI config saved";
    logClient("AI config saved", `baseUrl=${elements.aiBaseUrl.value.trim()} model=${elements.aiModel.value.trim()}`);
  } catch (error) {
    elements.importStatus.textContent = error.message || "Failed to save AI config";
    logClient("AI config save failed", error.message || "unknown error");
  } finally {
    elements.saveAiConfigBtn.disabled = false;
    elements.saveAiConfigBtn.textContent = originalText;
  }
});

elements.refreshLogsBtn.addEventListener("click", async () => {
  await refreshAiLogs();
});

elements.resetProgressBtn.addEventListener("click", () => {
  state.words = { ...state.knownWords };
  state.selectedWord = null;
  saveState();
  renderAll();
});

elements.prevSentenceBtn.addEventListener("click", async () => {
  if (state.currentPageIndex === 0) {
    return;
  }
  await goToPage(state.currentPageIndex - 1);
});

elements.nextSentenceBtn.addEventListener("click", async () => {
  if (state.currentPageIndex >= state.pages.length - 1) {
    return;
  }
  await goToPage(state.currentPageIndex + 1);
});

async function init() {
  loadState();
  await fetchKnownWords();
  const aiConfig = await fetchAiConfig();
  elements.aiBaseUrl.value = aiConfig.baseUrl || "";
  elements.aiApiKey.value = aiConfig.apiKey || "";
  elements.aiModel.value = aiConfig.model || "";
  elements.lessonTitle.value = state.lessonTitle;
  elements.lessonText.value = state.lessonText;
  renderAll();
  logClient("Client initialized");
  await refreshAiLogs();
  elements.importStatus.textContent = state.syncAvailable
    ? "Supports .txt, .srt, and .epub. Known-word DB connected."
    : "Supports .txt, .srt, and .epub. DB offline; using browser cache.";
}

init();
