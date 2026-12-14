/* Карточки · Алгоритмы — заучивание по контролю 01.12.2026.
   Режимы: карточки (переворот + самооценка), тест (варианты), список.
   Ответы — готовый HTML (таблицы, код, схемы) + формулы KaTeX (\(...\) и \[...\]).
   Прогресс хранится в localStorage. Данные — из cards-data.js (window.ALGO_CARDS). */
(function () {
  "use strict";

  const DATA = window.ALGO_CARDS || { cards: [], blocks: {} };
  const ALL = DATA.cards.slice();
  const BLOCKS = DATA.blocks || {};
  const STORE = "cards-algo-progress-v1";

  let progress = load();

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; }
    catch (e) { return {}; }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(progress)); } catch (e) {}
  }

  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- KaTeX
  function math(el) {
    if (window.renderMathInElement) {
      try {
        renderMathInElement(el, {
          delimiters: [
            { left: "\\[", right: "\\]", display: true },
            { left: "\\(", right: "\\)", display: false }
          ],
          throwOnError: false
        });
      } catch (e) {}
    }
  }
  function setText(el, text) {
    // оборачиваем в один span: иначе flex-контейнер раскидывает текст
    // и формулы KaTeX по отдельным «колонкам»
    el.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = text;
    el.appendChild(span);
    math(span);
  }
  function fillAnswer(el, card) {
    // ответ уже в виде HTML (p, ul/ol, table, pre.code, figure.fig)
    el.innerHTML = card.a || "";
    math(el);
    wireZoom(el);
  }
  function wireZoom(el) {
    el.querySelectorAll(".fig").forEach((f) => {
      f.addEventListener("click", (ev) => { ev.stopPropagation(); zoom(f); });
    });
  }
  let zoomed = null;
  function zoom(f) {
    if (zoomed) { zoomed.classList.remove("is-zoom"); document.body.classList.remove("has-zoom"); if (zoomed === f) { zoomed = null; return; } }
    f.classList.add("is-zoom");
    document.body.classList.add("has-zoom");
    zoomed = f;
  }
  document.addEventListener("click", () => {
    if (zoomed) { zoomed.classList.remove("is-zoom"); document.body.classList.remove("has-zoom"); zoomed = null; }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && zoomed) { zoomed.classList.remove("is-zoom"); document.body.classList.remove("has-zoom"); zoomed = null; }
  });

  // ---------------------------------------------------------------- состояние
  let activeBlock = 0;
  let activeTopics = new Set();
  let onlyNew = false;
  let doShuffle = true;

  let deck = [];
  let deckPos = 0;
  let flipped = false;

  // ---------------------------------------------------------------- утилиты
  function inBlock(c) { return activeBlock === 0 || c.block === activeBlock; }

  function topics() {
    const t = [];
    ALL.filter(inBlock).forEach((c) => { if (!t.includes(c.topic)) t.push(c.topic); });
    return t;
  }

  function filtered() {
    return ALL.filter((c) => {
      if (!inBlock(c)) return false;
      if (activeTopics.size && !activeTopics.has(c.topic)) return false;
      if (onlyNew && progress[c.id] === "know") return false;
      return true;
    });
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function shortAnswer(card) {
    const src = card.ap || card.a || "";
    return safeTrim(src, 260);
  }

  function safeTrim(text, limit) {
    text = text.replace(/\s+/g, " ").trim();
    if (text.length <= limit) return text;
    let cut = text.slice(0, limit);
    const sp = cut.lastIndexOf(" ");
    if (sp > limit * 0.6) cut = cut.slice(0, sp);
    return cut + " …";
  }

  // ---------------------------------------------------------------- прогресс
  function inScope() { return ALL.filter(inBlock); }
  function known() { return inScope().filter((c) => progress[c.id] === "know").length; }

  function renderProgress() {
    const total = inScope().length;
    const k = known();
    $("pfill").style.width = total ? (k / total * 100) + "%" : "0%";
    $("ptxt").textContent = "выучено " + k + " из " + total +
      (total ? "  ·  " + Math.round(k / total * 100) + "%" : "") +
      (activeBlock ? "  ·  " + (BLOCKS[activeBlock] || ("раздел " + activeBlock)) : "  ·  все разделы");
  }

  // ---------------------------------------------------------------- чипы блоков
  function renderBlocks() {
    const box = $("blocks");
    box.innerHTML = "";
    const add = (label, val) => {
      const b = document.createElement("button");
      b.className = "chip block-chip" + (activeBlock === val ? " is-on" : "");
      b.textContent = label;
      b.addEventListener("click", () => {
        activeBlock = val;
        activeTopics.clear();
        renderBlocks(); renderTopics(); rebuildDeck(); renderList(); renderProgress();
        if (testState) startTest();
      });
      box.appendChild(b);
    };
    add("все вопросы", 0);
    Object.keys(BLOCKS).map(Number).sort((a, b) => a - b).forEach((n) => {
      const count = ALL.filter((c) => c.block === n).length;
      add(BLOCKS[n] + " · " + count, n);
    });
  }

  // ---------------------------------------------------------------- чипы тем
  function renderTopics() {
    const box = $("topics");
    box.innerHTML = "";
    const mk = (label, on, fn) => {
      const b = document.createElement("button");
      b.className = "chip" + (on ? " is-on" : "");
      b.textContent = label;
      b.addEventListener("click", fn);
      box.appendChild(b);
    };
    mk("все", activeTopics.size === 0, () => { activeTopics.clear(); renderTopics(); rebuildDeck(); renderProgress(); });
    topics().forEach((t) => {
      mk(t, activeTopics.has(t), () => {
        if (activeTopics.has(t)) activeTopics.delete(t); else activeTopics.add(t);
        renderTopics(); rebuildDeck(); renderProgress();
      });
    });
  }

  // ---------------------------------------------------------------- карточки
  function rebuildDeck() {
    const ids = filtered().map((c) => c.id);
    deck = doShuffle ? shuffle(ids) : ids;
    deckPos = 0;
    flipped = false;
    renderCard();
  }

  function cardById(id) { return ALL.find((c) => c.id === id); }

  function renderCard() {
    const flash = $("flash");
    const done = $("f-done");
    const stage = $("f-actions");
    if (deckPos >= deck.length) {
      flash.hidden = true; stage.hidden = true; done.hidden = false;
      const k = known(), total = inScope().length;
      $("f-done-txt").textContent = "Пройдено карточек: " + deck.length +
        ". Всего выучено " + k + " из " + total + ".";
      return;
    }
    flash.hidden = false; done.hidden = true; stage.hidden = false;

    const c = cardById(deck[deckPos]);
    if (!c) { deckPos++; return renderCard(); }

    flash.classList.toggle("is-flipped", flipped);
    $("f-meta").textContent = c.topic + " · вопрос " + c.id;
    setText($("f-q"), c.q);
    $("f-id").textContent = c.id;
    fillAnswer($("f-a"), c);

    const st = progress[c.id];
    $("f-no").style.outline = st === "dont" ? "2px solid rgba(224,122,95,.6)" : "none";
    $("f-yes").style.outline = st === "know" ? "2px solid rgba(63,191,127,.6)" : "none";
  }

  function flip() {
    flipped = !flipped;
    $("flash").classList.toggle("is-flipped", flipped);
  }

  function grade(ok) {
    const id = deck[deckPos];
    if (id == null) return;
    progress[id] = ok ? "know" : "dont";
    save();
    renderProgress();
    if (!ok) deck.push(id);
    deckPos++;
    flipped = false;
    renderCard();
    renderList();
  }

  // ---------------------------------------------------------------- тест
  let testState = null;

  function buildTest() {
    const scope = inScope();
    const pool = shuffle(filtered().length >= 4 ? filtered() : scope);
    return pool.map((card) => {
      const same = shuffle(scope.filter((c) => c.id !== card.id && c.topic === card.topic));
      const other = shuffle(scope.filter((c) => c.id !== card.id && c.topic !== card.topic));
      const distract = same.concat(other).slice(0, 3);
      const opts = shuffle([card].concat(distract).map((c) => ({ id: c.id, text: shortAnswer(c) })));
      return { card: card, opts: opts };
    });
  }

  function startTest() {
    testState = { items: buildTest(), pos: 0, right: 0, answered: 0, done: false, locked: false };
    renderTest();
  }

  function renderTest() {
    const st = testState;
    const q = $("t-q"), optsBox = $("t-opts"), fb = $("t-fb"), next = $("t-next");

    if (!st || st.pos >= st.items.length) {
      setText(q, st ? "Тест завершён" : "—");
      optsBox.innerHTML = "";
      if (st) {
        const pct = st.answered ? Math.round(st.right / st.answered * 100) : 0;
        fb.innerHTML = "<b>Результат:</b> " + st.right + " из " + st.answered +
          " правильных (" + pct + "%).";
        math(fb);
      }
      next.hidden = true;
      $("t-score").textContent = st ? st.right + " / " + st.answered : "0 / 0";
      return;
    }

    const item = st.items[st.pos];
    $("t-num").textContent = "вопрос " + (st.pos + 1) + " из " + st.items.length;
    $("t-id").textContent = item.card.id;
    $("t-pool").textContent = activeBlock ? (BLOCKS[activeBlock] || ("раздел " + activeBlock)) : "все вопросы";
    $("t-score").textContent = st.right + " / " + st.answered;
    setText(q, item.card.q);
    fb.textContent = "";
    next.hidden = true;
    st.locked = false;

    optsBox.innerHTML = "";
    item.opts.forEach((o, i) => {
      const b = document.createElement("button");
      b.className = "opt";
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = (i + 1);
      const txt = document.createElement("span");
      txt.className = "opt-txt";
      b.appendChild(tag); b.appendChild(txt);
      txt.textContent = o.text;
      math(txt);
      b.addEventListener("click", () => answerTest(item, o, b));
      optsBox.appendChild(b);
    });
  }

  function answerTest(item, chosen, btn) {
    const st = testState;
    if (!st || st.locked) return;
    st.locked = true;
    const isRight = chosen.id === item.card.id;
    const fb = $("t-fb");

    [...$("t-opts").children].forEach((el) => {
      el.disabled = true;
      const idx = parseInt(el.querySelector(".tag").textContent, 10) - 1;
      const o = item.opts[idx];
      if (o.id === item.card.id) el.classList.add("is-right");
    });
    if (!isRight) btn.classList.add("is-wrong");

    progress[item.card.id] = isRight ? "know" : (progress[item.card.id] === "know" ? "know" : "dont");
    save(); renderProgress(); renderList();

    st.answered++;
    if (isRight) st.right++;
    $("t-score").textContent = st.right + " / " + st.answered;
    fb.innerHTML = isRight
      ? "<b style='color:#3fbf7f'>Верно.</b>"
      : "<b style='color:#e07a5f'>Неверно.</b> Правильный ответ — ";
    const extra = document.createElement("span");
    extra.textContent = shortAnswer(item.card);
    fb.appendChild(extra);
    math(fb);

    st.locked = false;
    $("t-next").hidden = false;
  }

  function nextTest() {
    testState.pos++;
    renderTest();
  }

  // ---------------------------------------------------------------- список
  function renderList() {
    const box = $("list");
    box.innerHTML = "";
    ALL.filter((c) => inBlock(c) && (!activeTopics.size || activeTopics.has(c.topic))).forEach((c) => {
      const st = progress[c.id];
      const d = document.createElement("details");
      d.className = "item" + (st === "know" ? " known" : st === "dont" ? " unknown" : "");
      const mark = st === "know" ? "✓" : st === "dont" ? "✕" : "•";

      const sum = document.createElement("summary");
      const m = document.createElement("span"); m.className = "mark"; m.textContent = mark;
      const num = document.createElement("span"); num.className = "num"; num.textContent = "№ " + c.id;
      const qt = document.createElement("span"); qt.className = "q-txt"; qt.textContent = c.q;
      const tt = document.createElement("span"); tt.className = "topic-tag"; tt.textContent = c.topic;
      sum.append(m, num, qt, tt);

      const ans = document.createElement("div"); ans.className = "ans";
      fillAnswer(ans, c);

      d.append(sum, ans);
      box.appendChild(d);
      math(qt);
    });
  }

  // ---------------------------------------------------------------- режимы
  function setMode(mode) {
    ["cards", "test", "list"].forEach((m) => { $("view-" + m).hidden = (m !== mode); });
    [...$("tabs").children].forEach((b) => b.classList.toggle("is-on", b.dataset.mode === mode));
    if (mode === "test") startTest();
    if (mode === "list") renderList();
    if (mode === "cards") { renderCard(); renderProgress(); }
  }

  // ---------------------------------------------------------------- события
  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (b) setMode(b.dataset.mode);
  });

  $("flash").addEventListener("click", flip);
  $("f-yes").addEventListener("click", (e) => { e.stopPropagation(); grade(true); });
  $("f-no").addEventListener("click", (e) => { e.stopPropagation(); grade(false); });
  $("f-restart").addEventListener("click", () => { deckPos = 0; deck = doShuffle ? shuffle(deck) : deck; renderCard(); });

  $("t-next").addEventListener("click", nextTest);
  $("t-restart").addEventListener("click", startTest);

  $("onlyNew").addEventListener("change", (e) => { onlyNew = e.target.checked; rebuildDeck(); renderList(); });
  $("shuffle").addEventListener("change", (e) => { doShuffle = e.target.checked; rebuildDeck(); });

  $("reset").addEventListener("click", () => {
    if (!confirm("Сбросить весь прогресс?")) return;
    progress = {}; save(); renderProgress(); rebuildDeck(); renderList();
  });

  document.addEventListener("keydown", (e) => {
    if ($("view-cards").hidden) return;
    if (e.target.tagName === "INPUT") return;
    if (zoomed) return;
    if (e.code === "Space") { e.preventDefault(); flip(); }
    else if (e.key === "1") grade(false);
    else if (e.key === "2") grade(true);
  });

  // ---------------------------------------------------------------- старт
  renderBlocks();
  renderTopics();
  renderProgress();
  rebuildDeck();
  renderList();
})();
