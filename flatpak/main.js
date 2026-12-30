// COPO pour Linux (Flatpak) : une fenêtre Electron qui ouvre la copie de COPO embarquée dans le paquet.
// Rien ne change dans COPO lui-même : ce fichier ajoute seulement ce qu'un navigateur fournit d'habitude
// (choix du port série pour la machine, fichiers .copo ouverts depuis le gestionnaire de fichiers, liens externes).
'use strict';
const { app, BrowserWindow, dialog, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');

const WEB = path.join(__dirname, 'web');
let win = null;
const pending = [];

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', (e, argv) => { filesFrom(argv).forEach(openFile); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
}

function filesFrom(argv) { return argv.slice(1).filter(a => !a.startsWith('-') && /\.copo(-?tpl)?$/i.test(a) && fs.existsSync(a)); }

function openFile(f) {
  if (!win || win.webContents.isLoading()) { pending.push(f); return; }
  let txt; try { txt = fs.readFileSync(f, 'utf8'); } catch (e) { dialog.showErrorBox('COPO', 'Fichier illisible : ' + f); return; }
  const n = path.basename(f);
  // même chemin que l'ouverture d'un fichier .copo par le système dans la version navigateur (launchQueue)
  win.webContents.executeJavaScript('(async () => { const n = ' + JSON.stringify(n) + ', t = ' + JSON.stringify(txt) + ';' +
    " if (typeof projGuard === 'function' && !(await projGuard(n))) return;" +
    " if (/\\.copo-?tpl$/i.test(n)) { tplFromFile(t, n); return; }" +
    " try { openProjectText(t); } catch (e) { toast(e.message || 'Fichier illisible.'); } })()").catch(() => { });
}

function start() {
  const ses = session.defaultSession;
  // port série (Usiner › Connecter) : Electron demande à l'application de choisir le port
  ses.on('select-serial-port', async (e, ports, wc, cb) => {
    e.preventDefault();
    if (!ports.length) { dialog.showMessageBox(win, { type: 'info', message: 'Aucun port série trouvé.', detail: 'Branchez la machine (USB) puis réessayez. Sous Linux, votre compte doit être dans le groupe « dialout ».' }); cb(''); return; }
    const lab = p => (p.displayName || p.portName) + (p.portName && p.displayName ? ' (' + p.portName + ')' : '');
    const r = await dialog.showMessageBox(win, { type: 'question', message: 'Port de la machine', buttons: ports.map(lab).concat('Annuler'), cancelId: ports.length, noLink: true });
    cb(r.response < ports.length ? ports[r.response].portId : '');
  });
  ses.setPermissionCheckHandler((wc, perm) => perm === 'serial' || perm === 'clipboard-read' || perm === 'clipboard-sanitized-write' || perm === 'fileSystem' || perm === 'notifications' || perm === 'media');
  ses.setDevicePermissionHandler(d => d.deviceType === 'serial');
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(['clipboard-read', 'clipboard-sanitized-write', 'fileSystem', 'notifications', 'media', 'fullscreen', 'pointerLock'].includes(perm)));

  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, title: 'COPO', backgroundColor: '#262626', autoHideMenuBar: true,
    icon: path.join(WEB, 'img', 'icon-512.png'),
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false }
  });
  win.setMenuBarVisibility(false);
  // liens vers l'extérieur (GitHub, aide en ligne…) : dans le navigateur du système
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; } return { action: 'allow' }; });
  win.webContents.on('will-navigate', (e, url) => { if (/^https?:/i.test(url)) { e.preventDefault(); shell.openExternal(url); } });
  win.webContents.on('did-finish-load', () => { const f = pending.splice(0); f.forEach(openFile); });
  // fermer la fenêtre : COPO demande s'il faut enregistrer (beforeunload), comme dans le navigateur
  win.webContents.on('will-prevent-unload', e => {
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Quitter sans enregistrer', 'Annuler'], defaultId: 1, cancelId: 1, message: 'Le projet a des modifications non enregistrées.' });
    if (r === 0) e.preventDefault();
  });
  filesFrom(process.argv).forEach(f => pending.push(f));
  win.loadFile(path.join(WEB, 'index.html'));
}
