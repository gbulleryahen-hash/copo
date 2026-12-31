// ---------- 1.751 (issue 129) : sculpture du relief au pinceau, dans la vue 2D (et dans la vue 3D depuis la 1.768) ----------
// Le relief choisi devient une image de relief (« fusion » d'un seul élément, avec de la marge jusqu'au dessus du brut).
// Chaque coup de pinceau écrit une nouvelle grille (nouvel identifiant) : Ctrl+Z revient au coup précédent.
var SCULPT = null; // { id, brush, hov, g (grille de travail), old, last, flatV, inv }
const SC_ORIG = new Map(); // grille d'avant la sculpture, par identifiant du relief (pinceau Effacer) ; remplacée par l'instantané (1.803)
const SC_SNAPT = new Map(); // heure de l'instantané, par identifiant du relief
const SC_BR = [['add', 'Ajouter'], ['sub', 'Creuser'], ['smooth', 'Lisser'], ['smudge', 'Étaler'], ['flat', 'Aplanir'], ['erase', 'Effacer']];
/* 1.800 (issue 129) : après Ctrl+Z, le relief reprend un identifiant d'avant : le pinceau le retrouve (avant : il se coupait sans rien dire) */
const scItem = () => { if (!SCULPT) return null; let it = S.relief.items.find(i => i.id === SCULPT.id); if (!it && SCULPT.ids) { it = S.relief.items.find(i => SCULPT.ids.has(i.id)); if (it) { SCULPT.id = it.id; if (!SC_ORIG.has(it.id)) for (const k of SCULPT.ids) if (SC_ORIG.has(k)) { SC_ORIG.set(it.id, SC_ORIG.get(k)); break; } } } return it || null; };
const scSet = () => ({ r: Math.max(0.2, +S.ui.scR || 6), k: Math.max(0.01, Math.min(1, S.ui.scK == null ? 0.5 : +S.ui.scK)), h: Math.max(0, Math.min(0.95, S.ui.scH == null ? 0.4 : +S.ui.scH)), b: S.ui.scBr || 'add' });
function scOpen() { const it = relCur(); if (!it) return toast(tr('Sélectionnez d’abord un relief.')); if (relTwo(it) || it.twin) return toast(tr('La sculpture n’est pas possible sur un modèle double face.')); if (!relGrid[it.id]) return toast(tr('Relief encore en chargement.'));
  let t = it; if (!(it.kind === 'fused' && it.scl)) { if (!confirm(tr('Pour être sculpté, ce relief devient une image de relief : ses réglages d’origine (forme, texture, modèle 3D…) ne seront plus modifiables. Ctrl+Z annule. Continuer ?'))) return;
    t = relFuse([it], it.name); if (!t) return toast(tr('Ce relief n’a pas d’emprise sur le brut.')); t.scl = 1; relDone(''); }
  if (!SC_ORIG.has(t.id)) SC_ORIG.set(t.id, relGrid[t.id]); SCULPT = { id: t.id, hov: null, ids: new Set([t.id]) }; if (typeof RV !== 'undefined') RV.sig = null; /* maillage 3D refait en gardant sa copie (mise à jour par zone pendant les coups de pinceau) */ bindSc(); fwOpen('scWin'); { const W = $('#scWin'), cw = $('#cw').getBoundingClientRect(); W.style.left = Math.max(8, Math.round(cw.left) + 12) + 'px'; W.style.top = Math.round(cw.top + 40) + 'px'; } /* 1.768 : en haut à gauche de la vue 2D — la vue 3D reste libre pour peindre sur la surface */ scUi(); if (S.ui.tool !== 'select') setTool('select'); draw(); }
function scClose() { if (SCULPT && SCULPT.g) scUp(); SCULPT = null; fwClose('scWin'); draw(); }
function scUi() { const v = scSet(); { const m = $('#scMode'); if (m) m.value = S.ui.scMode || (S.ui.scUpOnly ? 'up' : 'n'); const c = $('#scSafeOn'); if (c) c.checked = !!S.ui.scSafeOn; const z = $('#scSafe'); if (z) z.value = S.ui.scSafe != null ? S.ui.scSafe : 0; const it = scItem(), i = $('#scSnapInfo'); if (i) i.textContent = it && SC_SNAPT.get(it.id) ? trf('Instantané de {t}.', { t: SC_SNAPT.get(it.id) }) : ''; $('#scRevert').disabled = !(it && SC_SNAPT.get(it.id)); }
  for (const [k, x] of [['scLazy', +S.ui.scLazy || 0]]) $$('#scWin [data-k="' + k + '"]').forEach(e => { e.value = x; }); $$('#scBr button').forEach(b => b.setAttribute('aria-pressed', b.dataset.b === v.b)); for (const [k, x] of [['scR', v.r], ['scK', v.k], ['scH', v.h]]) $$('#scWin [data-k="' + k + '"]').forEach(e => { e.value = x; }); }
function bindSc() { const W = $('#scWin'); if (W._b) return; W._b = 1;
  $('#scBr').innerHTML = SC_BR.map(([k, l]) => '<button type="button" data-b="' + k + '">' + escHtml(tr(l)) + '</button>').join('');
  $('#scBr').onclick = e => { const b = e.target.closest('[data-b]'); if (b) { S.ui.scBr = b.dataset.b; scUi(); } };
  W.addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; const x = parseFloat(e.target.value); if (!isFinite(x)) return; S.ui[k] = x; $$('#scWin [data-k="' + k + '"]').forEach(o => { if (o !== e.target) o.value = x; }); draw(); });
  $('#scMode').onchange = e => { S.ui.scMode = e.target.value; S.ui.scUpOnly = false; }; /* 1.803 : mode normal / monter / descendre */
  $('#scSafeOn').onchange = e => { S.ui.scSafeOn = e.target.checked; }; $('#scSafe').onchange = e => { const x = parseFloat(String(e.target.value).replace(',', '.')); if (isFinite(x) && x >= 0) S.ui.scSafe = x; scUi(); };
  $('#scSnap').onclick = scSnap; $('#scRevert').onclick = scRevert;
  $('#scX').onclick = scClose; $('#scDone').onclick = scClose; }
// monde → grille du relief (ligne 0 en haut), comme relAtLocal
function scToGrid(it, g, p) { const r = (it.rot || 0) * Math.PI / 180, co = Math.cos(r), si = Math.sin(r), dx = p[0] - it.x, dy = p[1] - it.y, lu = dx * co + dy * si, lv = -dx * si + dy * co, su = it.fx ? 0.5 - lu / it.w : lu / it.w + 0.5, sv = it.fy ? 0.5 + lv / it.h : 0.5 - lv / it.h; return [su * (g.nx - 1), sv * (g.ny - 1)]; }
/* 1.800 (issue 129) : pendant un coup de pinceau, la grille est modifiée sur place et seule la zone touchée est remise à jour dans la vue 2D et la vue 3D
   (avant : tout le relief était recomposé et le maillage 3D refait à chaque touche du pinceau : très lent). Tout est recalculé au lâcher. */
function scDown(p, inv) { const it = scItem(); if (!it || !relGrid[it.id]) { SCULPT = null; return false; } const g0 = relGrid[it.id];
  SCULPT.old = { nx: g0.nx, ny: g0.ny, d: g0.d.slice() }; SCULPT.g = g0; SCULPT.inv = !!inv; SCULPT.last = p; SCULPT.lazy = p.slice(); SCULPT.prevC = null; SCULPT.box = null; SCULPT.b2 = SCULPT.b3 = null; scBase();
  { const [ci, cj] = scToGrid(it, g0, p), i = Math.round(ci), j = Math.round(cj); SCULPT.flatV = i >= 0 && j >= 0 && i < g0.nx && j < g0.ny ? g0.d[j * g0.nx + i] : 0; }
  scDab(it, p); scShow(); return true; }
/* 1.803 : pinceau paresseux : le pinceau suit la souris à distance fixe (comme un fil tiré), le tracé est plus régulier */
function scLazyP(p) { const lz = +S.ui.scLazy || 0, B = SCULPT.lazy; if (!(lz > 0) || !B) return p; const dx = p[0] - B[0], dy = p[1] - B[1], d = Math.hypot(dx, dy); if (d <= lz) return null; const k = (d - lz) / d; return SCULPT.lazy = [B[0] + dx * k, B[1] + dy * k]; }
function scMove(p0) { const it = scItem(); if (!it || !SCULPT.g) return; const p = scLazyP(p0); if (!p) return; const v = scSet(), L = SCULPT.last, d = Math.hypot(p[0] - L[0], p[1] - L[1]), st = Math.max(0.05, v.r * 0.2); if (d < st) return;
  const n = Math.floor(d / st); for (let k = 1; k <= n; k++) scDab(it, [L[0] + (p[0] - L[0]) * k * st / d, L[1] + (p[1] - L[1]) * k * st / d]); SCULPT.last = [L[0] + (p[0] - L[0]) * n * st / d, L[1] + (p[1] - L[1]) * n * st / d]; scShow(); }
// lecture bilinéaire d'une grille Uint16 (0 = hors du relief)
function scBil(a, nx, ny, x, y) { if (x < 0 || y < 0 || x > nx - 1 || y > ny - 1) return 0; const i = Math.min(nx - 2, Math.floor(x)), j = Math.min(ny - 2, Math.floor(y)), u = x - i, v = y - j, q = j * nx + i, A = a[q], B = a[q + 1], C = a[q + nx], D = a[q + nx + 1];
  if (!A || !B || !C || !D) { const r = a[Math.round(y) * nx + Math.round(x)]; return r; } return (A * (1 - u) + B * u) * (1 - v) + (C * (1 - u) + D * u) * v; }
function scDab(it, p) { const v = scSet(), g = SCULPT.g, { nx, ny } = g, d = g.d, [ci, cj] = scToGrid(it, g, p), rx = v.r / it.w * (nx - 1), ry = v.r / it.h * (ny - 1);
  let b = v.b; if (SCULPT.inv) b = { add: 'sub', sub: 'add' }[b] || b;
  const i0 = Math.max(0, Math.floor(ci - rx)), i1 = Math.min(nx - 1, Math.ceil(ci + rx)), j0 = Math.max(0, Math.floor(cj - ry)), j1 = Math.min(ny - 1, Math.ceil(cj + ry)); if (i0 > i1 || j0 > j1) { SCULPT.prevC = [ci, cj]; return; }
  { const B = SCULPT.box, R = v.r * 1.05; SCULPT.box = B ? [Math.min(B[0], p[0] - R), Math.min(B[1], p[1] - R), Math.max(B[2], p[0] + R), Math.max(B[3], p[1] + R)] : [p[0] - R, p[1] - R, p[0] + R, p[1] + R]; }
  const zH = Math.max(0.01, +it.zH || 1), amt = v.k * 0.3 / zH * 65534, hard = v.h, fall = t => t >= 1 ? 0 : t <= hard ? 1 : (u => u * u * (3 - 2 * u))((1 - t) / (1 - hard));
  /* Lisser : moyenne sur un rayon proportionnel au pinceau (avant : 5 × 5 points, presque rien sur un relief fin) ; Étaler : la matière suit le pinceau, lue entre les points */
  const kr = Math.max(1, Math.round(Math.min(rx, ry) * 0.35)), pad = b === 'smooth' ? kr + 1 : b === 'smudge' ? Math.ceil(Math.max(rx, ry)) + 2 : 0;
  const a0 = Math.max(0, i0 - pad), a1 = Math.min(nx - 1, i1 + pad), b0 = Math.max(0, j0 - pad), b1 = Math.min(ny - 1, j1 + pad), w = a1 - a0 + 1, h = b1 - b0 + 1;
  let src = null, SA = null, SN = null; if (b === 'smooth' || b === 'smudge') { src = new Float32Array(w * h); for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) src[(j - b0) * w + (i - a0)] = d[j * nx + i]; }
  if (b === 'smooth') { SA = new Float64Array((w + 1) * (h + 1)); SN = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let rs = 0, rn = 0; for (let x = 0; x < w; x++) { const z = src[y * w + x]; rs += z; rn++; /* 1.802 : le fond (0, bas du relief) compte dans la moyenne : au bord, le relief descend en pente douce au lieu de monter en paroi dentelée */ const o = (y + 1) * (w + 1) + x + 1; SA[o] = SA[o - w - 1] + rs; SN[o] = SN[o - w - 1] + rn; } } }
  const sat = (T, xa, ya, xb, yb) => T[(yb + 1) * (w + 1) + xb + 1] - T[ya * (w + 1) + xb + 1] - T[(yb + 1) * (w + 1) + xa] + T[ya * (w + 1) + xa];
  const MODE = S.ui.scMode || (S.ui.scUpOnly ? 'up' : 'n'), SV = S.ui.scSafeOn && +S.ui.scSafe >= 0 ? Math.round(+S.ui.scSafe / zH * 65535) : 0;
  const O = SC_ORIG.get(it.id) || SCULPT.old, oOK = O && O.nx === nx && O.ny === ny, pc = SCULPT.prevC, ddi = pc ? ci - pc[0] : 0, ddj = pc ? cj - pc[1] : 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const t = Math.hypot((i - ci) / Math.max(1e-9, rx), (j - cj) / Math.max(1e-9, ry)), f = fall(t); if (f <= 0) continue; const q = j * nx + i, cur = d[q]; let nv = cur;
    if (b === 'add') nv = (cur || 1) + amt * f;
    else if (b === 'sub') { if (!cur) continue; nv = cur - amt * f; }
    else if (b === 'smooth') { if (!cur) continue; const xa = Math.max(0, i - kr - a0), xb = Math.min(w - 1, i + kr - a0), ya = Math.max(0, j - kr - b0), yb = Math.min(h - 1, j + kr - b0), n = sat(SN, xa, ya, xb, yb); if (n) nv = cur + (sat(SA, xa, ya, xb, yb) / n - cur) * Math.min(1, f * v.k * 2); }
    else if (b === 'smudge') { if (!pc || !cur) continue; const x = i - ddi - a0, y = j - ddj - b0; if (x < 0 || y < 0 || x > w - 1 || y > h - 1) continue; const z = scBil(src, w, h, x, y); nv = cur + (z - cur) * Math.min(1, f * v.k * 2); } /* 1.802 : la matière est entraînée dans le relief sans en sortir (comme « Préserver la transparence » d'Aspire) : plus de pointes hors du bord */
    else if (b === 'flat') { if (!cur || !SCULPT.flatV) continue; nv = cur + (SCULPT.flatV - cur) * f * v.k; }
    else if (b === 'erase') { if (!oOK) continue; const o = O.d[q]; if (!o) { if (f * v.k >= 0.5) d[q] = 0; continue; } nv = (cur || o) + (o - (cur || o)) * f * v.k; }
    if (MODE === 'up' && cur && nv < cur) continue; if (MODE === 'down' && cur && nv > cur) continue; /* 1.801 / 1.803 : monter ou descendre seulement (« Raise » / « Lower » d'ArtCAM et d'Aspire) */
    if (SV && nv < cur && nv < SV) { if (cur <= SV) continue; nv = SV; } /* 1.803 : plan de sécurité : pas plus bas que la hauteur choisie */
    if ((b === 'smooth' || b === 'smudge' || b === 'flat') && nv < 1) nv = 1; /* reste dans le relief */
    d[q] = nv <= 0 ? (b === 'sub' ? 1 : 0) : Math.max(1, Math.min(65535, Math.round(nv))); }
  SCULPT.prevC = [ci, cj]; }
/* au début du coup : copies des hauteurs affichées (2D et 3D), pour n'y reporter que la différence due au pinceau */
function scBase() { const g = SCULPT.g, snap = () => ({ nx: g.nx, ny: g.ny, d: g.d.slice() });
  const R2 = typeof relCache !== 'undefined' && relCache && relCache.R; if (!(SCULPT.b2 && SCULPT.b2.R === R2)) SCULPT.b2 = R2 && R2.H ? { R: R2, H0: R2.H.slice(), G0: snap() } : null;
  const R3 = typeof RV !== 'undefined' && RV.hf, M3 = typeof RV !== 'undefined' && RV.mesh; if (!(SCULPT.b3 && SCULPT.b3.R === R3 && SCULPT.b3.m === M3)) SCULPT.b3 = R3 && M3 && M3.all && M3.vb && !RV.mesh3 && (M3.parts === 1 || (scItem() && relFace(scItem()) === 1 && S.ui.faceView !== '2')) ? { R: R3, H0: R3.H.slice(), m: M3, G0: snap() } : null; } /* image ou maillage refait entre-temps : nouvelle base, avec l'état de la grille à ce moment */
function scPatchR(B, it) { const R = B.R, { nx, ny, cx, cy, ox, oy, H, M } = R, X = SCULPT.box, g = SCULPT.g, O = B.G0, zH = (+it.zH || 1) * (it.invert ? -1 : 1) / 65535;
  const i0 = Math.max(0, Math.floor((X[0] - ox) / cx)), i1 = Math.min(nx - 1, Math.ceil((X[2] - ox) / cx)), j0 = Math.max(0, Math.floor((X[1] - oy) / cy)), j1 = Math.min(ny - 1, Math.ceil((X[3] - oy) / cy)); if (i0 > i1 || j0 > j1) return null;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * nx + i; if (M && !M[q]) continue; const P = [ox + i * cx, oy + j * cy], [u, w] = scToGrid(it, g, P), a = scBil(g.d, g.nx, g.ny, u, w), b = scBil(O.d, O.nx, O.ny, u, w); H[q] = B.H0[q] + (a && b ? (a - b) * zH : 0); }
  return [i0, i1, j0, j1]; }
function scShow() { if (scShow.q) return; scShow.q = requestAnimationFrame(() => { scShow.q = 0; const tS = performance.now(); const it = scItem(); if (!it || !SCULPT.box || !SCULPT.g) return; scBase(); let ok2 = false, ok3 = false;
  try { if (SCULPT.b2 && relCache && relCache.R === SCULPT.b2.R) { const r2 = scPatchR(SCULPT.b2, it); if (r2) relShadeRect(relCache.R, relCache.cv, relCache.R.min, relCache.R.max, ...r2); ok2 = true; } } catch (e) { ok2 = false; }
  try { const B = SCULPT.b3; if (B && RV.hf === B.R && RV.mesh === B.m) { const r = scPatchR(B, it); if (r) { const { nx, ny, cx, cy, H, M } = B.R, all = B.m.all, gl = RV.gl, t = S.stock.t, [i0, i1, j0, j1] = r;
        for (let j = Math.max(0, j0 - 1); j <= Math.min(ny - 1, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(nx - 1, i1 + 1); i++) { const q = j * nx + i; if (M && !M[q]) continue; const ir = i + 1 < nx && M[q + 1] ? i + 1 : i, il = i > 0 && M[q - 1] ? i - 1 : i, ju = j + 1 < ny && M[q + nx] ? j + 1 : j, jd = j > 0 && M[q - nx] ? j - 1 : j, hx = ir > il ? (H[j * nx + ir] - H[j * nx + il]) / ((ir - il) * cx) : 0, hy = ju > jd ? (H[ju * nx + i] - H[jd * nx + i]) / ((ju - jd) * cy) : 0, n = v3n([-hx, -hy, 1]); all[q * 6 + 2] = Math.max(-t, H[q]); all[q * 6 + 3] = n[0]; all[q * 6 + 4] = n[1]; all[q * 6 + 5] = n[2]; }
        gl.bindBuffer(gl.ARRAY_BUFFER, B.m.vb); const qa = Math.max(0, j0 - 1) * nx, qb = (Math.min(ny - 1, j1 + 1) + 1) * nx; gl.bufferSubData(gl.ARRAY_BUFFER, qa * 24, all.subarray(qa * 6, qb * 6)); gl.bindBuffer(gl.ARRAY_BUFFER, null); }
      ok3 = true; } else if (typeof VIEWS === 'undefined' || !VIEWS.d3 || typeof RV === 'undefined' || !RV.gl) ok3 = true; } catch (e) { ok3 = false; }
  if (!ok2 || !ok3) { S.relief.ver = (S.relief.ver || 0) + 1; relDirty = true; if (!ok3 && RV) RV.sig = null; } /* pas de copie utilisable (deux faces, rotatif…) : recalcul complet comme avant */
  if (ok2 && ok3) SCULPT.box = null; /* zone suivante : seulement les nouvelles touches (le reste garde sa dernière valeur) */
  draw(); if (typeof rvReq === 'function') rvReq(); scShow.ms = performance.now() - tS; }); }
function scUp() { const it = scItem(); if (!it || !SCULPT.g) return; const g = SCULPT.g, old = it.id, nid = 'r' + Math.random().toString(36).slice(2, 9);
  relGrid[old] = SCULPT.old; SCULPT.g = null; SCULPT.old = null; SCULPT.b2 = SCULPT.b3 = null; SCULPT.box = null; relStore(nid, g); it.id = nid; if (SC_ORIG.has(old)) SC_ORIG.set(nid, SC_ORIG.get(old)); if (SC_SNAPT.has(old)) SC_SNAPT.set(nid, SC_SNAPT.get(old)); SCULPT.id = nid; SCULPT.ids.add(nid); /* l'ancienne grille reste sous l'ancien identifiant : Ctrl+Z la retrouve */
  for (const tp of S.tps) if (Array.isArray(tp.relIds) && tp.relIds.includes(old)) tp.relIds = tp.relIds.map(x => x === old ? nid : x);
  if (S.relSel === old) S.relSel = nid; if (relMulti.has(old)) { relMulti.delete(old); relMulti.add(nid); } relBump(); relDirty = true; if (typeof RV !== 'undefined') RV.sig = null; commit(false); relPanel(); draw(); if (typeof rvReq === 'function') rvReq(); }
/* 1.803 : instantané (comme Snapshot / Revert d'ArtCAM et de Carveco) : Effacer et « Revenir » ramènent à cet état au lieu du relief d'avant la sculpture */
function scSnap() { const it = scItem(); if (!it || !relGrid[it.id]) return; const g = relGrid[it.id]; SC_ORIG.set(it.id, { nx: g.nx, ny: g.ny, d: g.d.slice() }); const t = new Date(), h = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); SC_SNAPT.set(it.id, h); scUi(); toast(tr('Instantané pris : Effacer et « Revenir » ramènent à cet état.')); }
function scRevert() { const it = scItem(); if (!it) return; const O = SC_ORIG.get(it.id), g0 = relGrid[it.id]; if (!O || !g0 || O.nx !== g0.nx || O.ny !== g0.ny) return; SCULPT.old = { nx: g0.nx, ny: g0.ny, d: g0.d.slice() }; g0.d.set(O.d); SCULPT.g = g0; scUp(); scUi(); }
function scDraw(C) { if (!SCULPT || !SCULPT.hov) return; const p = SCULPT.hov, r = scSet().r, R = Math.abs(sx(p[0] + r) - sx(p[0])); ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), R, 0, 2 * Math.PI); ctx.stroke(); ctx.globalAlpha = 0.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), R * scSet().h, 0, 2 * Math.PI); ctx.stroke(); ctx.restore(); }
// 1.768 (issue 129) : peindre aussi dans la vue 3D — le pinceau suit la surface (rayon du pointeur contre la grille de hauteurs de la vue 3D)
function scHit3(mx, my) { return SCULPT ? scHit3Any(mx, my) : null; }
function scHit3Any(mx, my) { const hf = RV.hf, c = $('#rvc'); if (!hf || !RV.mvp || !c) return null; /* 1.770 : aussi pour lire X Y Z sous la souris */ const R = camRay(RV.mvp, c.clientWidth, c.clientHeight, mx, my); if (!R || Math.abs(R.d[2]) < 1e-6) return null;
  const at = t => [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t, R.o[2] + R.d[2] * t], H = (x, y) => { const i = Math.round((x - hf.ox) / hf.cx), j = Math.round((y - hf.oy) / hf.cy); if (i < 0 || j < 0 || i >= hf.nx || j >= hf.ny) return null; const q = j * hf.nx + i; return hf.M && !hf.M[q] ? null : hf.H[q]; };
  let ta = (hf.max + 0.01 - R.o[2]) / R.d[2], tb = (hf.min - 0.01 - R.o[2]) / R.d[2]; if (ta > tb) [ta, tb] = [tb, ta]; ta = Math.max(0, ta); const stp = Math.max((tb - ta) / 6000, Math.min(hf.cx, hf.cy) * 0.5);
  for (let t = ta; t <= tb; t += stp) { const p = at(t), z = H(p[0], p[1]); if (z != null && p[2] <= z) { let a = t - stp, b = t; for (let k = 0; k < 12; k++) { const m = (a + b) / 2, q = at(m), zm = H(q[0], q[1]); if (zm != null && q[2] <= zm) b = m; else a = m; } return at(b); } }
  return null; }
function scZ3(x, y) { const hf = RV.hf; if (!hf) return null; const i = Math.round((x - hf.ox) / hf.cx), j = Math.round((y - hf.oy) / hf.cy); if (i < 0 || j < 0 || i >= hf.nx || j >= hf.ny) return null; const q = j * hf.nx + i; return hf.M && !hf.M[q] ? null : hf.H[q]; }
function scDraw3(g) { if (!SCULPT || !SCULPT.hov3) return; const p = SCULPT.hov3, v = scSet(); g.save(); g.strokeStyle = tok('--accent'); g.lineWidth = 2;
  for (const [rr, dash] of [[v.r, []], [v.r * v.h, [3, 3]]]) { g.setLineDash(dash); g.globalAlpha = dash.length ? 0.6 : 1; g.beginPath(); let on = false; for (let k = 0; k <= 48; k++) { const a = k / 48 * 2 * Math.PI, x = p[0] + rr * Math.cos(a), y = p[1] + rr * Math.sin(a), z = scZ3(x, y), q = rvProj([x, y, (z != null ? z : p[2]) + 0.05]); if (q[2] > 0) { if (on) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); on = true; } else on = false; } g.stroke(); }
  g.restore(); }
