// ===== 雷赛 PLC 初级备考模块 =====
// 数据文件：data/plc-quiz.json（130 题）、data/plc-notes.json（考点清单）、data/plc-plan.json（21 天计划）
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get(key, fallback) {
      try { const v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
      catch { return fallback; }
    },
    set(key, val) { localStorage.setItem(key, JSON.stringify(val)); },
  };

  let DATA = null, NOTES = null, PLAN = null, loading = null;
  const byId = {};

  // 本地持久化状态
  let stats = store.get('plc-stats', {});          // { qid: { n, right } }
  let wrong = store.get('plc-wrong', []);           // [qid]
  let planDone = store.get('plc-plan-done', {});    // { 'D1': true }
  let lastQ = store.get('plc-last-q', '');
  const saveStats = () => store.set('plc-stats', stats);
  const saveWrong = () => store.set('plc-wrong', wrong);
  const savePlan = () => store.set('plc-plan-done', planDone);

  // 本次练习会话
  let S = null;
  let currentTab = 'quiz';

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const shortTitle = (t) => (t.includes('-') ? t.split('-').pop() : t);

  function load() {
    if (loading) return loading;
    loading = Promise.all([
      fetch('data/plc-quiz.json').then((r) => r.json()),
      fetch('data/plc-notes.json').then((r) => r.json()),
      fetch('data/plc-plan.json').then((r) => r.json()),
    ]).then(([quiz, notes, plan]) => {
      DATA = quiz; NOTES = notes; PLAN = plan;
      DATA.questions.forEach((q) => { byId[q.id] = q; });
      updateCard();
      renderAll();
    }).catch(() => {
      if ($('plc-view-quiz')) $('plc-view-quiz').innerHTML = '<div class="plc-empty">加载失败，请联网后重试</div>';
    });
    return loading;
  }

  function overall() {
    let n = 0, right = 0, covered = 0;
    Object.keys(stats).forEach((id) => {
      const s = stats[id];
      if (!s) return;
      n += s.n; right += s.right;
      if (s.n > 0) covered++;
    });
    return { n, right, covered, acc: n ? Math.round((right / n) * 100) : 0 };
  }

  function updateCard() {
    const sub = $('plc-card-sub');
    if (!sub || !DATA) return;
    const o = overall();
    sub.textContent = `130 题 · 已练 ${o.covered}/130 · 正确率 ${o.n ? o.acc + '%' : '—'}`;
    const hs = $('plc-sub');
    if (hs) hs.textContent = `已练 ${o.covered}/130 · 正确率 ${o.n ? o.acc + '%' : '—'} · 错题 ${wrong.length}`;
  }

  // ===== 刷题 =====
  function startSession(paper, random, ids) {
    const list = ids || (paper === 'all'
      ? DATA.questions.map((q) => q.id)
      : DATA.questions.filter((q) => q.paper === paper).map((q) => q.id));
    let ordered = random ? shuffle(list.slice()) : list.slice();
    let idx = 0;
    if (!ids && !random && lastQ) {
      const pos = ordered.indexOf(lastQ);
      if (pos >= 0 && pos + 1 < ordered.length) idx = pos + 1;
    }
    S = { paper: paper || 'all', random: !!random, ids: ordered, idx, answered: false, picked: [], inputs: [], results: [], correct: false, finished: false, total: 0, right: 0 };
  }

  function normalizeFill(s) {
    return String(s || '').trim().replace(/\s+/g, '')
      .replace(/（/g, '(').replace(/）/g, ')').replace(/，/g, ',').replace(/／/g, '/')
      .toUpperCase();
  }

  function judge() {
    const q = byId[S.ids[S.idx]];
    let ok = false;
    if (q.type === 'single') ok = S.picked.length === 1 && S.picked[0] === q.answer[0];
    else if (q.type === 'multi') ok = S.picked.length === q.answer.length && q.answer.every((k) => S.picked.includes(k));
    else {
      S.results = q.answer.map((a, i) => normalizeFill(S.inputs[i]) === normalizeFill(a));
      ok = S.results.every(Boolean);
    }
    if (S.answered) return;
    S.answered = true;
    S.correct = ok;
    S.total++; if (ok) S.right++;
    const st = stats[q.id] || { n: 0, right: 0 };
    st.n++; if (ok) st.right++;
    stats[q.id] = st;
    if (ok) wrong = wrong.filter((x) => x !== q.id);
    else if (!wrong.includes(q.id)) wrong.push(q.id);
    lastQ = q.id;
    saveStats(); saveWrong(); store.set('plc-last-q', lastQ);
    updateCard();
    renderQuiz();
  }

  function questionHtml(q) {
    let body = '';
    if (q.type === 'textFill') {
      const parts = q.q.split(/[（(]\s*[)）]/);
      parts.forEach((p, i) => {
        body += esc(p);
        if (i < parts.length - 1) {
          const v = S.inputs[i] || '';
          let cls = '';
          if (S.answered) cls = S.results[i] ? ' ok' : ' bad';
          const dis = S.answered ? ' disabled' : '';
          body += `<input class="plc-fill${cls}" data-i="${i}" value="${esc(v)}" autocomplete="off" autocapitalize="off" spellcheck="false"${dis}>`;
        }
      });
    } else {
      body = esc(q.q);
    }
    let h = `<div class="plc-qtype">${esc(q.typeText)}</div><div class="plc-qtext">${body}</div>`;
    if (q.type === 'single' || q.type === 'multi') {
      h += (q.options || []).map((o) => {
        const sel = S.picked.includes(o.k);
        let cls = 'plc-opt' + (sel ? ' sel' : '');
        if (S.answered) {
          const right = q.answer.includes(o.k);
          if (right) cls = 'plc-opt right';
          else if (sel) cls = 'plc-opt wrong';
          else cls = 'plc-opt';
        }
        return `<button class="${cls}" data-k="${o.k}"><span class="k">${o.k}</span><span>${esc(o.t)}</span></button>`;
      }).join('');
      if (q.type === 'multi' && !S.answered) {
        h += '<div class="plc-actions"><button class="btn primary" id="plc-submit">提交</button></div>';
      }
    } else if (!S.answered) {
      h += '<div class="plc-actions"><button class="btn primary" id="plc-submit">提交</button></div>';
    }
    if (S.answered) {
      h += `<div class="plc-feedback ${S.correct ? 'ok' : 'bad'}">
        <div>${S.correct ? '✅ 回答正确' : '❌ 回答错误'}</div>
        <div class="ans">正确答案：${esc(q.answerText)}</div>
        ${q.explain ? `<div class="exp">解析：${esc(q.explain)}</div>` : ''}
      </div>`;
      h += '<div class="plc-actions"><button class="btn primary" id="plc-next">下一题</button></div>';
    }
    return h;
  }

  function renderQuiz() {
    const el = $('plc-view-quiz');
    if (!DATA) { el.innerHTML = '<div class="plc-empty">加载中…</div>'; return; }
    if (!S) startSession('all', false);
    if (S.finished) {
      const acc = S.total ? Math.round((S.right / S.total) * 100) : 0;
      el.innerHTML = `<div class="plc-qcard" style="text-align:center;padding:28px 16px">
        <div style="font-size:20px;font-weight:700;margin-bottom:8px">本轮完成 🎉</div>
        <div style="font-size:14px;color:var(--muted);margin-bottom:16px">做 ${S.total} 题 · 对 ${S.right} 题 · 正确率 ${acc}%</div>
        <div class="plc-actions"><button class="btn primary" id="plc-again">再来一轮</button><button class="btn" id="plc-to-notes">看考点</button></div>
      </div>`;
      return;
    }
    const q = byId[S.ids[S.idx]];
    const paper = DATA.papers.find((p) => p.id === q.paper);
    const chips = ['<button class="plc-chip' + (S.paper === 'all' ? ' active' : '') + '" data-paper="all">全部</button>']
      .concat(DATA.papers.map((p) => `<button class="plc-chip${S.paper === p.id ? ' active' : ''}" data-paper="${p.id}">${p.id} ${esc(shortTitle(p.title))}</button>`)).join('');
    const pct = Math.round(((S.idx + 1) / S.ids.length) * 100);
    el.innerHTML = `<div class="plc-chips">${chips}</div>
      <div class="plc-qrow">
        <span class="plc-qmeta">${q.paper} 卷 · 第 ${q.idx}/${paper ? paper.count : '?'} 题 · 本次 ${S.idx + 1}/${S.ids.length}</span>
        <button class="plc-mini${S.random ? ' active' : ''}" id="plc-random">随机</button>
      </div>
      <div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div>
      <div class="plc-qcard">${questionHtml(q)}</div>`;
  }

  // ===== 错题本 =====
  function renderWrong() {
    const el = $('plc-view-wrong');
    if (!DATA) { el.innerHTML = '<div class="plc-empty">加载中…</div>'; return; }
    const ids = wrong.filter((id) => byId[id]);
    if (!ids.length) {
      el.innerHTML = '<div class="plc-empty">错题本是空的 —— 做错的题会自动收进来，答对后自动移出。</div>';
      return;
    }
    el.innerHTML = `<div class="plc-actions" style="margin:0 0 12px"><button class="btn primary" id="plc-redo-wrong">重做错题（${ids.length}）</button></div>`
      + ids.map((id) => {
        const q = byId[id];
        return `<button class="plc-row" data-qid="${id}"><span class="tag">${q.paper}-${q.idx}</span><span class="txt">${esc(q.q)}</span></button>`;
      }).join('');
  }

  // ===== 考点 =====
  function renderNotes() {
    const el = $('plc-view-notes');
    if (!NOTES) { el.innerHTML = '<div class="plc-empty">加载中…</div>'; return; }
    el.innerHTML = NOTES.map((n, i) => `<button class="plc-note-card" data-note="${i}">${esc(n.title)}<span class="chev">›</span></button>`).join('');
  }

  function openNote(i) {
    const n = NOTES[i];
    if (!n) return;
    $('plc-note-title').textContent = n.title;
    $('plc-note-body').innerHTML = mdToHtml(n.md);
    $('plc-note-overlay').classList.remove('hidden');
    const b = $('plc-note-overlay').querySelector('.plc-body');
    if (b) b.scrollTop = 0;
  }

  // 轻量 Markdown 渲染（标题/表格/列表/引用/代码块/粗体/行内代码）
  function mdToHtml(md) {
    const lines = String(md || '').replace(/\r/g, '').split('\n');
    let html = '', i = 0;
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) {
        const buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        html += '<pre class="plc-code"><code>' + esc(buf.join('\n')) + '</code></pre>';
        continue;
      }
      if (/^\s*$/.test(line)) { i++; continue; }
      let m = /^(#{1,6})\s+(.*)$/.exec(line);
      if (m) {
        const lv = Math.min(m[1].length + 2, 6);
        html += `<h${lv}>${inline(m[2])}</h${lv}>`; i++; continue;
      }
      if (/^---+\s*$/.test(line)) { html += '<hr>'; i++; continue; }
      if (/^>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
        html += '<blockquote>' + inline(buf.join(' ')) + '</blockquote>'; continue;
      }
      if (/^\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = cells(line); i += 2;
        html += '<div class="plc-tablewrap"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>';
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) {
          html += '<tr>' + cells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>'; i++;
        }
        html += '</tbody></table></div>'; continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')); i++;
        }
        html += '<ul>' + buf.map((t) => `<li>${inline(t)}</li>`).join('') + '</ul>'; continue;
      }
      const buf = [line]; i++;
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6}\s|>\s?|\||```|---+\s*$)/.test(lines[i])) {
        buf.push(lines[i]); i++;
      }
      html += '<p>' + inline(buf.join(' ')) + '</p>';
    }
    return html;
  }

  // ===== 21 天计划 =====
  function renderPlan() {
    const el = $('plc-view-plan');
    if (!PLAN) { el.innerHTML = '<div class="plc-empty">加载中…</div>'; return; }
    const total = PLAN.stages.reduce((a, s) => a + s.days.length, 0);
    const done = Object.keys(planDone).filter((k) => planDone[k]).length;
    el.innerHTML = `<div class="progress"><div class="progress-bar" style="width:${total ? (done / total) * 100 : 0}%"></div></div>
      <p class="hint" style="margin:0 0 14px">已完成 ${done} / ${total} 项 · 每天 45~60 分钟</p>`
      + PLAN.stages.map((s) => `<div class="plc-stage"><h4>${esc(s.title)}</h4>${s.days.map((d) => `<label class="plc-day${planDone[d.day] ? ' done' : ''}">
          <input type="checkbox" data-day="${esc(d.day)}" ${planDone[d.day] ? 'checked' : ''}>
          <span class="d"><b>${esc(d.day)} · ${esc(d.task)}</b><span>检验：${esc(d.check)}</span></span></label>`).join('')}</div>`).join('');
  }

  function renderAll() {
    updateCard();
    renderQuiz();
    renderWrong();
    renderNotes();
    renderPlan();
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.plc-subtab').forEach((b) => b.classList.toggle('active', b.dataset.plcTab === tab));
    document.querySelectorAll('.plc-view').forEach((v) => v.classList.toggle('active', v.id === 'plc-view-' + tab));
    const body = $('plc-overlay') ? $('plc-overlay').querySelector('.plc-body') : null;
    if (body) body.scrollTop = 0;
    renderTab(tab);
  }

  function renderTab(tab) {
    if (!DATA) return;
    if (tab === 'quiz') renderQuiz();
    else if (tab === 'wrong') renderWrong();
    else if (tab === 'notes') renderNotes();
    else if (tab === 'plan') renderPlan();
    updateCard();
  }

  function openPlc() {
    $('plc-overlay').classList.remove('hidden');
    load().then(() => { renderAll(); switchTab(currentTab); });
  }

  // ===== 事件（统一委托）=====
  const root = () => $('plc-overlay');

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;

    if (t.closest('#plc-card')) { openPlc(); return; }

    if (t.closest('#plc-back')) { $('plc-overlay').classList.add('hidden'); return; }
    if (t.closest('#plc-note-back')) { $('plc-note-overlay').classList.add('hidden'); return; }

    const sub = t.closest('.plc-subtab');
    if (sub) { switchTab(sub.dataset.plcTab); return; }

    if (!t.closest('#plc-overlay')) return;

    if (t.closest('[data-paper]')) {
      const paper = t.closest('[data-paper]').dataset.paper;
      startSession(paper, S ? S.random : false);
      renderQuiz(); return;
    }
    if (t.closest('#plc-random')) {
      startSession(S.paper, !S.random);
      renderQuiz(); return;
    }
    if (t.closest('#plc-submit')) { judge(); return; }
    if (t.closest('#plc-next')) {
      if (S.idx + 1 >= S.ids.length) { S.finished = true; renderQuiz(); }
      else { S.idx++; S.answered = false; S.picked = []; S.inputs = []; S.results = []; renderQuiz(); }
      return;
    }
    if (t.closest('#plc-again')) { startSession(S.paper, S.random); renderQuiz(); return; }
    if (t.closest('#plc-to-notes')) { switchTab('notes'); return; }

    const opt = t.closest('.plc-opt');
    if (opt && !S.answered) {
      const q = byId[S.ids[S.idx]];
      const k = opt.dataset.k;
      if (q.type === 'single') { S.picked = [k]; judge(); }
      else {
        if (S.picked.includes(k)) S.picked = S.picked.filter((x) => x !== k);
        else S.picked.push(k);
        renderQuiz();
      }
      return;
    }

    if (t.closest('#plc-redo-wrong')) {
      const ids = wrong.filter((id) => byId[id]);
      if (!ids.length) return;
      startSession('all', false, ids);
      switchTab('quiz'); renderQuiz(); return;
    }
    const row = t.closest('[data-qid]');
    if (row) {
      startSession('all', false, [row.dataset.qid]);
      switchTab('quiz'); renderQuiz(); return;
    }
    const note = t.closest('[data-note]');
    if (note) { openNote(Number(note.dataset.note)); return; }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.type === 'checkbox' && t.dataset.day) {
      planDone[t.dataset.day] = t.checked;
      savePlan(); renderPlan(); return;
    }
    if (t.classList && t.classList.contains('plc-fill')) {
      if (S) S.inputs[Number(t.dataset.i)] = t.value;
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('plc-fill') && S) {
      S.inputs[Number(t.dataset.i)] = t.value;
    }
  });

  // 暴露给"检查更新"等场景时可选调用
  window.PlcModule = { open: openPlc };
})();
