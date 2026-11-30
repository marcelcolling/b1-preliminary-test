/*
 * B1 Preliminary – Practice Test · app logic
 * - one question per screen, answers saved on the phone (localStorage)
 * - records when the student leaves the app (visibilitychange)
 * - sends everything to a Google Apps Script web app on submit
 * The answer key is NOT here: grading happens in the teacher's Google account.
 */
(function () {
  "use strict";

  var T = window.B1_TEST;
  var CFG = window.B1_CONFIG || {};
  var W = T.writing;
  var STORE_KEY = "b1test:" + T.id;
  var VERSION = 1;
  var app = document.getElementById("app");

  /* ------------------------------------------------------------------ utils */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function countWords(s) {
    var m = String(s || "").trim().match(/\S+/g);
    return m ? m.length : 0;
  }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }
  function shortCode(id) {
    return String(id || "").replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase();
  }
  function fmtSecs(s) {
    if (s < 60) return s + "s";
    var m = Math.floor(s / 60);
    return m + " min " + (s % 60) + "s";
  }
  function isConfigured() {
    return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(String(CFG.ENDPOINT || "").trim());
  }
  function reducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /* ------------------------------------------------------------------ steps */
  var steps = [{ type: "welcome" }, { type: "rules" }];
  T.parts.forEach(function (p) {
    steps.push({ type: "intro", p: p });
    p.questions.forEach(function (q, i) {
      steps.push({ type: "q", p: p, q: q, i: i });
    });
  });
  steps.push({ type: "wintro" }, { type: "w1" }, { type: "w2" }, { type: "review" });

  var READING_TOTAL = 0;
  T.parts.forEach(function (p) { READING_TOTAL += p.questions.length; });
  var TOTAL = READING_TOTAL + 2; // + writing part 1 and part 2

  function stepIndex(pred) {
    for (var i = 0; i < steps.length; i++) if (pred(steps[i])) return i;
    return -1;
  }
  var IDX = {
    rules: stepIndex(function (s) { return s.type === "rules"; }),
    w1: stepIndex(function (s) { return s.type === "w1"; }),
    w2: stepIndex(function (s) { return s.type === "w2"; }),
    review: stepIndex(function (s) { return s.type === "review"; })
  };
  function stepOfQuestion(n) {
    return stepIndex(function (s) { return s.type === "q" && s.q.n === n; });
  }
  function partById(id) {
    for (var i = 0; i < T.parts.length; i++) if (T.parts[i].id === id) return T.parts[i];
    return null;
  }

  /* ------------------------------------------------------------------ state */
  function freshState() {
    return {
      v: VERSION,
      student: null,
      submissionId: null,
      startedAt: null,
      step: 0,
      returnStep: null,
      answers: {},
      w1: { text: "", paper: false },
      w2: { choice: null, text: "", paper: false },
      leaves: { count: 0, seconds: 0, events: [] },
      hiddenAt: null,
      stars: {},
      submitted: false,
      submittedAt: null
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return freshState();
      var s = JSON.parse(raw);
      if (!s || s.v !== VERSION) return freshState();
      if (!s.student) s.step = 0;
      return s;
    } catch (e) {
      return freshState();
    }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  var state = load();
  var sending = false;
  var lastPct = 0;

  function answered(n) {
    var v = state.answers[n];
    return typeof v === "string" && v.trim() !== "";
  }
  function w1Done() { return state.w1.paper || countWords(state.w1.text) > 0; }
  function w2Done() { return state.w2.paper || (!!state.w2.choice && countWords(state.w2.text) > 0); }
  function answeredCount() {
    var c = 0;
    for (var n = 1; n <= READING_TOTAL; n++) if (answered(n)) c++;
    if (w1Done()) c++;
    if (w2Done()) c++;
    return c;
  }
  function partAnswered(p) {
    var c = 0;
    p.questions.forEach(function (q) { if (answered(q.n)) c++; });
    return c;
  }

  /* ------------------------------------------------------------------ leaving the app */
  function tracking() { return !!state.student && !state.submitted && !sending; }

  function registerReturn() {
    var secs = Math.max(1, Math.round((Date.now() - state.hiddenAt) / 1000));
    state.leaves.count += 1;
    state.leaves.seconds += secs;
    state.leaves.events.push({ at: new Date(state.hiddenAt).toISOString(), s: secs });
    if (state.leaves.events.length > 60) state.leaves.events.shift();
    state.hiddenAt = null;
    save();
    toast("⚠️ You left the test (" + fmtSecs(secs) + "). Your teacher can see this.", "warn", 3800);
  }

  document.addEventListener("visibilitychange", function () {
    if (!tracking()) return;
    if (document.visibilityState === "hidden") {
      if (!state.hiddenAt) state.hiddenAt = Date.now();
      save();
    } else if (state.hiddenAt) {
      registerReturn();
    }
  });
  window.addEventListener("pagehide", function () {
    if (tracking() && !state.hiddenAt) { state.hiddenAt = Date.now(); }
    save();
  });

  /* ------------------------------------------------------------------ pieces */
  var ICON_GRID =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">' +
    '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/>' +
    '<rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>';

  function topbar(label, sub) {
    var done = answeredCount();
    return (
      '<header class="topbar"><div class="topbar-row">' +
      '<button type="button" class="icon-btn" data-action="review" aria-label="See all questions">' + ICON_GRID + "</button>" +
      '<div class="topbar-title"><span class="pill">' + label + '</span><span class="sub">' + sub + "</span></div>" +
      '<div class="counter" aria-label="' + done + " of " + TOTAL + ' answered">' + done + "/" + TOTAL + "</div>" +
      '</div><div class="progress"><div id="bar" style="width:' + lastPct + '%"></div></div></header>'
    );
  }

  function bottombar(prevLabel, nextLabel, action) {
    return (
      '<nav class="bottombar"><div class="bottombar-inner">' +
      (prevLabel ? '<button type="button" class="btn ghost" data-action="prev">' + prevLabel + "</button>" : "") +
      '<button type="button" class="btn primary" id="main-btn" data-action="' + (action || "next") + '">' + nextLabel + "</button>" +
      "</div></nav>"
    );
  }

  function optionsHTML(n, options, extraClass, extra) {
    return (
      '<div class="options ' + (extraClass || "") + '" role="radiogroup" aria-label="Question ' + n + '">' +
      options
        .map(function (o) {
          var sel = state.answers[n] === o.k;
          return (
            '<button type="button" class="opt' + (sel ? " selected" : "") + (extraClass === "grid2" ? " word" : "") +
            '" role="radio" aria-checked="' + sel + '" data-action="pick" data-n="' + n + '" data-k="' + o.k + '">' +
            '<span class="key">' + o.k + '</span><span class="txt">' + (o.html || o.t) + (extra ? extra(o) : "") + "</span></button>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function qHead(n, text) {
    return '<div class="q-head"><div class="q-num">' + n + '</div><div class="q-instr">' + text + "</div></div>";
  }

  function passageButton(p, label) {
    return (
      '<button type="button" class="passage-link" data-action="sheet" data-part="' + p.id + '">' +
      '<span class="ico">📖</span><span>' + label + "<small>" + p.passage.title + "</small></span></button>"
    );
  }

  /* value shown inside a gap */
  function gapValue(p, n) {
    var v = state.answers[n];
    if (!v || !String(v).trim()) return "";
    var i, list;
    if (p.type === "gapped") {
      for (i = 0; i < p.options.length; i++) if (p.options[i].k === v) return p.options[i].t;
    } else if (p.type === "cloze-mc") {
      for (i = 0; i < p.questions.length; i++) {
        if (p.questions[i].n === n) {
          list = p.questions[i].options;
          for (var j = 0; j < list.length; j++) if (list[j].k === v) return list[j].t;
        }
      }
    }
    return String(v).trim();
  }

  function gapText(par, p, currentN) {
    return par.replace(/\{(\d+)\}/g, function (_, num) {
      var n = Number(num);
      var val = gapValue(p, n);
      if (n === currentN) {
        return '<span class="gap current' + (val ? " filled" : "") + '" id="gap-current">' + (val ? esc(val) : "(" + n + ") ______") + "</span>";
      }
      if (val) return '<span class="gap other"><b>' + n + "</b> " + esc(val) + "</span>";
      return '<span class="gap other">(' + n + ") ______</span>";
    });
  }

  function contextCard(p, n) {
    var par = "";
    for (var i = 0; i < p.passage.paragraphs.length; i++) {
      if (p.passage.paragraphs[i].indexOf("{" + n + "}") !== -1) { par = p.passage.paragraphs[i]; break; }
    }
    return '<div class="card context"><div class="ctx-label">' + p.passage.title + " · gap " + n + "</div><p>" + gapText(par, p, n) + "</p></div>";
  }

  /* ------------------------------------------------------------------ views */
  function viewWelcome() {
    var classes = CFG.CLASSES || [];
    var html =
      '<section class="screen">' +
      '<div class="hero"><div class="logo">🎯</div><h1>' + T.title + "</h1><p>" + T.subtitle + "</p>" +
      '<div class="journey">' +
      T.parts.map(function (p) { return "<span>" + p.emoji + "</span>"; }).join("") +
      "<span>" + W.emoji + "</span></div></div>" +
      '<div class="card mt"><h2>Hi there! 👋</h2>' +
      '<p class="muted" style="font-weight:600;margin-top:4px">Tell us who you are to start the test.</p>' +
      '<label class="field"><span class="label">Full name</span>' +
      '<input class="input" id="f-name" type="text" autocomplete="name" autocapitalize="words" maxlength="80" placeholder="First and last name"></label>' +
      '<label class="field"><span class="label">Class</span><select class="select" id="f-class">' +
      (classes.length !== 1 ? '<option value="">Choose your class</option>' : "") +
      classes.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("") +
      '</select></label><p class="error" id="f-error"></p></div>' +
      (isConfigured() ? "" : '<div class="banner">⚙️ Teacher: the answer sheet is not connected yet (js/config.js).</div>') +
      "</section>" +
      bottombar("", "Let's start →", "start");
    return { html: html, theme: "" };
  }

  function viewRules() {
    var first = state.student ? state.student.name.split(" ")[0] : "";
    var rules = [
      ["📱", "Stay in the test", "If you leave this page (other apps, tabs or the home screen), it is recorded and your teacher can see it."],
      ["🚫", "No help, please", "Don't use dictionaries, translators or AI. Show what YOU know!"],
      ["💾", "Your answers are saved", "Everything is saved on this phone automatically. If the page closes, just open the link again."],
      ["🧭", "Move freely", "You can go back and change your answers until you submit. Tap the grid button at the top to see all the questions."],
      ["✍️", "Writing", "Type your texts in the app, or tell us that you will write them on paper."]
    ];
    var html =
      '<section class="screen">' +
      '<p class="eyebrow">Before you start</p><h1 style="margin:4px 0 6px">Good luck, ' + esc(first) + "! 🍀</h1>" +
      '<p class="muted" style="font-weight:700">Reading: 6 parts · 32 questions<br>Writing: 2 parts · about 100 words each</p>' +
      '<div class="stack mt">' +
      rules.map(function (r) {
        return '<div class="card rule"><div class="ico">' + r[0] + "</div><div><h3>" + r[1] + "</h3><p>" + r[2] + "</p></div></div>";
      }).join("") +
      "</div></section>" +
      bottombar("", "I'm ready! 🚀");
    return { html: html, theme: "" };
  }

  function viewIntro(p) {
    var first = p.questions[0].n, last = p.questions[p.questions.length - 1].n;
    var html =
      topbar(p.label, p.title) +
      '<section class="screen intro">' +
      '<div class="badge">' + p.emoji + "</div>" +
      '<p class="eyebrow">' + p.paper + " · " + p.label + "</p><h1>" + p.title + "</h1>" +
      '<div class="card"><p><b>' + p.instruction + '</b></p><div class="tip"><span>💡</span><span>' + p.tip + "</span></div></div>" +
      '<div class="facts"><span class="chip">' + p.questions.length + ' questions</span><span class="chip">Questions ' + first + "–" + last + "</span></div>" +
      (p.type === "passage-mc" || p.type === "gapped" ? passageButton(p, "Read the text first") : "") +
      "</section>" +
      bottombar("← Back", "Start " + p.label + " →");
    return { html: html, theme: p.theme };
  }

  function rwCard(q) {
    var paras = q.body.map(function (b) { return "<p>" + b + "</p>"; }).join("");
    if (q.kind === "sms") {
      return '<div class="rw rw-sms"><div class="rw-from">💬 Text message from ' + q.heading + '</div><div class="bubble">' + q.body.join("<br>") + "</div></div>";
    }
    if (q.kind === "email") {
      return '<div class="rw rw-email"><div class="mail-head">✉️ <b>From:</b> ' + q.heading + " &nbsp;·&nbsp; <b>To:</b> " + q.to + '</div><div class="mail-body">' + paras + "</div></div>";
    }
    if (q.kind === "ad") {
      return '<div class="rw rw-ad"><div class="rw-heading">' + q.heading + "</div>" + paras + "</div>";
    }
    return '<div class="rw rw-notice"><div class="rw-heading">' + q.heading + "</div>" + paras + "</div>";
  }

  function viewQuestion(s) {
    var p = s.p, q = s.q, body = "";
    var isLast = s.i === p.questions.length - 1;

    if (p.type === "real") {
      body =
        qHead(q.n, "Choose the correct answer.") + rwCard(q) +
        (q.prompt ? '<p class="prompt">' + q.prompt + "</p>" : '<div style="height:16px"></div>') +
        optionsHTML(q.n, q.options);
    } else if (p.type === "match") {
      body =
        '<div class="card person"><div class="avatar">' + q.avatar + "</div><div><h3>" + q.n + ". " + q.who + "</h3><p>" + q.text + "</p></div></div>" +
        '<p class="prompt">Which is the best choice for ' + q.who + "?</p>" +
        optionsHTML(q.n, p.texts.map(function (t) {
          return { k: t.k, html: '<span class="title">' + t.title + '</span><span class="body">' + t.body + "</span>" };
        }), "", function (o) {
          var tags = [];
          p.questions.forEach(function (other) {
            if (other.n !== q.n && state.answers[other.n] === o.k) tags.push(other.n + ". " + other.who);
          });
          return tags.length ? '<span class="used">Chosen for ' + tags.join(", ") + "</span>" : "";
        });
    } else if (p.type === "passage-mc") {
      body =
        qHead(q.n, "Choose the correct answer.") + passageButton(p, "Read the text") +
        '<p class="prompt">' + q.prompt + "</p>" + optionsHTML(q.n, q.options);
    } else if (p.type === "gapped") {
      body =
        qHead(q.n, "Choose the sentence that fits the gap.") + contextCard(p, q.n) +
        '<div class="mt">' + passageButton(p, "Read the whole text") + "</div>" +
        '<p class="prompt">Which sentence fits gap ' + q.n + "?</p>" +
        optionsHTML(q.n, p.options, "", function (o) {
          var tags = [];
          p.questions.forEach(function (other) {
            if (other.n !== q.n && state.answers[other.n] === o.k) tags.push(other.n);
          });
          return tags.length ? '<span class="used">Used in gap ' + tags.join(", ") + "</span>" : "";
        });
    } else if (p.type === "cloze-mc") {
      body =
        qHead(q.n, "Choose the word that fits the gap.") + contextCard(p, q.n) +
        '<p class="prompt">Which word fits gap ' + q.n + "?</p>" + optionsHTML(q.n, q.options, "grid2");
    } else if (p.type === "open-cloze") {
      body =
        qHead(q.n, "Write ONE word for the gap.") + contextCard(p, q.n) +
        '<label class="prompt" for="gap-input" style="display:block">Your word for gap ' + q.n + ":</label>" +
        '<input id="gap-input" class="gap-input" data-n="' + q.n + '" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="24" placeholder="type here" enterkeyhint="next" value="' + esc(state.answers[q.n] || "") + '">' +
        '<p class="hint" id="gap-hint">One word only. Check your spelling!</p>';
    }

    var html =
      topbar(p.label, "Question " + (s.i + 1) + " of " + p.questions.length) +
      '<section class="screen">' + body + "</section>" +
      bottombar("← Back", isLast ? "Finish " + p.label + " ✓" : "Next →");
    return { html: html, theme: p.theme };
  }

  function viewWritingIntro() {
    var html =
      topbar("Writing", "Paper 2") +
      '<section class="screen intro">' +
      '<div class="badge">' + W.emoji + '</div><p class="eyebrow">Paper 2</p><h1>Writing</h1>' +
      '<div class="card"><p><b>There are 2 parts. Write about 100 words for each part.</b></p>' +
      '<div class="tip"><span>💡</span><span>Plan your ideas first. At the end, read your text again and check your grammar and spelling.</span></div>' +
      '<div class="tip"><span>📝</span><span>Do you prefer to write on paper? No problem! You can mark this on each task.</span></div></div>' +
      '<div class="facts"><span class="chip">Part 1 · Email (33)</span><span class="chip">Part 2 · Article or story (34/35)</span></div>' +
      "</section>" +
      bottombar("← Back", "Start Writing →");
    return { html: html, theme: W.theme };
  }

  function wcInfo(n) {
    if (n === 0) return { cls: "", msg: "Aim for about 100 words." };
    if (n < 80) return { cls: "short", msg: "Keep going! Aim for about 100." };
    if (n <= 140) return { cls: "ok", msg: "Great length! 👍" };
    return { cls: "long", msg: "That's long – about 100 words is enough." };
  }

  function writer(key) {
    var w = state[key];
    var n = countWords(w.text);
    var info = wcInfo(n);
    return (
      '<div class="writer">' +
      '<textarea id="ta-' + key + '" data-w="' + key + '"' + (w.paper ? " disabled" : "") +
      ' spellcheck="false" autocorrect="off" autocapitalize="sentences" autocomplete="off" placeholder="Start writing here…" aria-label="Your answer">' +
      esc(w.text) + "</textarea>" +
      '<div class="meter"><div id="meter-' + key + '" style="width:' + Math.min(100, n) + '%"></div></div>' +
      '<div class="wc ' + info.cls + '" id="wc-' + key + '"><span class="count">' + n + " word" + (n === 1 ? "" : "s") + '</span><span class="msg">' + info.msg + "</span></div>" +
      paperToggle(key) +
      "</div>"
    );
  }

  function paperToggle(key) {
    var on = state[key].paper;
    return (
      '<label class="paper-toggle' + (on ? " on" : "") + '"><input type="checkbox" data-paper="' + key + '"' + (on ? " checked" : "") + ">" +
      "<span>📝 I'll write this task on paper and give it to my teacher.</span></label>"
    );
  }

  function viewW1() {
    var t = W.part1;
    var html =
      topbar("Writing", "Part 1 · Question " + t.n) +
      '<section class="screen">' +
      qHead(t.n, t.instruction) +
      '<p style="font-weight:700;margin-bottom:12px">' + t.lead + "</p>" +
      '<div class="mail"><div class="mail-head">✉️ <b>From:</b> ' + t.email.from + " &nbsp;·&nbsp; <b>Subject:</b> " + t.email.subject + "</div>" +
      t.email.lines.map(function (l) {
        return '<div class="mail-line"><p>' + l.t + "</p>" + (l.note ? '<span class="note">' + l.note + "</span>" : "") + "</div>";
      }).join("") +
      "</div>" +
      '<p class="prompt">' + t.task + "</p>" + writer("w1") +
      "</section>" +
      bottombar("← Back", "Next →");
    return { html: html, theme: W.theme };
  }

  function choiceCard(c) {
    var sel = state.w2.choice === c.n;
    var inner = c.notice
      ? '<div class="notice-board"><p class="eyebrow">' + c.notice.eyebrow + "</p><h3>" + c.notice.title + "</h3>" +
        c.notice.lines.map(function (l) { return "<p>" + l + "</p>"; }).join("") +
        '<p class="foot">' + c.notice.footer + "</p></div>"
      : '<div class="first-line">' + c.firstLine + "</div>";
    return (
      '<div class="choice' + (sel ? " selected" : "") + '" role="button" tabindex="0" aria-pressed="' + sel + '" data-action="choose" data-n="' + c.n + '">' +
      '<div class="choice-top"><span class="q-num">' + c.n + "</span><h3>" + c.emoji + " " + c.kind + '</h3><span class="radio"></span></div>' +
      '<p class="lead">' + c.lead + "</p>" + inner +
      '<p style="font-weight:800;margin-top:10px">' + c.task + "</p></div>"
    );
  }

  function viewW2() {
    var t = W.part2;
    var after;
    if (state.w2.choice) {
      after = '<p class="prompt" id="w2-title">Your answer – Question ' + state.w2.choice + "</p>" + writer("w2");
    } else {
      after = '<p class="hint mt">👆 Tap a question to choose it.</p>' + paperToggle("w2");
    }
    var html =
      topbar("Writing", "Part 2 · Question 34 or 35") +
      '<section class="screen">' +
      '<p class="eyebrow">Part 2</p><h2 style="margin:4px 0 14px">' + t.instruction + "</h2>" +
      '<div class="stack">' + t.choices.map(choiceCard).join("") + "</div>" +
      after +
      "</section>" +
      bottombar("← Back", "Review answers →");
    return { html: html, theme: W.theme };
  }

  function viewReview() {
    var done = answeredCount();
    var pct = Math.round((done / TOTAL) * 100);
    var w2Label = (state.w2.choice ? state.w2.choice : "34/35") + " · " +
      (state.w2.choice === 34 ? "Article" : state.w2.choice === 35 ? "Story" : "Choose");
    var html =
      topbar("Review", "Check your answers") +
      '<section class="screen">' +
      '<h1>Almost there! 🏁</h1>' +
      '<div class="card summary mt"><div class="ring" style="--p:' + pct + '"><span>' + done + "/" + TOTAL + "</span></div>" +
      "<div><h3>" + (done === TOTAL ? "Everything is answered! 🎉" : (TOTAL - done) + " still to answer") + "</h3>" +
      '<p class="muted" style="font-weight:600">Tap a number to go to that question.</p></div></div>' +
      T.parts.map(function (p) {
        return (
          '<div class="card review-part theme-' + p.theme + ' mt"><h3>' + p.emoji + " " + p.label +
          '<span class="stars">' + (state.stars[p.id] ? "⭐ " : "") + partAnswered(p) + "/" + p.questions.length + "</span></h3>" +
          '<div class="dots">' +
          p.questions.map(function (q) {
            var ok = answered(q.n);
            return '<button type="button" class="dot' + (ok ? " done" : "") + '" data-action="goto" data-step="' + stepOfQuestion(q.n) +
              '" aria-label="Question ' + q.n + (ok ? ", answered" : ", not answered") + '">' + q.n + "</button>";
          }).join("") +
          "</div></div>"
        );
      }).join("") +
      '<div class="card review-part theme-w mt"><h3>✍️ Writing</h3><div class="dots">' +
      '<button type="button" class="dot wide' + (w1Done() ? " done" : "") + '" data-action="goto" data-step="' + IDX.w1 + '">33 · Email' + (state.w1.paper ? " 📝" : "") + "</button>" +
      '<button type="button" class="dot wide' + (w2Done() ? " done" : "") + '" data-action="goto" data-step="' + IDX.w2 + '">' + w2Label + (state.w2.paper ? " 📝" : "") + "</button>" +
      "</div></div>" +
      "</section>" +
      bottombar("← Back", "Submit test ✓", "submit");
    return { html: html, theme: "" };
  }

  function viewDone() {
    var first = state.student ? state.student.name.split(" ")[0] : "";
    var paper = [];
    if (state.w1.paper) paper.push("Part 1 (Question 33)");
    if (state.w2.paper) paper.push("Part 2 (Question " + (state.w2.choice || "34 or 35") + ")");
    var html =
      '<section class="screen done-screen">' +
      '<div class="trophy">🏆</div><h1>Test submitted!</h1>' +
      '<p class="muted" style="font-weight:700;margin-top:8px">Well done, ' + esc(first) + "! Your answers are with your teacher.</p>" +
      '<div class="card mt center"><p class="muted" style="font-weight:700">Your submission code</p><div class="code">' + shortCode(state.submissionId) + "</div></div>" +
      (paper.length
        ? '<div class="tip theme-w mt"><span>📝</span><span><b>Don\'t forget:</b> give your teacher your writing on paper – ' + paper.join(" and ") + ".</span></div>"
        : "") +
      '<p class="muted mt" style="font-weight:600">You can close this page now.</p>' +
      "</section>";
    return { html: html, theme: "" };
  }

  /* ------------------------------------------------------------------ render */
  function render(dir) {
    var s = steps[state.step];
    var v;
    if (state.submitted) v = viewDone();
    else if (s.type === "welcome") v = viewWelcome();
    else if (s.type === "rules") v = viewRules();
    else if (s.type === "intro") v = viewIntro(s.p);
    else if (s.type === "q") v = viewQuestion(s);
    else if (s.type === "wintro") v = viewWritingIntro();
    else if (s.type === "w1") v = viewW1();
    else if (s.type === "w2") v = viewW2();
    else v = viewReview();

    app.className = "app" + (v.theme ? " theme-" + v.theme : "");
    app.innerHTML = v.html;

    var screen = app.querySelector(".screen");
    if (screen && dir && !reducedMotion()) {
      screen.classList.add(dir === "fade" ? "enter-fade" : dir > 0 ? "enter-next" : "enter-prev");
    }
    if (dir) window.scrollTo(0, 0);

    // animate progress bar from the previous value
    var bar = document.getElementById("bar");
    if (bar) {
      var pct = Math.round((answeredCount() / TOTAL) * 100);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { bar.style.width = pct + "%"; });
      });
      lastPct = pct;
    }
  }
  function refresh() { render(null); }

  /* ------------------------------------------------------------------ navigation */
  function go(i, dir) {
    i = Math.max(0, Math.min(steps.length - 1, i));
    var from = state.step;
    state.step = i;
    save();
    render(dir || (i >= from ? 1 : -1));
  }

  function celebrate(p) {
    var a = partAnswered(p), total = p.questions.length;
    if (a === total) {
      if (!state.stars[p.id]) {
        state.stars[p.id] = true;
        save();
        burst(70);
      }
      toast("⭐ " + p.label + " complete! " + a + "/" + total + " answered", "star", 2600);
    } else {
      toast(p.label + ": " + a + "/" + total + " answered. You can come back later.", "", 3000);
    }
  }

  function next() {
    var s = steps[state.step];
    if (s.type === "q" && s.i === s.p.questions.length - 1) celebrate(s.p);
    state.returnStep = null;
    go(state.step + 1, 1);
  }

  function prev() {
    if (steps[state.step].type === "review" && state.returnStep != null) {
      var r = state.returnStep;
      state.returnStep = null;
      go(r, -1);
      return;
    }
    if (state.step <= IDX.rules) return;
    go(state.step - 1, -1);
  }

  function openReview() {
    if (steps[state.step].type === "review") return;
    state.returnStep = state.step;
    go(IDX.review, 1);
  }

  function start() {
    var nameEl = document.getElementById("f-name");
    var clsEl = document.getElementById("f-class");
    var err = document.getElementById("f-error");
    var name = nameEl.value.trim().replace(/\s+/g, " ");
    var cls = clsEl.value;
    if (name.length < 5 || name.split(" ").length < 2) {
      err.textContent = "Please write your first and last name.";
      nameEl.focus();
      return;
    }
    if (!cls) {
      err.textContent = "Please choose your class.";
      clsEl.focus();
      return;
    }
    state.student = { name: name, cls: cls };
    state.submissionId = uid();
    state.startedAt = new Date().toISOString();
    history.pushState({ b1: 1 }, "");
    go(IDX.rules, 1);
  }

  function pick(n, k) {
    state.answers[n] = k;
    save();
    refresh();
  }

  function choose(n) {
    state.w2.choice = n;
    save();
    refresh();
    var title = document.getElementById("w2-title");
    if (title) title.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
  }

  /* ------------------------------------------------------------------ overlays */
  var overlay = null;

  function closeOverlay() {
    if (!overlay) return false;
    var el = overlay;
    overlay = null;
    if (el._resolve) el._resolve(false);
    el.remove();
    document.body.style.overflow = "";
    return true;
  }

  function openOverlay(html, theme, extraClass) {
    closeOverlay();
    var ov = document.createElement("div");
    ov.className = "overlay" + (extraClass ? " " + extraClass : "") + (theme ? " theme-" + theme : "");
    ov.innerHTML = html;
    document.body.appendChild(ov);
    document.body.style.overflow = "hidden";
    overlay = ov;
    return ov;
  }

  function openPassage(p) {
    var ps = p.passage;
    var ov = openOverlay(
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(ps.title) + '">' +
      '<div class="sheet-head"><h3>📖 ' + p.label + '</h3><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<div class="sheet-body passage"><h2 style="margin-top:12px">' + ps.title + "</h2>" +
      (ps.byline ? '<p class="byline">' + ps.byline + "</p>" : "") +
      ps.paragraphs.map(function (par) { return "<p>" + gapText(par, p, null) + "</p>"; }).join("") +
      '<button type="button" class="btn primary big mt" data-close>Back to the question</button>' +
      "</div></div>",
      p.theme
    );
    ov.addEventListener("click", function (e) {
      if (e.target === ov || e.target.closest("[data-close]")) closeOverlay();
    });
  }

  function modal(opts) {
    return new Promise(function (resolve) {
      var ov = openOverlay(
        '<div class="modal" role="alertdialog" aria-modal="true">' +
        '<div class="big-emoji">' + opts.emoji + "</div><h2>" + opts.title + "</h2><p>" + opts.text + "</p>" +
        '<div class="actions">' +
        '<button type="button" class="btn primary" data-yes>' + opts.yes + "</button>" +
        (opts.no ? '<button type="button" class="btn ghost" data-no>' + opts.no + "</button>" : "") +
        "</div></div>",
        "",
        "modal-wrap"
      );
      ov._resolve = resolve;
      ov.addEventListener("click", function (e) {
        if (e.target.closest("[data-yes]")) { ov._resolve = null; closeOverlay(); resolve(true); }
        else if (e.target.closest("[data-no]") || e.target === ov) { closeOverlay(); }
      });
    });
  }

  /* ------------------------------------------------------------------ submit */
  function buildPayload() {
    var answers = {};
    for (var n = 1; n <= READING_TOTAL; n++) answers[n] = String(state.answers[n] || "").trim();
    return {
      testId: T.id,
      submissionId: state.submissionId,
      name: state.student.name,
      className: state.student.cls,
      startedAt: state.startedAt,
      submittedAt: state.submittedAt,
      answers: answers,
      w1: { text: state.w1.text, words: countWords(state.w1.text), paper: !!state.w1.paper },
      w2: { choice: state.w2.choice, text: state.w2.text, words: countWords(state.w2.text), paper: !!state.w2.paper },
      leaves: state.leaves,
      client: String(navigator.userAgent || "").slice(0, 180)
    };
  }

  function postSubmission(payload) {
    if (!isConfigured()) return Promise.reject(new Error("not-configured"));
    var url = String(CFG.ENDPOINT).trim();
    var body = JSON.stringify(payload);
    // text/plain body = "simple" request, so the browser sends no CORS preflight.
    return fetch(url, { method: "POST", body: body, redirect: "follow" })
      .then(function (res) { return res.json(); })
      .then(
        function (data) {
          if (!data || !data.ok) throw new Error("server:" + ((data && data.error) || "unknown"));
          return true;
        },
        function () {
          // Network/CORS problem while reading the reply.
          if (navigator.onLine === false) throw new Error("offline");
          // Send again without reading the reply. The sheet ignores repeated submission IDs.
          return fetch(url, { method: "POST", body: body, mode: "no-cors" }).then(function () { return true; });
        }
      );
  }

  function setSending(on) {
    var btn = document.getElementById("main-btn");
    if (!btn) return;
    btn.disabled = on;
    btn.innerHTML = on ? '<span class="spinner"></span>Sending…' : "Submit test ✓";
  }

  function submit(skipConfirm) {
    if (sending) return;
    var missing = TOTAL - answeredCount();
    var ask = skipConfirm
      ? Promise.resolve(true)
      : modal({
          emoji: missing ? "🤔" : "🚀",
          title: missing ? missing + (missing === 1 ? " question is" : " questions are") + " not answered" : "Ready to submit?",
          text: missing
            ? "You can go back and answer them, or submit now. After you submit, you can't change your answers."
            : "After you submit, you can't change your answers.",
          yes: "Submit now",
          no: missing ? "Go back" : "Not yet"
        });

    ask.then(function (ok) {
      if (!ok) return;
      sending = true;
      setSending(true);
      state.submittedAt = new Date().toISOString();
      save();
      postSubmission(buildPayload()).then(
        function () {
          sending = false;
          state.submitted = true;
          save();
          render("fade");
          burst(180);
        },
        function (err) {
          sending = false;
          setSending(false);
          var msg = String(err && err.message);
          var text =
            msg === "not-configured"
              ? "The test is not connected to the answer sheet yet. Please tell your teacher."
              : msg === "offline"
              ? "There is no internet connection. Your answers are safe on this phone. Connect and try again."
              : "Something went wrong. Your answers are safe on this phone. Please try again.";
          modal({ emoji: "📡", title: "Not sent yet", text: text, yes: "Try again", no: "Close" }).then(function (again) {
            if (again) submit(true);
          });
        }
      );
    });
  }

  /* ------------------------------------------------------------------ toast & confetti */
  var toastTimer = null;
  function toast(msg, kind, ms) {
    var el = document.getElementById("toast");
    el.textContent = msg;
    el.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = "toast" + (kind ? " " + kind : ""); }, ms || 2500);
  }

  function burst(count) {
    if (reducedMotion()) return;
    var cv = document.getElementById("confetti");
    var ctx = cv.getContext("2d");
    var dpr = window.devicePixelRatio || 1;
    var Wd = (cv.width = window.innerWidth * dpr);
    var Hd = (cv.height = window.innerHeight * dpr);
    var colors = ["#ff6b5b", "#8b5cf6", "#14b8a6", "#f59e0b", "#3b82f6", "#ec4899", "#22c55e"];
    var parts = [];
    for (var i = 0; i < count; i++) {
      parts.push({
        x: Wd / 2 + (Math.random() - 0.5) * Wd * 0.3,
        y: Hd * 0.35,
        vx: (Math.random() - 0.5) * 16 * dpr,
        vy: (-Math.random() * 15 - 5) * dpr,
        g: 0.38 * dpr,
        s: (6 + Math.random() * 7) * dpr,
        r: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.35,
        c: colors[i % colors.length]
      });
    }
    var t0 = performance.now();
    function frame(t) {
      ctx.clearRect(0, 0, Wd, Hd);
      parts.forEach(function (p) {
        p.vy += p.g;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      });
      if (t - t0 < 3200) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, Wd, Hd);
    }
    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ events */
  app.addEventListener("click", function (e) {
    var el = e.target.closest("[data-action]");
    if (!el || !app.contains(el)) return;
    var a = el.dataset.action;
    if (a === "next") next();
    else if (a === "prev") prev();
    else if (a === "start") start();
    else if (a === "pick") pick(Number(el.dataset.n), el.dataset.k);
    else if (a === "sheet") openPassage(partById(el.dataset.part));
    else if (a === "review") openReview();
    else if (a === "goto") { state.returnStep = null; go(Number(el.dataset.step), 1); }
    else if (a === "choose") choose(Number(el.dataset.n));
    else if (a === "submit") submit(false);
  });

  app.addEventListener("keydown", function (e) {
    var t = e.target;
    if ((e.key === "Enter" || e.key === " ") && t.matches('[role="button"][data-action]')) {
      e.preventDefault();
      t.click();
    } else if (e.key === "Enter" && t.matches(".gap-input")) {
      e.preventDefault();
      t.blur();
      next();
    } else if (e.key === "Enter" && t.id === "f-name") {
      e.preventDefault();
      start();
    }
  });

  app.addEventListener("input", function (e) {
    var t = e.target;
    if (t.matches(".gap-input")) {
      var n = Number(t.dataset.n);
      state.answers[n] = t.value;
      save();
      var v = t.value.trim();
      var gap = document.getElementById("gap-current");
      if (gap) {
        gap.textContent = v ? v : "(" + n + ") ______";
        gap.classList.toggle("filled", !!v);
      }
      var hint = document.getElementById("gap-hint");
      if (hint) {
        var multi = /\s/.test(v);
        hint.textContent = multi ? "Only ONE word, please!" : "One word only. Check your spelling!";
        hint.classList.toggle("warn", multi);
      }
      updateCounter();
    } else if (t.matches("textarea[data-w]")) {
      var key = t.dataset.w;
      state[key].text = t.value;
      save();
      var c = countWords(t.value);
      var info = wcInfo(c);
      var wc = document.getElementById("wc-" + key);
      if (wc) {
        wc.className = "wc " + info.cls;
        wc.innerHTML = '<span class="count">' + c + " word" + (c === 1 ? "" : "s") + '</span><span class="msg">' + info.msg + "</span>";
      }
      var meter = document.getElementById("meter-" + key);
      if (meter) meter.style.width = Math.min(100, c) + "%";
      updateCounter();
    } else if (t.id === "f-name" || t.id === "f-class") {
      var err = document.getElementById("f-error");
      if (err) err.textContent = "";
    }
  });

  app.addEventListener("change", function (e) {
    var t = e.target;
    if (t.matches("input[data-paper]")) {
      state[t.dataset.paper].paper = t.checked;
      save();
      refresh();
    } else if (t.id === "f-class") {
      var err = document.getElementById("f-error");
      if (err) err.textContent = "";
    }
  });

  function updateCounter() {
    var done = answeredCount();
    var counter = app.querySelector(".counter");
    if (counter) counter.textContent = done + "/" + TOTAL;
    var bar = document.getElementById("bar");
    lastPct = Math.round((done / TOTAL) * 100);
    if (bar) bar.style.width = lastPct + "%";
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeOverlay();
  });

  // The phone's back button goes to the previous screen instead of leaving the test.
  window.addEventListener("popstate", function () {
    if (!state.student || state.submitted) return;
    history.pushState({ b1: 1 }, "");
    if (!closeOverlay()) prev();
  });

  /* ------------------------------------------------------------------ start */
  if (/[?&]reset\b/.test(location.search)) {
    if (window.confirm("Erase the test saved on this phone? All answers on this phone will be deleted.")) {
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    }
    history.replaceState(null, "", location.pathname);
    state = load();
  }

  lastPct = Math.round((answeredCount() / TOTAL) * 100);
  if (state.hiddenAt && tracking()) registerReturn();
  if (state.student && !state.submitted) history.pushState({ b1: 1 }, "");
  render("fade");
})();
