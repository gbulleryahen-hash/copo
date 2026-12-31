// relief3.js — 1.804 : outils de relief venus d'ArtCAM : coller le long d'une courbe, draper sur les reliefs dessous, tissage, compression en bas-relief.
// Chaque outil calcule une grille de hauteurs (mm) et crée une image de relief (kind 'fused') ; le relief d'origine est masqué (Ctrl+Z annule).
'use strict';

// lecture bilinéaire d'une grille composée (reliefCompose : H en mm, M masque, lignes de bas en haut) ; NaN hors du relief
function r3At(R) { return (x, y) => { const i = (x - R.ox) / R.cx - 0.5, j = (y - R.oy) / R.cy - 0.5, i0 = Math.floor(i), j0 = Math.floor(j);
  if (i0 < -1 || j0 < -1 || i0 > R.nx - 1 || j0 > R.ny - 1) return NaN; const u = i - i0, v = j - j0; let s = 0, w = 0;
  for (const [di, dj, k] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) { const a = i0 + di, b = j0 + dj; if (a < 0 || b < 0 || a >= R.nx || b >= R.ny) continue; const q = b * R.nx + a; if (!R.M[q] || k <= 0) continue; s += R.H[q] * k; w += k; }
  return w > 0.25 ? s / w : NaN; }; }
// crée l'image de relief à partir d'une grille locale (H en mm, NaN = vide, ligne 0 en haut), centrée en (x, y), tournée de rot
function r3Item(src, name, H, nx, ny, x, y, w, h, rot, opt = {}) {
  let lo = Infinity, hi = -Infinity; for (let q = 0; q < H.length; q++) { const v = H[q]; if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; } } if (!isFinite(lo)) return null; if (!(hi > lo)) lo = hi - 0.05;
  const rg = hi - lo, d = new Uint16Array(nx * ny); for (let q = 0; q < H.length; q++) { const v = H[q]; if (v === v) d[q] = 1 + Math.round((v - lo) / rg * 65534); }
  const id = 'r' + Math.random().toString(36).slice(2, 9); relStore(id, { nx, ny, d });
  const nw = { kind: 'fused', name, x, y, w, h, rot: rot || 0, zH: +rg.toFixed(4), top: opt.top0 ? 0 : +(-hi).toFixed(4), z0: 0, invert: false, smooth: 0, mode: opt.mode || (src && src.mode !== 'blend' ? src.mode : 'add') || 'add', visible: true, face: src ? relFace(src) : (S.ui.faceView === '2' ? 2 : 1), id, ...(opt.extra || {}) };
  if (opt.base != null) nw.base = opt.base;
  const A = S.relief.items, at = src ? A.indexOf(src) : -1; if (at >= 0) A.splice(at + 1, 0, nw); else A.push(nw);
  if (src && opt.hideSrc !== false) src.visible = false; return nw; }
function r3Poly(sh) { const P = (sh.pts || []).map(p => [p[0], p[1]]); if (sh.closed && P.length > 2) P.push(P[0].slice()); const o = [P[0]]; for (let k = 1; k < P.length; k++) if (Math.hypot(P[k][0] - o[o.length - 1][0], P[k][1] - o[o.length - 1][1]) > 1e-6) o.push(P[k]); return o; }
function r3Num(id, def) { const e = $(id); const x = e ? parseFloat(String(e.value).replace(',', '.')) : NaN; return isFinite(x) ? x : def; }

// ---------- 1. coller le long d'une courbe (ArtCAM « Paste along curve ») ----------
var CRV = null; // { id, pts }
function crvStart() { const it = relCur(); if (!it) return toast(tr('Sélectionnez d’abord un relief.')); if (!relGrid[it.id]) return toast(tr('Relief encore en chargement.')); if (relTwo(it) || it.twin) return toast(tr('Pas possible sur un modèle double face.'));
  CRV = { id: it.id, pts: null }; relPickStart('crv'); }
function crvPicked(sh) { if (!CRV) return; if (sh.closed && !(S.ui.crvAllowClosed)) { /* fermé : on part du premier point, on fait le tour */ }
  CRV.pts = r3Poly(sh); crvOpen(); }
function crvOpen() { const W = $('#crvWin'); if (!W._b) { W._b = 1; $('#crvMode').onclick = e => { const b = e.target.closest('[data-m]'); if (b) { S.ui.crvMode = b.dataset.m; crvUi(); } }; $('#crvOk').onclick = crvApply; $('#crvNo').onclick = $('#crvX').onclick = () => { CRV = null; fwClose('crvWin'); }; $('#crvRepick').onclick = () => { fwClose('crvWin'); relPickStart('crv'); }; }
  fwOpen('crvWin'); crvUi(); }
function crvUi() { const m = S.ui.crvMode || 'rep'; $$('#crvMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('#crvNRow').hidden = m !== 'rep';
  const it = CRV && S.relief.items.find(i => i.id === CRV.id); let L = 0; if (CRV && CRV.pts) for (let k = 1; k < CRV.pts.length; k++) L += Math.hypot(CRV.pts[k][0] - CRV.pts[k - 1][0], CRV.pts[k][1] - CRV.pts[k - 1][1]);
  $('#crvInfo').textContent = it && L ? trf('Courbe de {l} mm, relief de {w} × {h} mm.', { l: fr(L, 1), w: fr(it.w, 1), h: fr(it.h, 1) }) : ''; }
function crvApply() { if (!CRV || !CRV.pts) return; const it = S.relief.items.find(i => i.id === CRV.id); if (!it) return; const R = relFuseR([it]); if (!R) return toast(tr('Ce relief n’a pas d’emprise sur le brut.'));
  const m = S.ui.crvMode || 'rep', P = CRV.pts, nS = P.length - 1, cum = [0]; for (let k = 1; k <= nS; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const L = cum[nS]; if (!(L > 0)) return;
  const flip = $('#crvFlip').checked, off = r3Num('#crvOff', 0), prop = $('#crvProp').checked, w = it.w, h0 = it.h;
  let nRep = 1, kU = 1; if (m === 'rep') { const n = Math.round(r3Num('#crvN', 0)); nRep = n > 0 ? n : Math.max(1, Math.round(L / w)); kU = L / nRep / w; } else if (m === 'fit') kU = L / w;
  const kV = prop && m !== 'keep' ? kU : 1, h = h0 * kV, half = h / 2, Rr = half + Math.abs(off) + 1e-6;
  const rot = (it.rot || 0) * Math.PI / 180, ex = [Math.cos(rot), Math.sin(rot)], ey = [-Math.sin(rot), Math.cos(rot)], at = r3At(R);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } x0 -= Rr; y0 -= Rr; x1 += Rr; y1 += Rr;
  const srcCell = Math.max(0.02, Math.min(R.cx, R.cy) * Math.min(1, Math.max(kU, 0.5))), cell = Math.max(srcCell, Math.max(x1 - x0, y1 - y0) / 2000), nx = Math.max(2, Math.ceil((x1 - x0) / cell)), ny = Math.max(2, Math.ceil((y1 - y0) / cell));
  const H = new Float32Array(nx * ny).fill(NaN), B = new Float32Array(nx * ny).fill(Infinity);
  for (let k = 0; k < nS; k++) { const A = P[k], C = P[k + 1], dx = C[0] - A[0], dy = C[1] - A[1], l = Math.hypot(dx, dy); if (l < 1e-9) continue; const t = [dx / l, dy / l], n = [-t[1], t[0]];
    const bx0 = Math.min(A[0], C[0]) - Rr, bx1 = Math.max(A[0], C[0]) + Rr, by0 = Math.min(A[1], C[1]) - Rr, by1 = Math.max(A[1], C[1]) + Rr;
    const i0 = Math.max(0, Math.floor((bx0 - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((bx1 - x0) / cell)), j0 = Math.max(0, Math.floor((y1 - by1) / cell)), j1 = Math.min(ny - 1, Math.ceil((y1 - by0) / cell));
    for (let j = j0; j <= j1; j++) { const py = y1 - (j + 0.5) * cell; for (let i = i0; i <= i1; i++) { const px = x0 + (i + 0.5) * cell, rx = px - A[0], ry = py - A[1]; let tt = (rx * t[0] + ry * t[1]) / l;
        if (tt < 0) { if (k === 0) continue; tt = 0; } else if (tt > 1) { if (k === nS - 1) continue; tt = 1; }
        const qx = A[0] + dx * tt, qy = A[1] + dy * tt, dist = Math.hypot(px - qx, py - qy), sd = ((px - qx) * n[0] + (py - qy) * n[1]) >= 0 ? dist : -dist, q = j * nx + i; if (dist >= B[q] || dist > Rr) continue;
        let v = sd - off; if (flip) v = -v; if (Math.abs(v) > half) continue; const s = cum[k] + tt * l; let u;
        if (m === 'keep') { if (s > w) continue; u = -w / 2 + s; } else if (m === 'fit') u = -w / 2 + s / L * w; else { const seg = L / nRep, kk = Math.min(nRep - 1, Math.floor(s / seg)); u = -w / 2 + (s - kk * seg) / seg * w; }
        const vv = v / kV, z = at(it.x + u * ex[0] + vv * ey[0], it.y + u * ex[1] + vv * ey[1]); B[q] = dist; H[q] = z; } } }
  const nw = r3Item(it, it.name + ' ' + tr('(courbe)'), H, nx, ny, (x0 + x0 + nx * cell) / 2, (y1 + y1 - ny * cell) / 2, nx * cell, ny * cell, 0); CRV = null; fwClose('crvWin');
  if (!nw) return toast(tr('Rien à coller : la courbe ne passe pas par le relief.')); relDone(m === 'rep' ? trf('Relief collé {n} fois le long de la courbe (l’original est masqué ; Ctrl+Z annule).', { n: nRep }) : tr('Relief collé le long de la courbe (l’original est masqué ; Ctrl+Z annule).'), [nw.id]); }

// ---------- 2. draper sur les reliefs dessous (ArtCAM « Paste wrapped ») : le motif est mesuré le long de la surface, sans s'étirer sur les pentes ----------
function drapeApply() { const it = relCur(); if (!it) return toast(tr('Sélectionnez d’abord un relief.')); if (!relGrid[it.id]) return toast(tr('Relief encore en chargement.')); if (relTwo(it) || it.twin) return toast(tr('Pas possible sur un modèle double face.'));
  const f = relFace(it), others = S.relief.items.filter(i => i.id !== it.id && i.visible && relGrid[i.id] && relFace(i) === f); if (!others.length) return toast(tr('Rien dessous : posez d’abord le motif sur un autre relief.'));
  const Rb = relWith(f, false, () => relOnly(i => others.includes(i), () => reliefCompose(ww => Math.max(0.05, Math.max(ww, 1) / 1023), true, others.map(i => i.id), false, true))), Rs = relFuseR([it]); if (!Rb || !Rs) return toast(tr('Ce relief n’a pas d’emprise sur le brut.'));
  const base = r3At(Rb), src = r3At(Rs), g = relGrid[it.id], nx = Math.max(2, Math.min(1023, g.nx)), ny = Math.max(2, Math.min(1023, g.ny)), w = it.w, h = it.h, cu = w / nx, cv = h / ny;
  const rot = (it.rot || 0) * Math.PI / 180, ex = [Math.cos(rot), Math.sin(rot)], ey = [-Math.sin(rot), Math.cos(rot)], W = (a, b) => [it.x + a * ex[0] + b * ey[0], it.y + a * ex[1] + b * ey[1]];
  const Hb = new Float32Array(nx * ny); let lo = Infinity; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = -w / 2 + (i + 0.5) * cu, b = h / 2 - (j + 0.5) * cv, p = W(a, b), z = base(p[0], p[1]); Hb[j * nx + i] = z; if (z === z && z < lo) lo = z; }
  for (let q = 0; q < Hb.length; q++) if (Hb[q] !== Hb[q]) Hb[q] = isFinite(lo) ? lo : 0;
  const ic = Math.floor(nx / 2), jc = Math.floor(ny / 2), U = new Float32Array(nx * ny), V = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) { const r = j * nx; U[r + ic] = -w / 2 + (ic + 0.5) * cu; for (let i = ic + 1; i < nx; i++) U[r + i] = U[r + i - 1] + Math.hypot(cu, Hb[r + i] - Hb[r + i - 1]); for (let i = ic - 1; i >= 0; i--) U[r + i] = U[r + i + 1] - Math.hypot(cu, Hb[r + i + 1] - Hb[r + i]); }
  for (let i = 0; i < nx; i++) { V[jc * nx + i] = h / 2 - (jc + 0.5) * cv; for (let j = jc + 1; j < ny; j++) V[j * nx + i] = V[(j - 1) * nx + i] - Math.hypot(cv, Hb[j * nx + i] - Hb[(j - 1) * nx + i]); for (let j = jc - 1; j >= 0; j--) V[j * nx + i] = V[(j + 1) * nx + i] + Math.hypot(cv, Hb[(j + 1) * nx + i] - Hb[j * nx + i]); }
  const H = new Float32Array(nx * ny).fill(NaN); for (let q = 0; q < H.length; q++) { const a = U[q], b = V[q]; if (Math.abs(a) > w / 2 || Math.abs(b) > h / 2) continue; const p = W(a, b), z = src(p[0], p[1]); if (z === z) H[q] = z; }
  const nw = r3Item(it, it.name + ' ' + tr('(drapé)'), H, nx, ny, it.x, it.y, w, h, it.rot || 0, { mode: 'add' }); if (!nw) return toast(tr('Rien à draper.'));
  relDone(tr('Relief drapé : mesuré le long de la surface dessous, il ne s’étire plus sur les pentes (mode Ajouter ; l’original est masqué ; Ctrl+Z annule).'), [nw.id]); }

// ---------- 3. tissage (ArtCAM « Weave Wizard ») : des brins qui passent dessus, dessous, en alternance aux croisements ----------
function wvOpen() { const ss = (typeof selShapes === 'function' ? selShapes() : []).filter(s => s.pts && s.pts.length > 1); if (!ss.length) return toast(tr('Sélectionnez d’abord les vecteurs des brins (lignes ou courbes qui se croisent).'));
  const W = $('#wvWin'); if (!W._b) { W._b = 1; $('#wvOk').onclick = wvApply; $('#wvNo').onclick = $('#wvX').onclick = () => fwClose('wvWin'); } fwOpen('wvWin'); $('#wvInfo').textContent = trf('{n} brin(s) sélectionné(s).', { n: ss.length }); }
function wvApply() { const ss = selShapes().filter(s => s.pts && s.pts.length > 1); if (!ss.length) return; const Wd = Math.max(0.2, r3Num('#wvW', 6)), Hs = Math.max(0.05, r3Num('#wvH', 3)), Dp = Math.max(0, Math.min(Hs, r3Num('#wvD', Hs * 0.6))), prof = $('#wvProf').value, gap = Math.max(0, r3Num('#wvGap', 0.5));
  const S0 = ss.map(s => { const P = r3Poly(s), cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); return { P, cum, X: [] }; });
  // croisements (y compris un brin avec lui-même), triés le long de chaque brin
  const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? [t, u] : null; };
  const XS = []; for (let A = 0; A < S0.length; A++) for (let B = A; B < S0.length; B++) { const pa = S0[A].P, pb = S0[B].P; for (let i = 1; i < pa.length; i++) for (let k = (A === B ? i + 2 : 1); k < pb.length; k++) { if (A === B && i === 1 && k === pb.length - 1 && Math.hypot(pa[0][0] - pb[pb.length - 1][0], pa[0][1] - pb[pb.length - 1][1]) < 1e-6) continue; const r = segX(pa[i - 1], pa[i], pb[k - 1], pb[k]); if (!r) continue;
    const sa = S0[A].cum[i - 1] + r[0] * (S0[A].cum[i] - S0[A].cum[i - 1]), sb = S0[B].cum[k - 1] + r[1] * (S0[B].cum[k] - S0[B].cum[k - 1]), x = { over: null }; XS.push(x); S0[A].X.push({ s: sa, x, a: true }); S0[B].X.push({ s: sb, x, a: false }); } }
  // dessus / dessous en alternance le long de chaque brin ; un croisement déjà fixé par un autre brin donne la suite
  for (const st of S0) { st.X.sort((p, q) => p.s - q.s); let next = true; for (const c of st.X) { const mine = c.x.over === null ? next : (c.x.over === (c.a ? 'a' : 'b')); if (c.x.over === null) c.x.over = mine ? (c.a ? 'a' : 'b') : (c.a ? 'b' : 'a'); c.up = mine; next = !mine; } }
  // hauteur du milieu du brin le long de s : plongée douce sous les croisements où il passe dessous
  const Lr = Wd * 1.6, bump = t => t >= 1 ? 0 : (1 + Math.cos(Math.PI * t)) / 2, zc = (st, s) => { let z = Hs; for (const c of st.X) if (!c.up) { const t = Math.abs(s - c.s) / Lr; if (t < 1) z = Math.min(z, Hs - Dp * bump(t)); } return z; };
  const half = Wd / 2, prof01 = d => { const t = Math.min(1, Math.abs(d) / half); return prof === 'flat' ? (t < 0.7 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2))) : Math.sqrt(Math.max(0, 1 - t * t)); };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const st of S0) for (const p of st.P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } x0 -= half + 1; y0 -= half + 1; x1 += half + 1; y1 += half + 1;
  const cell = Math.max(0.03, Math.min(Wd / 24, Math.max(x1 - x0, y1 - y0) / 1600)), nx = Math.max(2, Math.ceil((x1 - x0) / cell)), ny = Math.max(2, Math.ceil((y1 - y0) / cell)), H = new Float32Array(nx * ny).fill(NaN), OWN = new Int16Array(nx * ny).fill(-1), Bd = new Float32Array(nx * ny).fill(Infinity);
  S0.forEach((st, si) => { const P = st.P; for (let k = 1; k < P.length; k++) { const A = P[k - 1], C = P[k], dx = C[0] - A[0], dy = C[1] - A[1], l = Math.hypot(dx, dy); if (l < 1e-9) continue;
    const i0 = Math.max(0, Math.floor((Math.min(A[0], C[0]) - half - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((Math.max(A[0], C[0]) + half - x0) / cell)), j0 = Math.max(0, Math.floor((y1 - Math.max(A[1], C[1]) - half) / cell)), j1 = Math.min(ny - 1, Math.ceil((y1 - Math.min(A[1], C[1]) + half) / cell));
    for (let j = j0; j <= j1; j++) { const py = y1 - (j + 0.5) * cell; for (let i = i0; i <= i1; i++) { const px = x0 + (i + 0.5) * cell, tt = Math.max(0, Math.min(1, ((px - A[0]) * dx + (py - A[1]) * dy) / (l * l))), d = Math.hypot(px - A[0] - dx * tt, py - A[1] - dy * tt); if (d > half) continue;
        const s = st.cum[k - 1] + tt * l, z = zc(st, s) * prof01(d), q = j * nx + i; if (OWN[q] === si) { if (d < Bd[q]) { Bd[q] = d; H[q] = Math.max(H[q], z); } continue; }
        if (!(H[q] === H[q]) || z > H[q]) { /* au croisement : le brin du dessus gagne ; celui du dessous s'arrête à « gap » de son bord */ if (H[q] === H[q] && OWN[q] >= 0 && gap > 0) { /* rien : l'écart est fait plus bas */ } H[q] = z; OWN[q] = si; Bd[q] = d; } } } } });
  // écart entre le brin du dessus et celui du dessous (comme les fentes du vrai tissage)
  if (gap > 0) { const r = Math.ceil(gap / cell), H2 = H.slice(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, o = OWN[q]; if (o < 0) continue; let cut = false;
      for (let dj = -r; dj <= r && !cut; dj++) for (let di = -r; di <= r; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny || di * di + dj * dj > r * r) continue; const p = b * nx + a; if (OWN[p] >= 0 && OWN[p] !== o && H[p] > H[q] + Hs * 0.15) { cut = true; break; } }
      if (cut) H2[q] = NaN; } H.set(H2); }
  const nw = r3Item(null, tr('Tissage'), H, nx, ny, (x0 + x0 + nx * cell) / 2, (y1 + y1 - ny * cell) / 2, nx * cell, ny * cell, 0, { mode: 'add', top0: true }); fwClose('wvWin');
  if (!nw) return toast(tr('Rien à tisser.')); relDone(trf('Tissage créé : {n} brin(s), {x} croisement(s) (Ctrl+Z annule).', { n: S0.length, x: XS.length }), [nw.id]); }

// ---------- 4. compression en bas-relief (ArtCAM « Emboss ») : les pentes fortes sont écrasées, les détails gardés, puis la surface est reconstruite (équation de Poisson) ----------
function brOpen() { const it = relCur(); if (!it) return toast(tr('Sélectionnez d’abord un relief (un modèle 3D importé, par exemple).')); if (!relGrid[it.id]) return toast(tr('Relief encore en chargement.')); if (relTwo(it) || it.twin) return toast(tr('Pas possible sur un modèle double face.'));
  const W = $('#brWin'); if (!W._b) { W._b = 1; $('#brOk').onclick = brApply; $('#brNo').onclick = $('#brX').onclick = () => fwClose('brWin'); } fwOpen('brWin'); $('#brInfo').textContent = trf('Relief « {n} » : {z} mm de haut aujourd’hui.', { n: it.name, z: fr(+it.zH || 0, 2) }); }
function brCompute(R, o) {
  const N0 = R.nx * R.ny, sc = Math.max(1, Math.ceil(Math.max(R.nx, R.ny) / (o.res || 700))), nx = Math.ceil(R.nx / sc), ny = Math.ceil(R.ny / sc), n = nx * ny, Hh = new Float32Array(n), M = new Uint8Array(n), cx = R.cx * sc, cy = R.cy * sc;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, c = 0; for (let b = j * sc; b < Math.min(R.ny, (j + 1) * sc); b++) for (let a = i * sc; a < Math.min(R.nx, (i + 1) * sc); a++) { const q = b * R.nx + a; if (R.M[q]) { s += R.H[q]; c++; } } if (c * 2 >= sc * sc) { M[j * nx + i] = 1; Hh[j * nx + i] = s / c; } }
  // pentes (mm/mm) ; les sauts (bord d'un objet devant un autre) sont coupés ; puis compression logarithmique
  const a = Math.max(0.01, o.comp), T = o.jump, f = g => { const m = Math.abs(g); if (m > T) return 0; return Math.sign(g) * Math.log(1 + a * m) / a; };
  const GX = new Float32Array(n), GY = new Float32Array(n);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!M[q]) continue; if (i + 1 < nx && M[q + 1]) GX[q] = f((Hh[q + 1] - Hh[q]) / cx); if (j + 1 < ny && M[q + nx]) GY[q] = f((Hh[q + nx] - Hh[q]) / cy); }
  // divergence, puis Laplacien Z = div sur le relief (bords libres), par gradient conjugué préconditionné
  const b = new Float64Array(n); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!M[q]) continue; let d = 0; if (i + 1 < nx && M[q + 1]) d += GX[q] * cx; if (i > 0 && M[q - 1]) d -= GX[q - 1] * cx; if (j + 1 < ny && M[q + nx]) d += GY[q] * cy; if (j > 0 && M[q - nx]) d -= GY[q - nx] * cy; b[q] = -d; }
  const deg = new Float64Array(n); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!M[q]) continue; deg[q] = (i + 1 < nx && M[q + 1] ? 1 : 0) + (i > 0 && M[q - 1] ? 1 : 0) + (j + 1 < ny && M[q + nx] ? 1 : 0) + (j > 0 && M[q - nx] ? 1 : 0) + 1e-4; }
  const A = (x, y) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!M[q]) { y[q] = 0; continue; } let s = deg[q] * x[q]; if (i + 1 < nx && M[q + 1]) s -= x[q + 1]; if (i > 0 && M[q - 1]) s -= x[q - 1]; if (j + 1 < ny && M[q + nx]) s -= x[q + nx]; if (j > 0 && M[q - nx]) s -= x[q - nx]; y[q] = s; } };
  const x = new Float64Array(n), r = Float64Array.from(b), z = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n); for (let q = 0; q < n; q++) z[q] = M[q] ? r[q] / deg[q] : 0; p.set(z); let rz = 0; for (let q = 0; q < n; q++) rz += r[q] * z[q];
  const it0 = Math.min(o.iters || 900, 4 * Math.max(nx, ny)); for (let k = 0; k < it0 && rz > 1e-14; k++) { A(p, Ap); let pAp = 0; for (let q = 0; q < n; q++) pAp += p[q] * Ap[q]; if (!(pAp > 0)) break; const al = rz / pAp; let rz2 = 0; for (let q = 0; q < n; q++) { x[q] += al * p[q]; r[q] -= al * Ap[q]; z[q] = M[q] ? r[q] / deg[q] : 0; rz2 += r[q] * z[q]; } const be = rz2 / rz; rz = rz2; for (let q = 0; q < n; q++) p[q] = z[q] + be * p[q]; }
  // détails accentués (différence avec une version floutée), mise à la profondeur voulue
  if (o.detail > 0) { const bl = Float64Array.from(x); for (let pass = 0; pass < 3; pass++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!M[q]) continue; let s = bl[q] * 2, c = 2; for (const e of [q - 1, q + 1, q - nx, q + nx]) if (e >= 0 && e < n && M[e] && Math.abs((e % nx) - i) <= 1) { s += bl[e]; c++; } bl[q] = s / c; } for (let q = 0; q < n; q++) if (M[q]) x[q] += (x[q] - bl[q]) * o.detail; }
  let lo = Infinity, hi = -Infinity; for (let q = 0; q < n; q++) if (M[q]) { lo = Math.min(lo, x[q]); hi = Math.max(hi, x[q]); } const k = hi > lo ? o.depth / (hi - lo) : 0;
  const H = new Float32Array(n).fill(NaN); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (M[q]) H[(ny - 1 - j) * nx + i] = (x[q] - lo) * k; }
  return { H, nx, ny, w: nx * cx, h: ny * cy, cx0: R.ox + nx * cx / 2, cy0: R.oy + ny * cy / 2 }; }
function brApply() { const it = relCur(); if (!it) return; const R = relFuseR([it]); if (!R) return toast(tr('Ce relief n’a pas d’emprise sur le brut.'));
  const o = { depth: Math.max(0.1, r3Num('#brDepth', 5)), comp: Math.max(0.1, r3Num('#brComp', 10)), jump: Math.max(0.05, r3Num('#brJump', 2)), detail: Math.max(0, r3Num('#brDet', 0.5)) };
  const t0 = performance.now(), C = brCompute(R, o); const nw = r3Item(it, it.name + ' ' + tr('(bas-relief)'), C.H, C.nx, C.ny, C.cx0, C.cy0, C.w, C.h, 0, { top0: true }); fwClose('brWin');
  if (!nw) return toast(tr('Rien à compresser.')); relDone(trf('Bas-relief de {d} mm créé en {t} s (l’original est masqué ; Ctrl+Z annule).', { d: fr(o.depth, 1), t: fr((performance.now() - t0) / 1000, 1) }), [nw.id]); }

Object.assign(ACTS, { relCurve: () => crvStart(), relDrape: () => drapeApply(), relWeave: () => wvOpen(), relBas: () => brOpen() });
