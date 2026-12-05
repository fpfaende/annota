/* Literary Devices · app logic. Plain JS, no build step.
   Data lives in /data/*.json so the same content can feed a future app. */
(function () {
	'use strict';

	var S = { devices: [], byId: {}, families: [], famById: {}, genres: [], genreById: {}, examples: [], authors: {}, query: '', genre: '', family: '' };
	var view = document.getElementById('view');
	var SESSION = 8;

	// ---------- helpers ----------
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
	function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
	function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
	var store = {
		get: function (k, d) { try { var v = localStorage.getItem('ld.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
		set: function (k, v) { try { localStorage.setItem('ld.' + k, JSON.stringify(v)); } catch (e) { } },
		del: function (k) { try { localStorage.removeItem('ld.' + k); } catch (e) { } }
	};
	function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
	function fmtDate(t) { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
	function authorName(e) { return e.author ? (S.authors[e.author] || {}).name : e.authorName; }
	function examplesFor(id) { return S.examples.filter(function (e) { return e.devices.some(function (d) { return d.id === id; }); }); }
	function devLink(id) { var d = S.byId[id]; return d ? '<a href="#device-' + esc(id) + '">' + esc(d.term) + '</a>' : esc(id); }

	// Highlight quotes inside a text. spans: [{quote, label, cls}]
	function hl(text, spans) {
		var marks = [];
		(spans || []).forEach(function (s) {
			var a = text.indexOf(s.quote);
			if (a < 0 || !s.quote) return;
			marks.push({ a: a, b: a + s.quote.length, labels: s.label ? [s.label] : [], cls: s.cls || '' });
		});
		marks.sort(function (x, y) { return x.a - y.a || y.b - x.b; });
		var out = '', pos = 0, last = null;
		marks.forEach(function (m) {
			if (last && m.a < last.b) { last.labels = last.labels.concat(m.labels); if (m.b > last.b) { last.tail = text.slice(last.b, m.b); last.b = m.b; } return; }
			if (last) out += render(last);
			out += esc(text.slice(pos, m.a)); last = m; pos = m.b;
		});
		function render(m) { return '<mark class="' + m.cls + '"' + (m.labels.length ? ' data-n="' + esc(m.labels.join(',')) + '"' : '') + '>' + esc(text.slice(m.a, m.b)) + '</mark>'; }
		if (last) { out += render(last); pos = last.b; }
		out += esc(text.slice(pos));
		return out.replace(/\n/g, '<br>');
	}

	function citeLine(e) {
		var bits = [esc(authorName(e)), '<i>' + esc(e.work) + '</i>'];
		if (e.locator) bits.push(esc(e.locator));
		if (e.year) bits.push(esc(e.year));
		var s = '<p class="cite">— ' + bits.join(', ');
		if (e.source) s += ' · <a href="' + esc(e.source.url) + '" target="_blank" rel="noopener">' + esc(e.source.label) + '</a>';
		if (e.rights === 'short-quote') s += '<span class="badge rights" title="Under copyright: one line quoted for analysis only">short quote</span>';
		if (!e.verified) s += '<span class="badge warn" title="Not yet checked word for word against the source">to check</span>';
		return s + '</p>';
	}
	function authorBox(e) {
		var a = S.authors[e.author];
		if (!a) return '';
		return '<details class="author"><summary>About ' + esc(a.name) + ' (' + esc(a.dates) + ')</summary><p>' + esc(a.context) + '</p></details>';
	}

	// ---------- spaced repetition (Leitner boxes; FSRS planned) ----------
	var INTERVALS = [0, 1, 3, 7, 16, 35];
	function srsAll() { return store.get('srs', {}); }
	function grade(id, ok) {
		var all = srsAll(), c = all[id] || { box: 0, seen: 0, right: 0 };
		c.seen++; if (ok) { c.right++; c.box = Math.min(5, c.box + 1); } else { c.box = Math.max(0, c.box - 2); }
		c.due = today() + INTERVALS[c.box] * 864e5; c.last = Date.now();
		all[id] = c; store.set('srs', all);
	}
	function stats() {
		var all = srsAll(), t = today(), s = { total: S.devices.length, mastered: 0, due: 0, fresh: 0, seen: 0 };
		S.devices.forEach(function (d) { var c = all[d.id]; if (!c) { s.fresh++; return; } s.seen++; if (c.box >= 4) s.mastered++; if (c.due <= t) s.due++; });
		return s;
	}
	function practiceable() { return S.devices.filter(function (d) { return examplesFor(d.id).length; }); }
	function deck(n, pool) {
		var all = srsAll(), t = today();
		pool = pool || practiceable();
		var due = pool.filter(function (d) { return all[d.id] && all[d.id].due <= t; }).sort(function (a, b) { return all[a.id].due - all[b.id].due; });
		var fresh = shuffle(pool.filter(function (d) { return !all[d.id]; }));
		var rest = shuffle(pool.filter(function (d) { return all[d.id] && all[d.id].due > t; }));
		var chosen = due.concat(fresh, rest).slice(0, n);
		return shuffle(chosen); // interleave: never grouped by family
	}
	function distractors(dev, n, exclude) {
		exclude = (exclude || []).concat([dev.id]);
		var conf = (dev.confusedWith || []).filter(function (id) { return S.byId[id] && exclude.indexOf(id) < 0; });
		var fam = shuffle(S.devices.filter(function (d) { return d.family === dev.family && exclude.indexOf(d.id) < 0 && conf.indexOf(d.id) < 0; }).map(function (d) { return d.id; }));
		var other = shuffle(S.devices.map(function (d) { return d.id; }).filter(function (id) { return exclude.indexOf(id) < 0; }));
		return uniq(conf.concat(fam, other)).filter(function (id) { return exclude.indexOf(id) < 0; }).slice(0, n);
	}

	function sideStats() {
		var s = stats();
		document.getElementById('side-stats').innerHTML =
			'<div class="stat"><b>' + s.due + '</b><span>due today</span></div>' +
			'<div class="stat"><b>' + s.fresh + '</b><span>not seen yet</span></div>';
	}

	// ---------- views ----------
	function home() {
		var s = stats(), feat = pick(S.examples.filter(function (e) { return e.rights === 'public-domain' && e.text.length < 160; }));
		var d0 = feat.devices[0], dev = S.byId[d0.id];
		var genres = S.genres.map(function (g) {
			var n = S.devices.filter(function (d) { return d.genres.indexOf(g.id) >= 0; }).length;
			var m = S.examples.filter(function (e) { return e.genre === g.id; }).length;
			return '<article><span class="icon ' + esc(g.icon) + '"></span><div class="content"><h3><a href="#genre-' + esc(g.id) + '">' + esc(g.en) + '</a></h3><p><span class="fr">' + esc(g.fr) + '</span><br>' + n + ' devices · ' + m + ' examples from the texts</p></div></article>';
		}).join('');
		view.innerHTML =
			'<section id="banner"><div class="content"><header><h1>Name it. Explain it. <br>Remember it.</h1><p>Literary devices for IB English A: Literature HL</p></header>' +
			'<p>Every device comes with real passages from Shakespeare, Dickinson, Dickens and others, the effect it creates, and its French name. Practise with short mixed quizzes that come back when you are about to forget, then try a passage from class with the AI reader.</p>' +
			'<ul class="actions"><li><a href="#quiz-identify" class="button big primary">Start today\'s review</a></li><li><a href="#dictionary" class="button big">Browse the dictionary</a></li></ul></div>' +
			'<div class="annot-wrap"><div class="annot"><div class="line">' + hl(feat.text, [{ quote: d0.quote }]) + '</div>' +
			'<span class="tag">' + esc(dev.term) + (dev.fr !== dev.term ? ' · <span style="opacity:.85">' + esc(dev.fr) + '</span>' : '') + '</span>' +
			'<div class="note">' + esc(d0.note) + '</div><div class="who">' + esc(authorName(feat)) + ', <i>' + esc(feat.work) + '</i></div></div></div></section>' +
			'<section><div class="stats">' +
			'<div class="stat"><b>' + s.due + '</b><span>devices due for review today</span></div>' +
			'<div class="stat"><b>' + s.fresh + '</b><span>devices not seen yet</span></div>' +
			'<div class="stat"><b>' + s.mastered + ' / ' + s.total + '</b><span>devices mastered</span></div>' +
			'<div class="stat"><b>' + S.examples.length + '</b><span>annotated extracts</span></div></div>' +
			'<header class="major"><h2>Browse by genre</h2></header><div class="features">' + genres + '</div></section>' +
			'<section><header class="major"><h2>Ways to practise</h2></header><div class="posts">' +
			post('quiz-identify', 'Extract → name the device', 'A passage with one span highlighted. Name the device, then write the effect in one sentence. Closest to how Paper 1 starts.') +
			post('quiz-find', 'Device → find the extract', 'You get a device; pick the one passage out of four that uses it. A gentle warm-up.') +
			post('quiz-all', 'Extract → spot all devices', 'A passage with several devices and nothing highlighted. Tick every one you can find.') +
			post('quiz-pairs', 'Confusable pairs', 'Metaphor or symbol? Soliloquy or aside? Two choices, and the rule that tells them apart.') +
			post('exam', 'Exam practice (Paper 1)', 'An unseen passage and a guiding question. Highlight, annotate in the margin, plan your points, then write your analysis against the clock.') +
			post('context', 'Context and references', 'The history behind a text in simple words, so you catch its allusions. Every fact is sourced.') +
			'</div></section>';
		function post(h, t, p) { return '<article><h3><a href="#' + h + '">' + esc(t) + '</a></h3><p>' + esc(p) + '</p><ul class="actions"><li><a href="#' + h + '" class="button">Start</a></li></ul></article>'; }
	}

	function dictionary() {
		var all = srsAll(), q = S.query.trim().toLowerCase();
		var list = S.devices.filter(function (d) {
			if (S.genre && d.genres.indexOf(S.genre) < 0) return false;
			if (S.family && d.family !== S.family) return false;
			if (q && (d.term + ' ' + d.fr + ' ' + d.definition).toLowerCase().indexOf(q) < 0) return false;
			return true;
		}).sort(function (a, b) { return a.term.localeCompare(b.term); });
		var g = S.genreById[S.genre];
		function btn(kind, id, label, on) { return '<a href="#" data-f="' + kind + '" data-v="' + esc(id) + '" class="button small' + (on ? ' primary' : '') + '">' + esc(label) + '</a>'; }
		var html = '<section><header class="main"><h1>' + (g ? esc(g.en) : 'Dictionary') + '</h1>' + (g ? '<p class="fr">' + esc(g.fr) + '</p>' : '<p>' + S.devices.length + ' devices in this draft, grouped by what they do. Each one links to real examples.</p>') + '</header>' +
			'<div class="filters">' + btn('genre', '', 'All genres', !S.genre) + S.genres.map(function (x) { return btn('genre', x.id, x.en.split(':')[0], S.genre === x.id); }).join('') + '</div>' +
			'<div class="filters">' + btn('family', '', 'All families', !S.family) + S.families.map(function (x) { return btn('family', x.id, x.en, S.family === x.id); }).join('') + '</div>' +
			(q ? '<p>Search: <b>' + esc(S.query) + '</b> · <a href="#" id="clearq">clear</a></p>' : '');
		if (!list.length) html += '<p class="muted">No device matches. Try the French or English name, or clear the filters.</p>';
		html += '<div class="cards">' + list.map(function (d) {
			var c = all[d.id], lvl = c ? Math.round(c.box / 5 * 100) : 0, n = examplesFor(d.id).length;
			return '<a class="card" href="#device-' + esc(d.id) + '"><h3>' + esc(d.term) + '</h3><span class="fr">' + esc(d.fr) + '</span><p>' + esc(d.definition) + '</p>' +
				'<ul class="chips"><li>' + esc(S.famById[d.family].en) + '</li><li>' + n + ' example' + (n === 1 ? '' : 's') + '</li><li title="How well you know it"><span class="level"><i style="width:' + lvl + '%"></i></span></li></ul></a>';
		}).join('') + '</div></section>';
		view.innerHTML = html;
		view.querySelectorAll('[data-f]').forEach(function (a) {
			a.addEventListener('click', function (ev) { ev.preventDefault(); S[a.getAttribute('data-f')] = a.getAttribute('data-v'); if (a.getAttribute('data-f') === 'genre') { location.hash = S.genre ? 'genre-' + S.genre : 'dictionary'; } else dictionary(); });
		});
		var cq = document.getElementById('clearq');
		if (cq) cq.addEventListener('click', function (ev) { ev.preventDefault(); S.query = ''; document.getElementById('query').value = ''; dictionary(); });
	}

	function device(id) {
		var d = S.byId[id];
		if (!d) { view.innerHTML = '<section><h2>Device not found</h2><p><a href="#dictionary">Back to the dictionary</a></p></section>'; return; }
		var exs = examplesFor(id);
		var html = '<section><header class="main device-head"><h1>' + esc(d.term) + '</h1><p class="fr">' + esc(d.fr) + '</p>' +
			'<ul class="chips"><li>' + esc(S.famById[d.family].en) + '</li>' + d.genres.map(function (g) { return '<li><a href="#genre-' + esc(g) + '">' + esc(S.genreById[g].en.split(':')[0]) + '</a></li>'; }).join('') + '</ul></header>' +
			'<p class="def">' + esc(d.definition) + '</p>' +
			'<div class="tell"><b>How to tell:</b> ' + esc(d.tell) + (d.confusedWith && d.confusedWith.length ? '<br><b>Don\'t confuse with:</b> ' + d.confusedWith.map(devLink).join(', ') : '') + '</div>' +
			'<h3>Typical effects (say this in your analysis)</h3><ul>' + d.effects.map(function (e) { return '<li>The ' + esc(d.term.toLowerCase().replace(/ \(.*\)$/, '')) + ' ' + esc(e) + '.</li>'; }).join('') + '</ul>' +
			'<hr class="major"><h2>In the texts</h2>';
		if (!exs.length) html += '<p class="muted">No example yet for this device.</p>';
		exs.forEach(function (e) {
			var mine = e.devices.filter(function (x) { return x.id === id; });
			var others = uniq(e.devices.filter(function (x) { return x.id !== id; }).map(function (x) { return x.id; }));
			html += '<div class="example"><h4>' + esc(authorName(e)) + ' · <i>' + esc(e.work) + '</i> <span class="chip">' + esc(S.genreById[e.genre].en.split(':')[0]) + '</span></h4>' +
				'<p class="small muted">' + esc(e.context) + '</p>' +
				'<blockquote class="passage">' + hl(e.text, mine.map(function (x) { return { quote: x.quote }; })) + '</blockquote>' + citeLine(e) +
				'<ul class="notes">' + mine.map(function (x) { return '<li><b>Effect.</b>' + esc(x.note) + '</li>'; }).join('') + '</ul>' +
				(others.length ? '<p class="small">Also in this extract: ' + others.map(devLink).join(', ') + '</p>' : '') + authorBox(e) + '</div>';
		});
		var inExams = [];
		(S.exams || []).forEach(function (p) { p.points.forEach(function (pt) { if (pt.devices.indexOf(id) >= 0) inExams.push({ p: p, pt: pt }); }); });
		if (inExams.length) {
			html += '<h3>In the exam passages</h3>' + inExams.map(function (o) {
				return '<div class="example"><blockquote class="passage">' + esc(o.pt.quote).replace(/\n/g, '<br>') + '</blockquote><p class="cite">— ' + esc(o.p.author) + ', ' + esc(o.p.title) + ' · <a href="#exam-guided-' + esc(o.p.id) + '">practise this passage</a></p><p><b>Effect.</b> ' + esc(o.pt.explanation) + '</p></div>';
			}).join('');
		}
		if (d.frExample) {
			var f = d.frExample;
			html += '<hr class="major"><h3>En français : ' + esc(d.fr) + '</h3><blockquote class="passage">' + esc(f.text).replace(/ \/ /g, '<br>') + '</blockquote>' +
				'<p class="cite">— ' + esc(f.author) + ', ' + esc(f.work) + (f.year ? ', ' + esc(f.year) : '') + (f.rights === 'short-quote' ? '<span class="badge rights">short quote</span>' : '') + '</p>';
		}
		html += '<ul class="actions"><li><a href="#quiz-identify" class="button primary">Practise now</a></li><li><a href="#dictionary" class="button">All devices</a></li></ul></section>';
		view.innerHTML = html;
	}

	// ---------- typed answers ----------
	function normName(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
	function lev(a, b) { var m = a.length, n = b.length, d = [], i, j; for (i = 0; i <= m; i++) d[i] = [i]; for (j = 0; j <= n; j++) d[0][j] = j; for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
	var NAMES = null;
	function names() {
		if (NAMES) return NAMES;
		NAMES = [];
		S.devices.forEach(function (d) {
			var list = [d.term, d.id.replace(/-/g, ' ')].concat(d.aliases || []);
			list = list.concat(d.term.split(/[()\/,;]/)).concat(d.fr.split(/[()\/,;]/));
			uniq(list.map(normName).filter(function (x) { return x.length > 2; })).forEach(function (n) { NAMES.push({ n: n, id: d.id }); });
		});
		return NAMES;
	}
	function matchDevice(txt) {
		var t = normName(txt); if (!t) return null;
		var L = names(), i;
		for (i = 0; i < L.length; i++) if (L[i].n === t) return L[i].id;
		for (i = 0; i < L.length; i++) if (t.length >= 4 && L[i].n.indexOf(t) === 0) return L[i].id;
		var best = null, bd = 9;
		L.forEach(function (x) { var dd = lev(t, x.n); if (dd < bd) { bd = dd; best = x.id; } });
		return bd <= (t.length >= 7 ? 2 : 1) ? best : null;
	}
	function devDatalist() { return ''; }

	// ---------- quizzes ----------
	var Q = null;
	var MODES = {
		identify: { title: 'Extract → name the device', intro: 'Name the highlighted device, then explain its effect in one sentence.' },
		find: { title: 'Device → find the extract', intro: 'Which passage uses this device?' },
		all: { title: 'Extract → spot all devices', intro: 'Find every device in the passage and type its name.' },
		pairs: { title: 'Confusable pairs', intro: 'Two devices that are easy to mix up. Which one is highlighted?' }
	};

	function buildItems(mode) {
		if (mode === 'identify') return deck(SESSION).map(function (d) { var e = pick(examplesFor(d.id)); return { dev: d, ex: e, q: e.devices.filter(function (x) { return x.id === d.id; })[0] }; });
		if (mode === 'find') return deck(SESSION).map(function (d) {
			var right = pick(examplesFor(d.id));
			var wrong = shuffle(S.examples.filter(function (e) { return !e.devices.some(function (x) { return x.id === d.id; }); })).slice(0, 3);
			return { dev: d, right: right, opts: shuffle([right].concat(wrong)) };
		});
		if (mode === 'all') {
			var multi = shuffle(S.examples.filter(function (e) { return uniq(e.devices.map(function (x) { return x.id; })).length >= 2; })).slice(0, 5);
			return multi.map(function (e) {
				var truth = uniq(e.devices.map(function (x) { return x.id; }));
				var cand = truth.slice();
				truth.forEach(function (id) { cand = cand.concat(distractors(S.byId[id], 2, cand)); });
				cand = uniq(cand.concat(distractors(S.byId[truth[0]], 8, cand))).slice(0, Math.max(8, truth.length + 4));
				return { ex: e, truth: truth, cand: shuffle(cand) };
			});
		}
		if (mode === 'pairs') {
			var pairs = [];
			S.devices.forEach(function (d) { (d.confusedWith || []).forEach(function (o) { if (S.byId[o] && examplesFor(d.id).length && examplesFor(o).length && d.id < o) pairs.push([d.id, o]); else if (S.byId[o] && examplesFor(d.id).length && examplesFor(o).length && o < d.id) pairs.push([o, d.id]); }); });
			pairs = uniq(pairs.map(function (p) { return p.join('|'); })).map(function (s) { return s.split('|'); });
			return shuffle(pairs).slice(0, SESSION).map(function (p) {
				var id = pick(p), e = pick(examplesFor(id));
				return { dev: S.byId[id], pair: p, ex: e, q: e.devices.filter(function (x) { return x.id === id; })[0] };
			});
		}
		return [];
	}

	function quiz(mode) {
		Q = { mode: mode, items: buildItems(mode), i: 0, score: 0, log: [] };
		if (!Q.items.length) { view.innerHTML = '<section><h2>Nothing to practise yet</h2><p>This mode needs more examples.</p></section>'; return; }
		question();
	}

	function qHead() {
		var m = MODES[Q.mode], pct = Math.round(Q.i / Q.items.length * 100);
		return '<header class="main"><h1>' + esc(m.title) + '</h1></header><div class="quiz-top"><span>Question ' + (Q.i + 1) + ' of ' + Q.items.length + ' · score ' + Q.score + '</span><div class="progressbar"><i style="width:' + pct + '%"></i></div></div><p>' + esc(m.intro) + '</p>';
	}

	function question() {
		if (Q.i >= Q.items.length) return endQuiz();
		var it = Q.items[Q.i], html = '<section>' + qHead();
		if (Q.mode === 'identify' || Q.mode === 'pairs') {
			var opts = Q.mode === 'pairs' ? shuffle(it.pair) : shuffle([it.dev.id].concat(distractors(it.dev, 3, it.ex.devices.filter(function (x) { return x.quote === it.q.quote; }).map(function (x) { return x.id; }))));
			html += '<blockquote class="passage">' + hl(it.ex.text, [{ quote: it.q.quote, cls: 'on' }]) + '</blockquote>' + citeLine(it.ex) +
				'<div class="options">' + opts.map(function (id) { return '<button class="button" data-id="' + esc(id) + '">' + esc(S.byId[id].term) + '</button>'; }).join('') + '</div><div id="fb"></div>';
		} else if (Q.mode === 'find') {
			html += '<h2>' + esc(it.dev.term) + ' <span class="fr">' + esc(it.dev.fr) + '</span></h2><div class="options">' +
				it.opts.map(function (e, k) { var t = e.text.length > 220 ? e.text.slice(0, 220) + '…' : e.text; return '<button class="button extract" data-k="' + k + '">' + esc(t).replace(/\n/g, ' / ') + '</button>'; }).join('') + '</div><div id="fb"></div>';
		} else if (Q.mode === 'all') {
			html += '<blockquote class="passage" id="pass">' + hl(it.ex.text, []) + '</blockquote>' + citeLine(it.ex) +
				'<p>This passage contains <b>' + it.truth.length + '</b> device' + (it.truth.length > 1 ? 's' : '') + ' from the dictionary. Type each one (English or French name), then press Enter.</p>' +
				'<div class="typed"><input type="text" id="typed-in" list="dev-list" placeholder="e.g. metaphor, anaphore…" autocomplete="off"><ul class="chips big" id="typed-chips"></ul></div>' + devDatalist() +
				'<ul class="actions"><li><button class="button primary" id="check">Check</button></li></ul><div id="fb"></div>';
		}
		html += '</section>';
		view.innerHTML = html;
		bindQuestion(it);
	}

	function nextBtn() { return '<ul class="actions"><li><button class="button primary" id="next">' + (Q.i + 1 < Q.items.length ? 'Next question' : 'See results') + '</button></li></ul>'; }
	function onNext() { var n = document.getElementById('next'); if (n) { n.focus(); n.addEventListener('click', function () { Q.i++; question(); window.scrollTo(0, 0); }); } }

	function bindQuestion(it) {
		var fb = document.getElementById('fb');
		if (Q.mode === 'identify' || Q.mode === 'pairs') {
			view.querySelectorAll('.options button').forEach(function (b) {
				b.addEventListener('click', function () {
					var ok = b.getAttribute('data-id') === it.dev.id;
					view.querySelectorAll('.options button').forEach(function (x) { x.disabled = true; if (x.getAttribute('data-id') === it.dev.id) x.classList.add('right'); });
					if (!ok) b.classList.add('wrong');
					grade(it.dev.id, ok); if (ok) Q.score++; Q.log.push({ id: it.dev.id, ok: ok });
					var why = it.q.why ? '<p><b>Why it is ' + esc(it.dev.term.toLowerCase()) + ' here:</b> ' + esc(it.q.why) + '</p>' : '';
					var tells = Q.mode === 'pairs' ? '<ul>' + it.pair.map(function (id) { return '<li><b>' + esc(S.byId[id].term) + ':</b> ' + esc(S.byId[id].tell) + '</li>'; }).join('') + '</ul>' : '<p class="small"><b>Definition:</b> ' + esc(it.dev.definition) + ' <b>How to tell:</b> ' + esc(it.dev.tell) + '</p>';
					fb.innerHTML = '<div class="feedback ' + (ok ? 'good' : 'bad') + '"><h4>' + (ok ? 'Right: ' : 'Not quite. It is ') + devLink(it.dev.id) + ' <span class="fr">' + esc(it.dev.fr) + '</span></h4>' + why + tells + '</div>' +
						'<div class="effect-box"><label for="eff">Now the part that earns marks: what is the effect? Write one sentence.</label><textarea id="eff" placeholder="The ' + esc(it.dev.term.toLowerCase()) + ' … which suggests …"></textarea>' +
						'<ul class="actions"><li><button class="button" id="reveal">Compare with a model answer</button></li></ul><div id="model"></div></div>' + nextBtn();
					document.getElementById('reveal').addEventListener('click', function () { document.getElementById('model').innerHTML = '<div class="feedback"><b>Model:</b> ' + esc(it.q.note) + '</div>'; });
					onNext();
				});
			});
		} else if (Q.mode === 'find') {
			view.querySelectorAll('.options button').forEach(function (b) {
				b.addEventListener('click', function () {
					var k = +b.getAttribute('data-k'), ok = it.opts[k] === it.right;
					view.querySelectorAll('.options button').forEach(function (x) { x.disabled = true; if (it.opts[+x.getAttribute('data-k')] === it.right) x.classList.add('right'); });
					if (!ok) b.classList.add('wrong');
					grade(it.dev.id, ok); if (ok) Q.score++; Q.log.push({ id: it.dev.id, ok: ok });
					var q = it.right.devices.filter(function (x) { return x.id === it.dev.id; })[0];
					fb.innerHTML = '<div class="feedback ' + (ok ? 'good' : 'bad') + '"><h4>' + (ok ? 'Right.' : 'Not this one.') + ' Here is the ' + esc(it.dev.term.toLowerCase()) + ':</h4><p class="small"><b>Definition:</b> ' + esc(it.dev.definition) + '</p><blockquote class="passage">' + hl(it.right.text, [{ quote: q.quote, cls: 'on' }]) + '</blockquote>' + citeLine(it.right) + (q.why ? '<p><b>Why it is ' + esc(it.dev.term.toLowerCase()) + ':</b> ' + esc(q.why) + '</p>' : '') + '<p><b>Effect.</b> ' + esc(q.note) + '</p></div>' + nextBtn();
					onNext();
				});
			});
		} else if (Q.mode === 'all') {
			var typed = [], inp = document.getElementById('typed-in'), chipsEl = document.getElementById('typed-chips');
			function drawChips() { chipsEl.innerHTML = typed.map(function (t, k) { return '<li data-k="' + k + '">' + esc(t.label) + ' <a href="#" title="remove">×</a></li>'; }).join(''); chipsEl.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function (ev) { ev.preventDefault(); typed.splice(+a.parentNode.getAttribute('data-k'), 1); drawChips(); }); }); }
			function addTyped() { var v = inp.value.trim(); if (!v) return; var id = matchDevice(v); typed.push({ raw: v, id: id, label: id ? S.byId[id].term : v + ' (?)' }); inp.value = ''; drawChips(); }
			inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); addTyped(); } });
			inp.addEventListener('change', function () { if (S.byId[matchDevice(inp.value) || '']) addTyped(); });
			inp.focus();
			document.getElementById('check').addEventListener('click', function () {
				addTyped();
				var ids = uniq(typed.map(function (t) { return t.id; }).filter(Boolean));
				var hits = it.truth.filter(function (id) { return ids.indexOf(id) >= 0; });
				var missed = it.truth.filter(function (id) { return ids.indexOf(id) < 0; });
				var wrong = typed.filter(function (t) { return !t.id || it.truth.indexOf(t.id) < 0; });
				it.truth.forEach(function (id) { grade(id, ids.indexOf(id) >= 0); });
				var ok = !missed.length && !wrong.length; if (ok) Q.score++;
				Q.log.push({ id: it.truth.join(', '), ok: ok });
				inp.disabled = true; this.disabled = true;
				var spans = it.ex.devices.map(function (x, n) { return { quote: x.quote, label: n + 1 }; });
				document.getElementById('pass').innerHTML = hl(it.ex.text, spans);
				fb.innerHTML = '<div class="feedback ' + (ok ? 'good' : 'bad') + '"><h4>' + hits.length + ' of ' + it.truth.length + ' found</h4>' +
					(hits.length ? '<p><b>Found:</b> ' + hits.map(devLink).join(', ') + '</p>' : '') +
					(missed.length ? '<p><b>Missed:</b> ' + missed.map(devLink).join(', ') + '</p>' : '') +
					(wrong.length ? '<p><b>Not in this passage' + (wrong.some(function (t) { return !t.id; }) ? ' or not recognised' : '') + ':</b> ' + wrong.map(function (t) { return esc(t.raw); }).join(', ') + '</p>' : '') +
					'<ol>' + it.ex.devices.map(function (x) { return '<li><b>' + devLink(x.id) + '</b>: ' + esc(x.why || '') + ' <i>Effect:</i> ' + esc(x.note) + '</li>'; }).join('') + '</ol></div>' + nextBtn();
				onNext();
			});
		}
	}

	function endQuiz() {
		sideStats();
		var s = stats();
		view.innerHTML = '<section><header class="main"><h1>Session done: ' + Q.score + ' / ' + Q.items.length + '</h1></header>' +
			'<p>Devices you missed will come back sooner; the ones you got right are spaced further apart. ' + s.due + ' still due today.</p>' +
			'<table class="alt"><thead><tr><th>Device</th><th>Result</th></tr></thead><tbody>' +
			Q.log.map(function (l) { return '<tr><td>' + l.id.split(', ').map(devLink).join(', ') + '</td><td>' + (l.ok ? '✓' : '✗') + '</td></tr>'; }).join('') + '</tbody></table>' +
			'<ul class="actions"><li><a href="#" id="again" class="button primary">Another round</a></li><li><a href="#quiz-' + (Q.mode === 'pairs' ? 'identify' : 'pairs') + '" class="button">Switch mode</a></li><li><a href="#progress" class="button">My progress</a></li></ul></section>';
		document.getElementById('again').addEventListener('click', function (ev) { ev.preventDefault(); quiz(Q.mode); });
	}

	// ---------- analyse ----------
	var CFG_DEFAULT = { endpoint: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat' };
	function cfg() { var c = store.get('ai', {}); return { endpoint: c.endpoint || CFG_DEFAULT.endpoint, model: c.model || CFG_DEFAULT.model, key: c.key || sessionKey || '' }; }
	var sessionKey = '';

	function buildPrompt(text, question) {
		var list = S.devices.map(function (d) { return '- ' + d.id + ': ' + d.term + '. ' + d.definition + ' Tell: ' + d.tell; }).join('\n');
		var sys = 'You help a grade 11 student prepare IB English A: Literature HL Paper 1. Identify literary devices in the passage.\n' +
			'Use ONLY these device ids (closed list):\n' + list + '\n\n' +
			'Rules:\n1. "quote" must be copied EXACTLY from the passage, character for character, 3 to 25 words.\n' +
			'2. Only report a device when you are confident. Fewer, correct findings are better.\n' +
			'3. "effect": one or two sentences in the style of IB criterion B: what the device does to meaning, tone or the reader' + (question ? ', linked to the guiding question' : '') + '.\n' +
			'4. Answer with JSON only: {"findings":[{"device":"<id>","quote":"<exact text>","effect":"<sentence>"}]}';
		var user = (question ? 'Guiding question: ' + question + '\n\n' : '') + 'Passage:\n"""\n' + text + '\n"""';
		return { sys: sys, user: user };
	}

	// Rule-based detection: reliable patterns, no AI needed.
	var STOP = 'the a an and or but of to in on at for with as is was it i he she we they you my his her their its that this be by from not no so'.split(' ');
	function rules(text) {
		var out = [];
		// Anaphora: consecutive lines (or clauses) starting with the same word(s).
		var lines = text.split('\n').filter(function (l) { return l.trim(); });
		var units = lines.length >= 3 ? lines : text.split(/(?<=[,;:.!?])\s+/);
		function firstWords(u, n) { return (u.trim().match(/^[\w'’-]+(\s+[\w'’-]+)*/) || [''])[0].split(/\s+/).slice(0, n).join(' '); }
		for (var i = 0; i < units.length - 1; i++) {
			var two = firstWords(units[i], 2), one = firstWords(units[i], 1);
			if (!one) continue;
			var n2 = firstWords(units[i + 1], 2), n1 = firstWords(units[i + 1], 1);
			var rep = two && two.toLowerCase() === n2.toLowerCase() ? two : (one.toLowerCase() === n1.toLowerCase() && STOP.indexOf(one.toLowerCase()) < 0 ? one : '');
			if (rep && !out.some(function (f) { return f.device === 'anaphora' && f.quote.toLowerCase() === rep.toLowerCase(); })) {
				out.push({ device: 'anaphora', quote: units[i].trim().slice(0, rep.length), effect: 'Repeated opening ("' + rep + '") across successive lines or clauses. Check: what does the insistence build?', src: 'rules' });
			}
		}
		// Alliteration: 3+ content words within 5 words sharing a first consonant letter.
		var re = /[A-Za-z][A-Za-z'’-]*/g, m, words = [];
		while ((m = re.exec(text))) words.push({ w: m[0], a: m.index, b: m.index + m[0].length });
		var used = -1;
		for (var j = 0; j < words.length; j++) {
			if (j <= used) continue;
			var w = words[j].w.toLowerCase(), c = w[0];
			if ('aeiou'.indexOf(c) >= 0 || STOP.indexOf(w) >= 0 || w.length < 3) continue;
			var group = [j];
			for (var k = j + 1; k < Math.min(words.length, j + 6); k++) { var v = words[k].w.toLowerCase(); if (v[0] === c && STOP.indexOf(v) < 0 && v.length >= 3) group.push(k); }
			if (group.length >= 3) {
				var last = group[group.length - 1];
				out.push({ device: 'alliteration', quote: text.slice(words[j].a, words[last].b), effect: 'Repeated "' + c + '" sound (detected by spelling: say it aloud to confirm). What mood or pace does the sound create?', src: 'rules' });
				used = last;
			}
		}
		return out;
	}

	function analyse() {
		var c = cfg(), draft = store.get('anaText', '');
		view.innerHTML = '<section><header class="main"><h1>Analyse a text</h1><p>Paste a passage from class. Spot the devices yourself first, then compare with the pattern finder and the AI. The AI can be wrong: every quote it gives is checked against your text, and anything not found word for word is thrown out.</p></header>' +
			'<details class="settings"' + (c.key ? '' : ' open') + '><summary><b>AI settings</b> ' + (c.key ? '(key saved in this browser)' : '(needs an API key)') + '</summary><div class="row gtr-uniform">' +
			'<div class="col-12"><label for="ai-key">API key (stored only in this browser, never sent anywhere except the AI provider)</label><input type="password" id="ai-key" value="' + esc(store.get('ai', {}).key || '') + '" placeholder="sk-…"></div>' +
			'<div class="col-6 col-12-small"><label for="ai-end">Endpoint (OpenAI-compatible)</label><input type="text" id="ai-end" value="' + esc(c.endpoint) + '"></div>' +
			'<div class="col-6 col-12-small"><label for="ai-model">Model</label><input type="text" id="ai-model" value="' + esc(c.model) + '"></div>' +
			'<div class="col-12"><input type="checkbox" id="ai-remember"' + (store.get('ai', {}).key ? ' checked' : '') + '><label for="ai-remember">Remember the key on this device</label> <button class="button small" id="ai-save">Save settings</button></div></div></details>' +
			'<div class="ana-grid"><div>' +
			'<label for="ana-q">Guiding question (optional, like Paper 1)</label><input type="text" id="ana-q" placeholder="How does the poet present loss?" value="' + esc(store.get('anaQ', '')) + '">' +
			'<label for="ana-text" style="margin-top:1em">Passage</label><textarea id="ana-text" rows="10" placeholder="Paste the poem or extract here…">' + esc(draft) + '</textarea>' +
			'<h4 style="margin-top:1.2em">Your turn first: which devices do you see?</h4><div class="checks" id="mine">' +
			S.devices.map(function (d) { return '<div><input type="checkbox" id="m-' + esc(d.id) + '" value="' + esc(d.id) + '"><label for="m-' + esc(d.id) + '">' + esc(d.term) + '</label></div>'; }).join('') + '</div>' +
			'<ul class="actions"><li><button class="button primary" id="run-ai">Ask the AI</button></li><li><button class="button" id="run-rules">Pattern finder (no AI)</button></li><li><button class="button" id="copy-prompt">Copy prompt for any chatbot</button></li></ul>' +
			'<details><summary>Paste an answer from another chatbot (JSON)</summary><textarea id="paste-json" rows="4" placeholder=\'{"findings":[…]}\'></textarea><ul class="actions"><li><button class="button small" id="use-json">Show it</button></li></ul></details>' +
			'<div id="ana-status"></div></div><div><h3>Findings</h3><blockquote class="passage" id="ana-pass"><span class="muted">The passage will appear here with highlights.</span></blockquote><ul class="findings" id="ana-list"></ul><div id="ana-compare"></div></div></div></section>';

		var ta = document.getElementById('ana-text'), qi = document.getElementById('ana-q'), status = document.getElementById('ana-status');
		ta.addEventListener('input', function () { store.set('anaText', ta.value); });
		qi.addEventListener('input', function () { store.set('anaQ', qi.value); });
		document.getElementById('ai-save').addEventListener('click', function () {
			var key = document.getElementById('ai-key').value.trim(), rem = document.getElementById('ai-remember').checked;
			sessionKey = key;
			store.set('ai', { endpoint: document.getElementById('ai-end').value.trim(), model: document.getElementById('ai-model').value.trim(), key: rem ? key : '' });
			status.innerHTML = '<p class="muted">Settings saved' + (rem ? '' : ' (key kept only until you close the tab)') + '.</p>';
		});
		document.getElementById('run-rules').addEventListener('click', function () { if (!ta.value.trim()) return need(); show(rules(ta.value), 0); });
		document.getElementById('copy-prompt').addEventListener('click', function () {
			if (!ta.value.trim()) return need();
			var p = buildPrompt(ta.value, qi.value.trim()), all = p.sys + '\n\n' + p.user;
			var done = function () { status.innerHTML = '<p>Prompt copied. Paste it into DeepSeek, ChatGPT or Claude, then paste the JSON answer below.</p>'; };
			try { navigator.clipboard.writeText(all).then(done, function () { status.innerHTML = '<pre class="prompt">' + esc(all) + '</pre>'; }); } catch (e) { status.innerHTML = '<pre class="prompt">' + esc(all) + '</pre>'; }
		});
		document.getElementById('use-json').addEventListener('click', function () {
			if (!ta.value.trim()) return need();
			try { var j = parseFindings(document.getElementById('paste-json').value); show(j, null); } catch (e) { status.innerHTML = '<p class="miss">Could not read that JSON: ' + esc(e.message) + '</p>'; }
		});
		document.getElementById('run-ai').addEventListener('click', function () {
			if (!ta.value.trim()) return need();
			var c = cfg(); c.key = document.getElementById('ai-key').value.trim() || c.key;
			if (!c.key) { status.innerHTML = '<p>Add an API key in AI settings first, or use “Copy prompt for any chatbot”.</p>'; document.querySelector('details.settings').open = true; return; }
			var p = buildPrompt(ta.value, qi.value.trim()), btn = this;
			btn.disabled = true; status.innerHTML = '<p class="muted">Asking ' + esc(c.model) + '…</p>';
			fetch(c.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key },
				body: JSON.stringify({ model: c.model, temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: p.sys }, { role: 'user', content: p.user }] }) })
				.then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error('HTTP ' + r.status + ': ' + t.slice(0, 200)); }); return r.json(); })
				.then(function (j) { var found = parseFindings(j.choices[0].message.content); show(found.concat(rules(ta.value)), null); })
				.catch(function (e) { status.innerHTML = '<p class="miss">The AI call failed: ' + esc(e.message) + '. You can still use “Copy prompt for any chatbot”.</p>'; })
				.then(function () { btn.disabled = false; });
		});
		function need() { status.innerHTML = '<p>Paste a passage first.</p>'; }

		function parseFindings(raw) {
			var s = String(raw).trim().replace(/^```(?:json)?/, '').replace(/```$/, '');
			var j = JSON.parse(s), arr = Array.isArray(j) ? j : j.findings || [];
			return arr.map(function (f) { return { device: String(f.device || ''), quote: String(f.quote || ''), effect: String(f.effect || ''), src: 'AI' }; });
		}

		function show(found) {
			var text = ta.value, kept = [], dropped = 0;
			found.forEach(function (f) {
				if (!S.byId[f.device] || !f.quote || text.indexOf(f.quote) < 0) { dropped++; return; }
				if (kept.some(function (k) { return k.device === f.device && k.quote === f.quote; })) return;
				kept.push(f);
			});
			kept.sort(function (a, b) { return text.indexOf(a.quote) - text.indexOf(b.quote); });
			var pass = document.getElementById('ana-pass');
			pass.innerHTML = hl(text, kept.map(function (f, n) { return { quote: f.quote, label: n + 1 }; }));
			document.getElementById('ana-list').innerHTML = kept.map(function (f, n) {
				return '<li data-q="' + esc(f.quote) + '"><span class="src">' + (f.src === 'rules' ? 'pattern finder' : 'AI') + '</span><b>' + (n + 1) + '. ' + devLink(f.device) + '</b><br><q>' + esc(f.quote) + '</q><br><span class="small">' + esc(f.effect) + '</span></li>';
			}).join('') || '<li class="muted">Nothing found.</li>';
			document.getElementById('ana-list').querySelectorAll('li[data-q]').forEach(function (li) {
				li.addEventListener('click', function () { pass.innerHTML = hl(text, [{ quote: li.getAttribute('data-q'), cls: 'on' }]); });
			});
			status.innerHTML = dropped ? '<p class="muted small">' + dropped + ' suggestion' + (dropped > 1 ? 's' : '') + ' removed: quote not found word for word, or device not in the list.</p>' : '';
			var mine = [].map.call(document.querySelectorAll('#mine input:checked'), function (x) { return x.value; });
			if (mine.length) {
				var theirs = uniq(kept.map(function (f) { return f.device; }));
				var both = mine.filter(function (id) { return theirs.indexOf(id) >= 0; }), onlyMe = mine.filter(function (id) { return theirs.indexOf(id) < 0; }), missed = theirs.filter(function (id) { return mine.indexOf(id) < 0; });
				document.getElementById('ana-compare').innerHTML = '<div class="feedback"><h4>You vs the reader</h4><p><b>Both found:</b> ' + (both.map(devLink).join(', ') || '—') + '<br><b>Only you:</b> ' + (onlyMe.map(devLink).join(', ') || '—') + ' <span class="small muted">(you may be right: check with your teacher)</span><br><b>You missed:</b> ' + (missed.map(devLink).join(', ') || '—') + '</p></div>';
			}
		}
	}

	// ---------- progress & about ----------
	function progress() {
		var all = srsAll(), s = stats();
		view.innerHTML = '<section><header class="main"><h1>My progress</h1><p>' + s.seen + ' of ' + s.total + ' devices practised · ' + s.mastered + ' mastered · ' + s.due + ' due today. Saved in this browser only.</p></header>' +
			'<div class="table-wrapper"><table class="alt prog"><thead><tr><th>Device</th><th>Level</th><th>Right</th><th>Next review</th></tr></thead><tbody>' +
			S.devices.slice().sort(function (a, b) { var x = all[a.id], y = all[b.id]; return (x ? x.due : 9e15) - (y ? y.due : 9e15); }).map(function (d) {
				var c = all[d.id];
				return '<tr><td>' + devLink(d.id) + '</td><td><span class="level"><i style="width:' + (c ? c.box * 20 : 0) + '%"></i></span></td><td>' + (c ? c.right + ' / ' + c.seen : '—') + '</td><td>' + (c ? (c.due <= today() ? '<b>today</b>' : fmtDate(c.due)) : 'new') + '</td></tr>';
			}).join('') + '</tbody></table></div>' +
			'<h3>Keep a copy</h3><p>Progress lives in this browser. Copy it to move it to another device.</p><ul class="actions"><li><button class="button" id="exp">Copy my progress</button></li><li><button class="button" id="imp">Load progress</button></li><li><button class="button" id="rst">Reset</button></li></ul>' +
			'<textarea id="io" rows="3" placeholder="Paste copied progress here, then press Load progress"></textarea><p id="io-msg" class="small muted"></p></section>';
		var io = document.getElementById('io'), msg = document.getElementById('io-msg');
		document.getElementById('exp').addEventListener('click', function () { var s = JSON.stringify(srsAll()); io.value = s; try { navigator.clipboard.writeText(s).then(function () { msg.textContent = 'Copied.'; }, function () { msg.textContent = 'Select the text above and copy it.'; }); } catch (e) { msg.textContent = 'Select the text above and copy it.'; } });
		document.getElementById('imp').addEventListener('click', function () { try { var j = JSON.parse(io.value); if (typeof j !== 'object' || Array.isArray(j)) throw new Error('not a progress object'); store.set('srs', j); progress(); sideStats(); } catch (e) { msg.textContent = 'Could not load: ' + e.message; } });
		var armed = false;
		document.getElementById('rst').addEventListener('click', function () { if (!armed) { armed = true; this.textContent = 'Click again to erase'; return; } store.del('srs'); progress(); sideStats(); });
	}

	function about() {
		view.innerHTML = '<section><header class="main"><h1>About this site</h1></header>' +
			'<p>Made for one IB student preparing English A: Literature HL (final exams May 2028). The IB publishes no official list of devices; the list here is the standard toolkit teachers and examiners expect. Examiners reward explaining the <b>effect</b> of an authorial choice (criterion B) far more than naming it, so every example ends with its effect.</p>' +
			'<h3>How the practice works</h3><ul><li><b>Testing beats rereading.</b> Each quiz makes you recall, not just recognise.</li><li><b>Mixed, not grouped.</b> Sessions mix devices from different families, which helps tell similar ones apart.</li><li><b>Spaced.</b> Each device has a level from 0 to 5. A right answer moves it up and pushes the next review further away (1, 3, 7, 16, 35 days); a mistake brings it back.</li></ul>' +
			'<h3>Texts and rights</h3><p>Examples come from public-domain works, mostly via <a href="https://www.gutenberg.org" target="_blank" rel="noopener">Project Gutenberg</a>. Modern song lyrics and modern novels are under copyright: only a line is quoted, for analysis, with a link to the official source. Extracts marked <span class="badge warn">to check</span> have not yet been compared word for word with the source.</p>' +
			'<h3>Credits</h3><p>Design: <a href="https://html5up.net/editorial" target="_blank" rel="noopener">Editorial by HTML5 UP</a>, licensed <a href="https://html5up.net/license" target="_blank" rel="noopener">CC BY 3.0</a>. Icons: Font Awesome. All content is stored as JSON in the <code>data/</code> folder.</p></section>';
	}

	// ---------- shared API for other modules (exam.js) ----------
	var EXTRA = [];
	window.LD = { S: S, esc: esc, hl: hl, store: store, uniq: uniq, devLink: devLink, matchDevice: matchDevice, cfg: function () { return cfg(); },
		addRoute: function (re, fn) { EXTRA.push([re, fn]); }, view: view };

	// ---------- router ----------
	function route() {
		var h = location.hash.replace(/^#/, '') || 'home';
		var m;
		if (h === 'home') home();
		else if (h === 'dictionary') { S.genre = ''; dictionary(); }
		else if ((m = h.match(/^genre-([a-z]+)$/))) { S.genre = S.genreById[m[1]] ? m[1] : ''; dictionary(); }
		else if ((m = h.match(/^device-([a-z0-9-]+)$/))) device(m[1]);
		else if ((m = h.match(/^quiz-(identify|find|all|pairs)$/))) quiz(m[1]);
		else if (h === 'analyse') analyse();
		else if (h === 'progress') progress();
		else if (h === 'about') about();
		else {
			var hit = EXTRA.filter(function (r) { return r[0].test(h); })[0];
			if (hit) hit[1](h.match(hit[0])); else home();
		}
		sideStats();
		window.scrollTo(0, 0);
	}

	function init(dev, ex, au, exams, ctx) {
		S.devices = dev.devices; S.families = dev.families; S.genres = dev.genres; S.examples = ex.examples; S.authors = au;
		S.exams = exams.passages; S.contexts = ctx.entries;
		var dl = document.createElement('datalist'); dl.id = 'dev-list';
		dl.innerHTML = S.devices.map(function (d) { return '<option value="' + esc(d.term) + '">'; }).join('') + S.devices.map(function (d) { return '<option value="' + esc(d.fr.split(/[(,]/)[0].trim()) + '">'; }).join('');
		document.body.appendChild(dl);
		S.devices.forEach(function (d) { S.byId[d.id] = d; });
		S.families.forEach(function (f) { S.famById[f.id] = f; });
		S.genres.forEach(function (g) { S.genreById[g.id] = g; });
		var qin = document.getElementById('query');
		document.getElementById('search-form').addEventListener('submit', function (ev) { ev.preventDefault(); });
		qin.addEventListener('input', function () { S.query = qin.value; S.genre = ''; S.family = ''; if (location.hash !== '#dictionary') location.hash = 'dictionary'; else dictionary(); });
		window.addEventListener('hashchange', route);
		route();
	}

	function getJSON(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ': HTTP ' + r.status); return r.json(); }); }
	Promise.all([getJSON('data/devices.json'), getJSON('data/examples.json'), getJSON('data/authors.json'), getJSON('data/exams.json'), getJSON('data/contexts.json')])
		.then(function (r) { init(r[0], r[1], r[2], r[3], r[4]); })
		.catch(function (e) { view.innerHTML = '<section><h2>Could not load the data</h2><p>' + esc(e.message) + '</p><p class="muted">If you opened index.html straight from your disk, run a small local server instead (for example <code>python3 -m http.server</code>).</p></section>'; });
})();
