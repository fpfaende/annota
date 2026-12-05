/* Exam practice (guided + timed with margin annotations), explore (sourced research), context pages.
   Uses the shared API exposed by app.js as window.LD. */
(function () {
	'use strict';
	var LD = window.LD, S = LD.S, esc = LD.esc, store = LD.store, view = LD.view;

	// ---------- annotator: select text → card in the margin ----------
	// opts: { mount, text, key, fields: ['device','note','link'], labels: {...}, readOnly, extraMarks: [{start,end,cls}] }
	function Annotator(opts) {
		var self = this, anns = store.get(opts.key, []), pending = null, editing = null;
		var COLORS = 5;
		opts.mount.innerHTML = '<div class="ann-layout"><div class="ann-text passage" tabindex="0"></div><div class="ann-margin" aria-label="Your annotations"></div></div>';
		var textEl = opts.mount.querySelector('.ann-text'), margin = opts.mount.querySelector('.ann-margin'), layout = opts.mount.querySelector('.ann-layout');
		var text = opts.text;

		function save() { store.set(opts.key, anns); if (opts.onChange) opts.onChange(anns); }
		self.list = function () { return anns.slice().sort(function (a, b) { return a.start - b.start; }); };
		self.clear = function () { anns = []; save(); render(); };
		self.setExtra = function (marks) { opts.extraMarks = marks; render(); };

		function render() {
			var marks = anns.map(function (a, i) { return { start: a.start, end: a.end, id: a.id, cls: 'ann c' + (a.color % COLORS) }; });
			if (pending) marks.push({ start: pending.start, end: pending.end, id: 'pending', cls: 'ann pending' });
			(opts.extraMarks || []).forEach(function (m) { marks.push(m); });
			var cuts = [0, text.length];
			marks.forEach(function (m) { cuts.push(m.start, m.end); });
			cuts = LD.uniq(cuts).sort(function (a, b) { return a - b; });
			var html = '';
			for (var i = 0; i < cuts.length - 1; i++) {
				var a = cuts[i], b = cuts[i + 1], seg = text.slice(a, b);
				var on = marks.filter(function (m) { return m.start <= a && m.end >= b; });
				if (!on.length) { html += esc(seg); continue; }
				html += '<span class="' + on.map(function (m) { return m.cls; }).join(' ') + '" data-ids="' + esc(on.map(function (m) { return m.id || ''; }).join(' ')) + '">' + esc(seg) + '</span>';
			}
			textEl.innerHTML = html;
			drawMargin();
		}

		function card(a) {
			var dev = a.deviceId && S.byId[a.deviceId];
			var h = '<div class="ann-card c' + (a.color % COLORS) + '" data-id="' + esc(a.id) + '">' +
				'<div class="ann-q">“' + esc(text.slice(a.start, a.end).slice(0, 70)) + (a.end - a.start > 70 ? '…' : '') + '”</div>' +
				(a.device ? '<div class="ann-dev">' + (dev ? '<a href="#device-' + esc(dev.id) + '">' + esc(dev.term) + '</a>' : esc(a.device) + ' <span class="muted small">(not in the dictionary)</span>') + '</div>' : '') +
				(a.note ? '<div class="ann-note">' + esc(a.note) + '</div>' : '') +
				(a.link ? '<div class="ann-link"><b>Link to the question:</b> ' + esc(a.link) + '</div>' : '');
			if (!opts.readOnly) h += '<div class="ann-tools"><a href="#" data-act="edit">Edit</a> · <a href="#" data-act="del">Delete</a></div>';
			return h + '</div>';
		}
		function form(a) {
			var f = opts.fields;
			return '<div class="ann-card ann-form" data-id="' + esc(a.id || 'pending') + '"><div class="ann-q">“' + esc(text.slice(a.start, a.end).slice(0, 70)) + '”</div>' +
				(f.indexOf('device') >= 0 ? '<label>Device</label><input type="text" class="f-dev" list="dev-list" autocomplete="off" placeholder="metaphor, caesura…" value="' + esc(a.device || '') + '">' : '') +
				(f.indexOf('note') >= 0 ? '<label>' + esc(opts.labels && opts.labels.note || 'Notes') + '</label><textarea class="f-note" rows="3" placeholder="' + esc(opts.labels && opts.labels.notePh || 'Why this device, what effect?') + '">' + esc(a.note || '') + '</textarea>' : '') +
				(f.indexOf('link') >= 0 ? '<label>Link to the question</label><textarea class="f-link" rows="2" placeholder="How does this help answer the guiding question?">' + esc(a.link || '') + '</textarea>' : '') +
				'<div class="ann-tools"><button class="button small primary" data-act="ok">Save</button> <button class="button small" data-act="cancel">Cancel</button></div></div>';
		}

		function drawMargin() {
			var items = self.list().map(function (a) { return editing === a.id ? form(a) : card(a); });
			if (pending) items.unshift(form(pending));
			margin.innerHTML = items.join('') || '<p class="muted small ann-empty">' + (opts.readOnly ? '' : 'Select words in the passage to annotate them. Your notes appear here, beside the text.') + '</p>';
			position();
			var f = margin.querySelector('.ann-form .f-dev') || margin.querySelector('.ann-form textarea');
			if (f) f.focus();
		}
		function position() {
			var wide = window.matchMedia('(min-width: 981px)').matches;
			var cards = [].slice.call(margin.querySelectorAll('.ann-card'));
			if (!wide) { cards.forEach(function (c) { c.style.top = ''; }); margin.style.minHeight = ''; return; }
			var base = layout.getBoundingClientRect().top, y = 0;
			cards.sort(function (a, b) { return anchorTop(a) - anchorTop(b); });
			cards.forEach(function (c) {
				var want = anchorTop(c);
				var top = Math.max(want, y);
				c.style.top = top + 'px';
				y = top + c.offsetHeight + 8;
			});
			margin.style.minHeight = y + 'px';
			function anchorTop(c) {
				var id = c.getAttribute('data-id'), sp = textEl.querySelector('span[data-ids~="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
				return sp ? sp.getBoundingClientRect().top - base : 0;
			}
		}
		window.addEventListener('resize', function () { if (document.body.contains(layout)) position(); });

		function offsetIn(node, off) {
			var r = document.createRange(); r.setStart(textEl, 0); r.setEnd(node, off);
			return r.toString().length;
		}
		function onSelect() {
			if (opts.readOnly) return;
			var sel = window.getSelection();
			if (!sel || sel.isCollapsed || !sel.rangeCount) return;
			var r = sel.getRangeAt(0);
			if (!textEl.contains(r.startContainer) || !textEl.contains(r.endContainer)) return;
			var a = offsetIn(r.startContainer, r.startOffset), b = offsetIn(r.endContainer, r.endOffset);
			while (a < b && /\s/.test(text[a])) a++;
			while (b > a && /\s/.test(text[b - 1])) b--;
			if (b - a < 1) return;
			pending = { start: a, end: b };
			editing = null;
			sel.removeAllRanges();
			render();
		}
		textEl.addEventListener('mouseup', function () { setTimeout(onSelect, 0); });
		textEl.addEventListener('touchend', function () { setTimeout(onSelect, 350); });
		textEl.addEventListener('keyup', function (ev) { if (ev.shiftKey) onSelect(); });
		textEl.addEventListener('click', function (ev) {
			var sp = ev.target.closest && ev.target.closest('span[data-ids]');
			if (!sp) return;
			var ids = sp.getAttribute('data-ids').split(' ');
			var c = margin.querySelector('.ann-card[data-id="' + ids[0] + '"]');
			if (c) { c.classList.add('flash'); setTimeout(function () { c.classList.remove('flash'); }, 900); if (!window.matchMedia('(min-width: 981px)').matches) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
		});
		margin.addEventListener('click', function (ev) {
			var t = ev.target.closest && ev.target.closest('[data-act]'); if (!t) return;
			ev.preventDefault();
			var c = t.closest('.ann-card'), id = c.getAttribute('data-id'), act = t.getAttribute('data-act');
			if (act === 'cancel') { pending = null; editing = null; render(); return; }
			if (act === 'del') { anns = anns.filter(function (a) { return a.id !== id; }); save(); render(); return; }
			if (act === 'edit') { editing = id; pending = null; drawMargin(); return; }
			if (act === 'ok') {
				var dv = c.querySelector('.f-dev'), nt = c.querySelector('.f-note'), lk = c.querySelector('.f-link');
				var rec = id === 'pending' ? { id: 'a' + Date.now().toString(36), start: pending.start, end: pending.end, color: anns.length } : anns.filter(function (a) { return a.id === id; })[0];
				if (dv) { rec.device = dv.value.trim(); rec.deviceId = LD.matchDevice(rec.device); }
				if (nt) rec.note = nt.value.trim();
				if (lk) rec.link = lk.value.trim();
				if (id === 'pending') anns.push(rec);
				pending = null; editing = null; save(); render();
			}
		});
		margin.addEventListener('keydown', function (ev) {
			if (ev.key === 'Escape') { pending = null; editing = null; render(); }
			if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { var ok = margin.querySelector('[data-act="ok"]'); if (ok) ok.click(); }
		});
		render();
	}

	function passageById(id) { return (S.exams || []).filter(function (p) { return p.id === id; })[0]; }
	function overlap(a, b) { return a.start < b.end && b.start < a.end; }
	function modelRanges(p) { return p.points.map(function (pt, i) { var s = p.text.indexOf(pt.quote); return { start: s, end: s + pt.quote.length, n: i + 1, pt: pt }; }); }
	function head(p, mode) {
		return '<header class="main"><h1>' + esc(p.title) + '</h1><p>' + esc(p.author) + ' (' + esc(p.dates) + ') · ' + esc(S.genreById[p.genre].en.split(':')[0]) + ' · ' + (mode === 'guided' ? 'Guided practice' : 'Timed exam') + '</p></header>' +
			'<div class="question-box"><span>Guiding question</span>' + esc(p.question) + '</div>';
	}

	// ---------- exam list ----------
	function examList() {
		view.innerHTML = '<section><header class="main"><h1>Exam practice</h1><p>Paper 1 (Literature HL) gives you two unseen passages from different forms, each with a guiding question: 2 h 15 min in all, so about 67 minutes per analysis.</p></header>' +
			'<div class="posts">' + S.exams.map(function (p) {
				var done = (store.get('ann.guided.' + p.id, []).length || store.get('essay.' + p.id, '').length) ? '<span class="chip">started</span>' : '';
				return '<article><h3>' + esc(p.title) + ' ' + done + '</h3><p class="small muted">' + esc(p.author) + ' · ' + esc(S.genreById[p.genre].en.split(':')[0]) + '</p><p>' + esc(p.question) + '</p>' +
					'<ul class="actions"><li><a class="button primary" href="#exam-guided-' + esc(p.id) + '">Guided</a></li><li><a class="button" href="#exam-timed-' + esc(p.id) + '">Timed exam</a></li></ul></article>';
			}).join('') + '</div>' +
			'<h3>Two modes</h3><ul><li><b>Guided:</b> find the devices and explain them, connect each one to the question, then compare with model points. Hints available.</li><li><b>Timed exam:</b> like the real thing. Annotate, plan, write your analysis against the clock, then check it against the IB criteria.</li></ul></section>';
	}

	// ---------- guided ----------
	function guided(m) {
		var p = passageById(m[1]); if (!p) return examList();
		var key = 'ann.guided.' + p.id, step = store.get('step.' + p.id, 1), hints = 0;
		view.innerHTML = '<section>' + head(p, 'guided') +
			'<div class="steps"><button class="button small" data-step="1">1. Devices and explanation</button><button class="button small" data-step="2">2. Connect to the question</button><button class="button small" data-step="3">3. Compare with the model</button></div>' +
			'<div id="step-help" class="small muted"></div><div id="ann"></div><div id="step-extra"></div>' +
			'<p class="cite">Source: <a href="' + esc(p.source.url) + '" target="_blank" rel="noopener">' + esc(p.source.label) + '</a>' + (p.contextId ? ' · <a href="#context-' + esc(p.contextId) + '">Context and references</a>' : '') + '</p></section>';
		var A = null;
		function setStep(n) {
			step = n; store.set('step.' + p.id, n);
			view.querySelectorAll('[data-step]').forEach(function (b) { b.classList.toggle('primary', +b.getAttribute('data-step') === n); });
			var help = document.getElementById('step-help'), extra = document.getElementById('step-extra');
			var fields = n === 1 ? ['device', 'note'] : ['device', 'note', 'link'];
			A = new Annotator({ mount: document.getElementById('ann'), text: p.text, key: key, fields: fields, readOnly: n === 3, labels: { note: 'Explanation and effect', notePh: 'Why is it this device here? What effect does it create?' } });
			extra.innerHTML = '';
			if (n === 1) {
				help.innerHTML = 'Select words in the passage, name the device and explain it. The model has <b>' + p.points.length + '</b> points. <a href="#" id="hint">Need a hint?</a>';
				document.getElementById('hint').addEventListener('click', function (ev) {
					ev.preventDefault();
					var mine = A.list(), left = modelRanges(p).filter(function (r) { return !mine.some(function (a) { return overlap(a, r); }); });
					if (!left.length) { this.textContent = 'You have covered every model point.'; return; }
					var r = left[hints++ % left.length];
					A.setExtra([{ start: r.start, end: r.end, cls: 'hint' }]);
					this.textContent = 'Look at the dotted words (' + left.length + ' model points left). Another hint?';
				});
			} else if (n === 2) {
				help.innerHTML = 'Edit each annotation (click Edit in the margin) and say how it helps answer the question. Then write your line of argument.';
				extra.innerHTML = '<label for="thesis">Your line of argument (one or two sentences that answer the question)</label><textarea id="thesis" rows="3">' + esc(store.get('thesis.' + p.id, '')) + '</textarea>';
				var th = document.getElementById('thesis'); th.addEventListener('input', function () { store.set('thesis.' + p.id, th.value); });
			} else {
				help.innerHTML = 'Your annotations stay in the margin. Model points are underlined in red in the passage; the list below explains each one.';
				var R = modelRanges(p), mine = A.list();
				A.setExtra(R.map(function (r) { return { start: r.start, end: r.end, cls: 'model', id: 'm' + r.n }; }));
				var found = 0, rightDev = 0;
				var rows = R.map(function (r) {
					var hit = mine.filter(function (a) { return overlap(a, r); });
					var devOk = hit.some(function (a) { return a.deviceId && r.pt.devices.indexOf(a.deviceId) >= 0; });
					if (hit.length) found++; if (devOk) rightDev++;
					return '<li class="' + (hit.length ? (devOk ? 'hit' : 'part') : 'miss') + '"><b>' + r.n + '. “' + esc(r.pt.quote.replace(/\n/g, ' / ')) + '”</b> · ' + r.pt.devices.map(LD.devLink).join(', ') +
						' <span class="small">' + (hit.length ? (devOk ? '✓ you found it' : '≈ you marked it, with a different device') : '✗ not marked') + '</span>' +
						'<br>' + esc(r.pt.explanation) + '<br><i>Link to the question:</i> ' + esc(r.pt.link) + '</li>';
				});
				var extraMine = mine.filter(function (a) { return !R.some(function (r) { return overlap(a, r); }); }).length;
				extra.innerHTML = '<div class="feedback"><h4>You marked ' + found + ' of ' + R.length + ' model points, ' + rightDev + ' with the same device.</h4>' +
					(extraMine ? '<p class="small">' + extraMine + ' of your annotations are on other parts of the text: they may still be valid, check them with your teacher.</p>' : '') +
					'</div><ol class="model-points">' + rows.join('') + '</ol>';
			}
		}
		view.querySelectorAll('[data-step]').forEach(function (b) { b.addEventListener('click', function () { setStep(+b.getAttribute('data-step')); }); });
		setStep(step);
	}

	// ---------- timed ----------
	var timer = null;
	function timed(m) {
		var p = passageById(m[1]); if (!p) return examList();
		if (timer) { clearInterval(timer); timer = null; }
		var T = store.get('timer.' + p.id, { total: 67 * 60, left: 67 * 60, running: false });
		view.innerHTML = '<section>' + head(p, 'timed') +
			'<div class="timer-bar"><span id="clock"></span><select id="dur"><option value="67">67 min (one of two passages)</option><option value="45">45 min</option><option value="30">30 min</option><option value="135">2 h 15 (full paper)</option></select><button class="button small primary" id="go"></button><button class="button small" id="reset-t">Reset</button></div>' +
			'<h3>1. Annotate</h3><div id="ann"></div>' +
			'<h3>2. Plan your points</h3><p class="small muted">One point per line. <a href="#" id="from-ann">Add my annotations as points</a></p><textarea id="plan" rows="6" placeholder="Point 1: …&#10;Point 2: …"></textarea>' +
			'<h3>3. Write your analysis</h3><textarea id="essay" rows="18" placeholder="Introduction: answer the guiding question in one or two sentences…"></textarea><p class="small muted" id="wc"></p>' +
			'<ul class="actions"><li><button class="button primary" id="finish">Finish and review</button></li><li><button class="button" id="copy-essay">Copy my essay</button></li></ul><div id="review"></div></section>';
		var A = new Annotator({ mount: document.getElementById('ann'), text: p.text, key: 'ann.timed.' + p.id, fields: ['device', 'note'], labels: { note: 'Notes' } });
		var plan = document.getElementById('plan'), essay = document.getElementById('essay'), wc = document.getElementById('wc');
		plan.value = store.get('plan.' + p.id, ''); essay.value = store.get('essay.' + p.id, '');
		function count() { var n = (essay.value.match(/\S+/g) || []).length; wc.textContent = n + ' words · saved in this browser'; }
		plan.addEventListener('input', function () { store.set('plan.' + p.id, plan.value); });
		essay.addEventListener('input', function () { store.set('essay.' + p.id, essay.value); count(); });
		count();
		document.getElementById('from-ann').addEventListener('click', function (ev) {
			ev.preventDefault();
			var lines = A.list().map(function (a) { return '• ' + (a.device || '?') + ': “' + p.text.slice(a.start, a.end).replace(/\s+/g, ' ') + '” ' + (a.note ? '— ' + a.note : ''); });
			plan.value = (plan.value ? plan.value + '\n' : '') + lines.join('\n'); store.set('plan.' + p.id, plan.value);
		});
		var dur = document.getElementById('dur'), clock = document.getElementById('clock'), go = document.getElementById('go');
		dur.value = String(Math.round(T.total / 60));
		function fmt(s) { var h = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' : '') + (h && mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss; }
		function paint() { clock.textContent = fmt(Math.max(0, T.left)); clock.className = T.left <= 300 ? 'low' : ''; go.textContent = T.running ? 'Pause' : (T.left < T.total ? 'Resume' : 'Start'); store.set('timer.' + p.id, T); }
		function tick() { if (!document.body.contains(clock)) { clearInterval(timer); timer = null; return; } T.left--; if (T.left <= 0) { T.left = 0; T.running = false; clearInterval(timer); timer = null; clock.textContent = 'Time is up'; } paint(); }
		go.addEventListener('click', function () { T.running = !T.running; if (T.running) timer = setInterval(tick, 1000); else { clearInterval(timer); timer = null; } paint(); });
		document.getElementById('reset-t').addEventListener('click', function () { T = { total: +dur.value * 60, left: +dur.value * 60, running: false }; clearInterval(timer); timer = null; paint(); });
		dur.addEventListener('change', function () { if (!T.running) { T = { total: +dur.value * 60, left: +dur.value * 60, running: false }; paint(); } });
		if (T.running) timer = setInterval(tick, 1000);
		paint();
		document.getElementById('copy-essay').addEventListener('click', function () { var b = this; try { navigator.clipboard.writeText(essay.value).then(function () { b.textContent = 'Copied'; }, function () { essay.select(); }); } catch (e) { essay.select(); } });
		document.getElementById('finish').addEventListener('click', function () {
			T.running = false; clearInterval(timer); timer = null; paint();
			var R = modelRanges(p), mine = A.list();
			var found = R.filter(function (r) { return mine.some(function (a) { return overlap(a, r); }); }).length;
			var crit = [
				['A. Knowledge, understanding and interpretation', 'Do you show you understand the passage, and is your interpretation supported by close references?'],
				['B. Analysis and evaluation', 'Do you explain HOW specific choices (devices, structure, sound) create meaning and effects, not just name them?'],
				['C. Focus and organization', 'Does every paragraph answer the guiding question, in a clear order, with a line of argument?'],
				['D. Language', 'Is your writing clear, varied and accurate, with literary terms used precisely?']
			];
			var c = LD.cfg();
			document.getElementById('review').innerHTML = '<div class="feedback"><h4>Review</h4><p>' + (essay.value.match(/\S+/g) || []).length + ' words · time used ' + fmt(T.total - T.left) + ' · you annotated ' + found + ' of ' + R.length + ' model points.</p>' +
				'<h4>Check yourself against the IB criteria (5 marks each)</h4><ul>' + crit.map(function (k, i) { return '<li><b>' + esc(k[0]) + '.</b> ' + esc(k[1]) + ' <select class="selfmark" data-i="' + i + '"><option value="">–</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></li>'; }).join('') + '</ul><p id="selftotal"></p>' +
				'<details><summary>Model points for this passage</summary><ol>' + R.map(function (r) { return '<li><b>“' + esc(r.pt.quote.replace(/\n/g, ' / ')) + '”</b> (' + r.pt.devices.map(LD.devLink).join(', ') + '): ' + esc(r.pt.explanation) + ' <i>' + esc(r.pt.link) + '</i></li>'; }).join('') + '</ol></details>' +
				'<ul class="actions"><li><button class="button" id="ai-fb">' + (c.key ? 'Get AI feedback on my essay' : 'AI feedback (add a key in Analyse → AI settings)') + '</button></li></ul><div id="ai-out"></div></div>';
			view.querySelectorAll('.selfmark').forEach(function (s) { s.addEventListener('change', function () { var t = 0; view.querySelectorAll('.selfmark').forEach(function (x) { t += +x.value || 0; }); document.getElementById('selftotal').textContent = 'Your estimate: ' + t + ' / 20'; }); });
			document.getElementById('ai-fb').addEventListener('click', function () { aiFeedback(p, essay.value, document.getElementById('ai-out')); });
		});
	}

	function aiFeedback(p, essayText, out) {
		var c = LD.cfg();
		if (!c.key) { out.innerHTML = '<p>Add an API key in <a href="#analyse">Analyse a text → AI settings</a> first.</p>'; return; }
		if ((essayText.match(/\S+/g) || []).length < 80) { out.innerHTML = '<p>Write at least a few paragraphs first.</p>'; return; }
		out.innerHTML = '<p class="muted">Asking for feedback…</p>';
		var sys = 'You are an experienced IB English A: Literature HL examiner. Give feedback on a student\'s Paper 1 guided analysis. ' +
			'Use the four criteria (A knowledge, understanding and interpretation; B analysis and evaluation; C focus and organization; D language), 5 marks each. ' +
			'For each criterion: an indicative mark, one strength and one concrete improvement, quoting the student\'s own words. Then list up to three important features of the passage the student did not discuss. ' +
			'Be honest and encouraging. Plain text, short paragraphs. Say clearly that marks are indicative only.';
		var user = 'Guiding question: ' + p.question + '\n\nPassage (' + p.author + ', ' + p.title + '):\n"""\n' + p.text + '\n"""\n\nStudent essay:\n"""\n' + essayText + '\n"""';
		fetch(c.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key }, body: JSON.stringify({ model: c.model, temperature: 0.3, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }) })
			.then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
			.then(function (j) { out.innerHTML = '<div class="ai-text">' + esc(j.choices[0].message.content).replace(/\n/g, '<br>') + '</div><p class="small muted">AI feedback: indicative, can be wrong. Your teacher\'s judgement comes first.</p>'; })
			.catch(function (e) { out.innerHTML = '<p class="miss">The AI call failed: ' + esc(e.message) + '</p>'; });
	}

	// ---------- context ----------
	function contextList() {
		view.innerHTML = '<section><header class="main"><h1>Context and references</h1><p>The history and allusions behind a text, explained simply. Every fact links to its source; nothing here is invented.</p></header>' +
			'<div class="cards">' + S.contexts.map(function (c) { return '<a class="card" href="#context-' + esc(c.id) + '"><h3>' + esc(c.work) + '</h3><span class="muted">' + esc(c.author) + ', ' + esc(c.year) + '</span><p>' + esc(c.summary.slice(0, 160)) + '…</p></a>'; }).join('') + '</div>' +
			'<p>Missing a text from class? Use <a href="#explore">Explore a text</a> to search sources, and tell us which text to add.</p></section>';
	}
	function contextPage(m) {
		var c = S.contexts.filter(function (x) { return x.id === m[1]; })[0];
		if (!c) return contextList();
		var keys = Object.keys(c.sourcesList), num = {}; keys.forEach(function (k, i) { num[k] = i + 1; });
		function refs(arr) { return (arr || []).map(function (k) { return '<a class="ref" href="' + esc(c.sourcesList[k].url) + '" target="_blank" rel="noopener" title="' + esc(c.sourcesList[k].label) + '">[' + num[k] + ']</a>'; }).join(''); }
		var exam = (S.exams || []).filter(function (p) { return p.contextId === c.id; })[0];
		view.innerHTML = '<section><header class="main"><h1>' + esc(c.work) + '</h1><p>' + esc(c.author) + ' · ' + esc(c.year) + '</p></header>' +
			'<p class="def">' + esc(c.summary) + '</p><p class="small muted">' + esc(c.rights) + (exam ? ' · <a href="#exam-guided-' + esc(exam.id) + '">Practise this passage</a>' : '') + '</p>' +
			c.sections.map(function (s) { return '<h3>' + esc(s.heading) + '</h3><p>' + esc(s.text) + ' ' + refs(s.sources) + '</p>'; }).join('') +
			'<h3>Allusions and key terms</h3><div class="table-wrapper"><table class="alt"><thead><tr><th>Term</th><th>What it means</th></tr></thead><tbody>' + c.glossary.map(function (g) { return '<tr><td><b>' + esc(g.term) + '</b></td><td>' + esc(g.meaning) + ' ' + refs(g.sources) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
			(c.related && c.related.length ? '<h3>Related texts</h3><ul>' + c.related.map(function (r) { return '<li><b>' + esc(r.title) + '</b>: ' + esc(r.why) + ' ' + refs(r.sources) + '</li>'; }).join('') + '</ul>' : '') +
			'<h3>Sources</h3><ol>' + keys.map(function (k) { return '<li><a href="' + esc(c.sourcesList[k].url) + '" target="_blank" rel="noopener">' + esc(c.sourcesList[k].label) + '</a></li>'; }).join('') + '</ol></section>';
	}

	// ---------- explore: sourced research only ----------
	var WIKI = 'https://en.wikipedia.org/w/api.php', WQ = 'https://en.wikiquote.org/w/api.php';
	function api(base, params) {
		var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
		return fetch(base + '?' + q + '&format=json&origin=*').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
	}
	function searchWiki(base, q, n) { return api(base, { action: 'query', list: 'search', srsearch: q, srlimit: n || 3 }).then(function (j) { return (j.query && j.query.search || []).map(function (x) { return x.title; }); }); }
	function extracts(titles) {
		if (!titles.length) return Promise.resolve([]);
		return api(WIKI, { action: 'query', prop: 'extracts|info', inprop: 'url', explaintext: 1, exlimit: titles.length, titles: titles.join('|'), redirects: 1 }).then(function (j) {
			var pages = j.query && j.query.pages || {};
			return Object.keys(pages).map(function (k) { return pages[k]; }).filter(function (p) { return p.extract; }).map(function (p) { return { title: p.title, url: p.fullurl || ('https://en.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_'))), text: p.extract }; });
		});
	}
	function phrase(extract) {
		var parts = extract.replace(/\s+/g, ' ').split(/[.;:!?—]/).map(function (s) { return s.trim(); }).filter(function (s) { return s.split(' ').length >= 5; });
		parts.sort(function (a, b) { return b.length - a.length; });
		return parts.length ? parts[0].split(' ').slice(0, 9).join(' ') : '';
	}
	function relevant(text, question, max) {
		var words = LD.uniq(question.toLowerCase().match(/[a-z]{4,}/g) || []);
		var paras = text.split(/\n+/).filter(function (x) { return x.length > 60; });
		var scored = paras.map(function (p, i) { var l = p.toLowerCase(), s = 0; words.forEach(function (w) { if (l.indexOf(w) >= 0) s++; }); return { p: p, s: s - i * 0.01 }; });
		scored.sort(function (a, b) { return b.s - a.s; });
		var out = '', i = 0; while (i < scored.length && out.length < max) { out += scored[i].p + '\n'; i++; }
		return out.slice(0, max);
	}

	function explore() {
		var c = LD.cfg();
		view.innerHTML = '<section><header class="main"><h1>Explore a text</h1><p>Find the context of an extract or a whole work and get answers <b>from published sources only</b> (Wikipedia, Wikiquote). Every answer cites its sources. If the sources do not answer your question, you get “None available”.</p></header>' +
			'<div class="row gtr-uniform"><div class="col-6 col-12-small"><label for="x-title">Title of the work (if you know it)</label><input type="text" id="x-title" placeholder="Sizwe Banzi Is Dead"></div>' +
			'<div class="col-6 col-12-small"><label for="x-author">Author</label><input type="text" id="x-author" placeholder="Athol Fugard"></div>' +
			'<div class="col-12"><label for="x-extract">Extract (optional: used to identify the work)</label><textarea id="x-extract" rows="5"></textarea></div>' +
			'<div class="col-12"><label for="x-q">Your question</label><input type="text" id="x-q" placeholder="What were the pass laws, and why does the photograph matter?"></div></div>' +
			'<ul class="actions" style="margin-top:1.5em"><li><button class="button primary" id="x-go">Search sources</button></li></ul>' +
			'<p class="small muted">' + (c.key ? 'A summary answer will be written by the AI model in your settings, restricted to the sources found.' : 'Without an AI key you get the sources and their relevant passages. Add a key in <a href="#analyse">Analyse → AI settings</a> for a short cited summary.') + '</p>' +
			'<div id="x-out"></div></section>';
		document.getElementById('x-go').addEventListener('click', run);
		function run() {
			var title = val('x-title'), author = val('x-author'), ex = val('x-extract'), q = val('x-q'), out = document.getElementById('x-out');
			if (!q) { out.innerHTML = '<p>Write your question first.</p>'; return; }
			if (!title && !ex) { out.innerHTML = '<p>Give a title or paste an extract.</p>'; return; }
			out.innerHTML = '<p class="muted">Searching…</p>';
			var local = S.contexts.filter(function (c) { return title && c.work.toLowerCase().indexOf(title.toLowerCase()) >= 0; })[0];
			var idStep = title ? Promise.resolve({ work: title, how: 'title you gave' }) :
				searchWiki(WQ, '"' + phrase(ex) + '"', 3).then(function (t) { return t.length ? { work: t[0], how: 'Wikiquote page containing a phrase from your extract' } : { work: '', how: '' }; });
			idStep.then(function (id) {
				if (!id.work) { out.innerHTML = '<div class="feedback"><h4>Work not identified</h4><p>None available: no published source matched a phrase from your extract. Add the title if you know it.</p></div>'; return; }
				var q1 = (id.work + ' ' + author).trim();
				return Promise.all([searchWiki(WIKI, q1, 2), searchWiki(WIKI, id.work + ' ' + q, 3)]).then(function (r) {
					return extracts(LD.uniq(r[0].concat(r[1])).slice(0, 4));
				}).then(function (pages) {
					var srcs = pages.map(function (pg, i) { return { n: i + 1, title: pg.title, url: pg.url, text: relevant(pg.text, q + ' ' + id.work, 3500) }; });
					var html = '<div class="feedback"><h4>Work: ' + esc(id.work) + '</h4><p class="small muted">Identified from the ' + esc(id.how) + '.' + (local ? ' This site has a <a href="#context-' + esc(local.id) + '">context page</a> for it.' : '') + '</p></div>';
					if (!srcs.length) { out.innerHTML = html + '<h3>Answer</h3><p><b>None available.</b> No published source was found for this question.</p>'; return; }
					html += '<h3>Answer</h3><div id="x-ans">' + (LD.cfg().key ? '<p class="muted">Writing a summary from the sources…</p>' : '<p class="muted">Read the relevant passages below. (Add an AI key for a short cited summary.)</p>') + '</div>' +
						'<h3>Sources</h3><ol class="x-src">' + srcs.map(function (s) { return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a> (Wikipedia)<details><summary>Relevant passages</summary><p class="small">' + esc(s.text.slice(0, 1200)).replace(/\n/g, '<br><br>') + '…</p></details></li>'; }).join('') + '</ol>';
					out.innerHTML = html;
					if (LD.cfg().key) summarise(q, id.work, srcs, document.getElementById('x-ans'));
				});
			}).catch(function (e) { out.innerHTML = '<p class="miss">Search failed: ' + esc(e.message) + '. (The preview cannot reach outside sites; this works on the published site.)</p>'; });
		}
		function val(id) { return document.getElementById(id).value.trim(); }
	}
	function summarise(q, work, srcs, el) {
		var c = LD.cfg();
		var sys = 'Answer a student\'s question about a literary work using ONLY the numbered sources provided. ' +
			'Every sentence must end with at least one citation like [1] or [2]. Do not use any knowledge that is not in the sources. ' +
			'If the sources do not answer the question, reply exactly: None available. Use simple English for a 16-year-old. Maximum 150 words.';
		var user = 'Work: ' + work + '\nQuestion: ' + q + '\n\n' + srcs.map(function (s) { return '[' + s.n + '] ' + s.title + '\n' + s.text; }).join('\n\n');
		fetch(c.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key }, body: JSON.stringify({ model: c.model, temperature: 0, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }) })
			.then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
			.then(function (j) {
				var txt = j.choices[0].message.content.trim();
				if (/^none available/i.test(txt)) { el.innerHTML = '<p><b>None available.</b> The sources found do not answer this question.</p>'; return; }
				var sents = txt.match(/[^.!?]+[.!?]+(\s*\[\d+\](\s*\[\d+\])*)?|[^.!?]+$/g) || [txt];
				var kept = sents.filter(function (s) { return /\[\d+\]/.test(s); }), dropped = sents.length - kept.length;
				var html = esc(kept.join(' ')).replace(/\[(\d+)\]/g, function (m0, n) { var s = srcs[+n - 1]; return s ? '<a class="ref" href="' + esc(s.url) + '" target="_blank" rel="noopener">[' + n + ']</a>' : ''; });
				el.innerHTML = kept.length ? '<p>' + html + '</p>' + (dropped ? '<p class="small muted">' + dropped + ' sentence(s) without a source were removed.</p>' : '') + '<p class="small muted">Summary written by AI from the sources listed; check them.</p>' : '<p><b>None available.</b> No sourced answer could be given.</p>';
			})
			.catch(function (e) { el.innerHTML = '<p class="miss">Summary failed: ' + esc(e.message) + '. The sources below are still valid.</p>'; });
	}

	LD.addRoute(/^exam$/, examList);
	LD.addRoute(/^exam-guided-([a-z0-9-]+)$/, guided);
	LD.addRoute(/^exam-timed-([a-z0-9-]+)$/, timed);
	LD.addRoute(/^context$/, contextList);
	LD.addRoute(/^context-([a-z0-9-]+)$/, contextPage);
	LD.addRoute(/^explore$/, explore);
})();
