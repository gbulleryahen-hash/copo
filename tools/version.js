// Change le numéro de version de COPO partout où il est écrit :
//   node tools/version.js 27.1.3   (année sur 2 chiffres . mois . numéro dans le mois, depuis janvier 2027 ; avant : 1.484)
//   node tools/version.js suivante (calcule le numéro suivant d'après la date du jour et la version actuelle)
// - COPO_VERSION (js/gadgets.js) et la fenêtre À propos (index.html) ;
// - le « ?v= » des fichiers css/, js/ et lang/ appelés par index.html et test.html (le navigateur recharge alors
//   les fichiers modifiés au lieu de garder l'ancienne version en cache) ;
// - la ligne « Version » du mode d'emploi (guide.html) ;
// - la ligne « **Version** » du README (lue par la page d'accueil copo-cnc.fr).
'use strict';
const fs = require('node:fs'), path = require('node:path');
const R = path.resolve(__dirname, '..'); let V = process.argv[2];
if (V === 'suivante') { /* 27.1.1, 27.1.2… puis 27.2.1 au changement de mois */
  const cur = (fs.readFileSync(path.join(R, 'js/gadgets.js'), 'utf8').match(/COPO_VERSION = '([0-9.]+)'/) || [])[1] || '', d = new Date(), y = d.getFullYear() % 100, mo = d.getMonth() + 1, c = cur.split('.').map(Number);
  V = c.length === 3 && c[0] === y && c[1] === mo ? `${y}.${mo}.${c[2] + 1}` : `${y}.${mo}.1`; }
if (!/^\d+\.\d+(\.\d+)?$/.test(V || '')) { console.error('usage : node tools/version.js 27.1.3  (ou : node tools/version.js suivante)'); process.exit(2); }
console.log('version :', V);
const edit = (f, fn) => { const p = path.join(R, f); if (!fs.existsSync(p)) return; const a = fs.readFileSync(p, 'utf8'), b = fn(a); if (a !== b) { fs.writeFileSync(p, b); console.log('modifié :', f); } };
for (const f of fs.readdirSync(path.join(R, 'js'))) edit('js/' + f, s => s.replace(/COPO_VERSION = '[0-9.]+'/, `COPO_VERSION = '${V}'`));
for (const f of ['index.html', 'test.html']) edit(f, s => s.replace(/(aboutVer" data-notr>)[0-9.]+/, '$1' + V).replace(/(\.(?:js|css)\?v=)[0-9.]+(["'])/g, '$1' + V + '$2'));
edit('guide.html', s => s.replace(/<li>Version [0-9.]+<\/li>/g, `<li>Version ${V}</li>`));
edit('README.md', s => s.replace(/\*\*Version [0-9.]+\*\*/, `**Version ${V}**`));
