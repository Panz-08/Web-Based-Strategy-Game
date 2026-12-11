// Pengendali permainan: input, HUD, event, loop. Dibuat oleh panz-08.
import { CFG } from './core/sim.js';
import { BUILD_DEFS, BUILD_KINDS, F_CAPITAL, F_FORT, F_MINE, PALETTE, TECHS, TPS, T_WATER } from './core/types.js';
import { Renderer } from './ui/renderer.js';
import { sfx } from './ui/audio.js';
const $ = (id) => document.getElementById(id);
export function esc(s) {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
export function toast(msg, kind = 'info') {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 4)
        box.firstElementChild?.remove();
    setTimeout(() => el.remove(), 2600);
}
function fmt(n) {
    if (n < 1000)
        return String(Math.floor(n));
    if (n < 100000)
        return (n / 1000).toFixed(1) + 'k';
    return Math.floor(n / 1000) + 'k';
}
function clock(ticks) {
    const s = Math.floor(ticks / TPS);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export class Game {
    r;
    driver = null;
    demo = false;
    cb = { onExit: () => { }, onRematch: () => { } };
    raf = 0;
    bgTimer = 0;
    lastT = 0;
    hudT = 0;
    miniT = 0;
    boardKey = '';
    pct = 50;
    wide = false;
    fortMode = false;
    shipMode = false;
    buildMode = null;
    buildPanelOpen = false;
    techPanelOpen = false;
    nukeMode = false;
    buildKey = '';
    techKey = '';
    tipKey = '';
    keys = new Set();
    pointers = new Map();
    pinch = 0;
    pinchMidPrev = null;
    lastMyCells = 0;
    finished = false;
    defeatShown = false;
    watching = false;
    mini;
    bound = false;
    driftT = 0;
    diploOpen = false;
    diploKey = '';
    diploFocus = 0;
    armed = '';
    armTimer = 0;
    voteKey = '';
    cutOld = 0;
    constructor(canvas) {
        this.r = new Renderer(canvas);
        this.mini = $('miniCanvas');
    }
    setCallbacks(cb) {
        this.cb = cb;
    }
    // ------------------------------------------------------------------ siklus hidup
    start(driver, demo = false) {
        this.stopLoop();
        this.driver = driver;
        this.demo = demo;
        this.finished = false;
        this.defeatShown = false;
        this.watching = false;
        this.fortMode = false;
        this.shipMode = false;
        this.buildMode = null;
        this.nukeMode = false;
        this.buildPanelOpen = false;
        this.buildKey = '';
        this.techPanelOpen = false;
        this.techKey = '';
        this.tipKey = '';
        this.r.shipPreview = null;
        this.r.fortGhost = false;
        this.r.buildGhost = null;
        this.r.nukePreview = null;
        $('buildPanel').classList.add('hidden');
        $('techPanel').classList.add('hidden');
        $('tip').classList.add('hidden');
        this.boardKey = '';
        this.diploOpen = false;
        this.diploKey = '';
        this.armed = '';
        this.voteKey = '';
        this.closePopovers();
        $('statCard').classList.remove('open', 'alert');
        $('diplo').classList.add('hidden');
        $('diploScrim').classList.add('hidden');
        $('votePanel').classList.add('hidden');
        this.r.setSim(driver.sim, driver.me);
        this.r.dim = demo ? 0.5 : 0;
        this.lastMyCells = 0;
        $('hud').classList.toggle('hidden', demo);
        document.body.classList.toggle('playing', !demo);
        if (demo)
            this.r.fit(undefined, true);
        $('result').classList.add('hidden');
        $('pause').classList.add('hidden');
        if (!demo) {
            const me = driver.sim.players[driver.me];
            $('meName').textContent = me.name;
            $('meDot').style.background = this.css(driver.me);
            $('btnPause').classList.toggle('hidden', driver.kind !== 'single');
            $('btnSpeed').classList.toggle('hidden', driver.kind !== 'single');
            const cap = me.capital;
            this.r.fit();
            this.r.camera.z = Math.max(this.r.camera.z, Math.min(this.r.viewW / 40, 16));
            this.r.fit(cap);
            this.r.clampCamera();
            $('pct').value = String(this.pct);
            this.updatePctLabel();
            this.updateToggles();
        }
        this.bind();
        this.lastT = performance.now();
        this.raf = requestAnimationFrame((t) => this.frame(t));
        document.addEventListener('visibilitychange', this.onVis);
        this.onVis();
    }
    stopLoop() {
        cancelAnimationFrame(this.raf);
        clearInterval(this.bgTimer);
        this.bgTimer = 0;
        document.removeEventListener('visibilitychange', this.onVis);
    }
    stop() {
        this.stopLoop();
        this.driver?.dispose();
        this.driver = null;
        $('hud').classList.add('hidden');
    }
    onVis = () => {
        clearInterval(this.bgTimer);
        this.bgTimer = 0;
        if (document.hidden) {
            // Host/guest tetap harus melangkah saat tab di latar belakang.
            this.bgTimer = window.setInterval(() => this.advance(performance.now()), 250);
        }
    };
    css(id) {
        const c = PALETTE[id]?.rgb ?? [200, 200, 200];
        return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
    // ------------------------------------------------------------------ loop
    advance(now) {
        const dt = Math.min(now - this.lastT, 20000);
        this.lastT = now;
        this.driver?.update(dt);
    }
    frame(now) {
        this.raf = requestAnimationFrame((t) => this.frame(t));
        const d = this.driver;
        if (!d)
            return;
        const dtMs = now - (this.lastFrame || now);
        this.lastFrame = now;
        this.advance(now);
        this.handleEvents(d.sim.drainEvents());
        if (this.demo) {
            this.driftT += dtMs;
            this.r.camera.x = d.sim.w / 2 + Math.sin(this.driftT / 9000) * d.sim.w * 0.07;
            this.r.camera.y = d.sim.h / 2 + Math.cos(this.driftT / 11000) * d.sim.h * 0.06;
            if (d.sim.winner && !this.restartTimer) {
                this.restartTimer = window.setTimeout(() => {
                    this.restartTimer = 0;
                    this.cb.onRematch();
                }, 5000);
            }
        }
        else {
            this.panKeys(dtMs);
            this.sounds(d);
            if (now - this.hudT > 100) {
                this.hudT = now;
                this.updateHud(d);
            }
            if (now - this.miniT > 250) {
                this.miniT = now;
                this.r.drawMinimap(this.mini);
            }
        }
        this.r.render(now);
    }
    lastFrame = 0;
    restartTimer = 0;
    panKeys(dtMs) {
        if (!this.keys.size)
            return;
        const sp = (dtMs / 1000) * (560 / this.r.camera.z);
        let dx = 0;
        let dy = 0;
        if (this.keys.has('arrowleft') || this.keys.has('a'))
            dx -= 1;
        if (this.keys.has('arrowright') || this.keys.has('d'))
            dx += 1;
        if (this.keys.has('arrowup') || this.keys.has('w'))
            dy -= 1;
        if (this.keys.has('arrowdown') || this.keys.has('s'))
            dy += 1;
        if (dx || dy) {
            this.r.camera.x += dx * sp;
            this.r.camera.y += dy * sp;
            this.r.clampCamera();
        }
    }
    sounds(d) {
        const me = d.sim.players[d.me];
        if (!me)
            return;
        if (me.cells > this.lastMyCells && this.lastMyCells > 0)
            sfx.conquer();
        this.lastMyCells = me.cells;
    }
    // ------------------------------------------------------------------ event
    feed(text, color) {
        const box = $('feed');
        const el = document.createElement('div');
        el.className = 'feed-item';
        if (color)
            el.style.borderLeftColor = color;
        el.textContent = text;
        box.appendChild(el);
        while (box.children.length > 5)
            box.firstElementChild?.remove();
        setTimeout(() => el.remove(), 7000);
    }
    handleEvents(events) {
        const d = this.driver;
        if (!d || this.demo)
            return;
        const sim = d.sim;
        const nm = (id) => sim.players[id]?.name ?? '?';
        for (const e of events) {
            switch (e.k) {
                case 'toast':
                    if (e.p === d.me) {
                        const good = e.msg.startsWith('Riset selesai');
                        toast(e.msg, good ? 'good' : 'warn');
                        if (good)
                            sfx.ability();
                        else
                            sfx.error();
                    }
                    break;
                case 'capital':
                    this.feed(`${nm(e.by)} merebut ibu kota ${nm(e.victim)}!`, this.css(e.by));
                    if (e.victim === d.me) {
                        sfx.alarm();
                        toast('Ibu kotamu jatuh! Pasukan dijarah.', 'warn');
                    }
                    else if (e.by === d.me) {
                        sfx.capital();
                        toast('Ibu kota musuh direbut!', 'good');
                    }
                    break;
                case 'capital-move':
                    if (e.owner === d.me)
                        toast('Ibu kota dipindahkan ke wilayah utama yang masih terhubung', 'info');
                    break;
                case 'fort-lost':
                    this.feed(`${nm(e.by)} meruntuhkan benteng ${nm(e.victim)}`, this.css(e.by));
                    break;
                case 'fort-built':
                    if (e.owner === d.me)
                        sfx.build();
                    break;
                case 'built':
                    if (e.owner === d.me) {
                        sfx.build();
                        toast(`${BUILD_DEFS[e.kind].label} selesai dibangun`, 'good');
                    }
                    break;
                case 'tech': {
                    const label = TECHS.find((t) => t.id === e.tech)?.label ?? e.tech;
                    this.feed(`${nm(e.owner)} meneliti ${label}`, this.css(e.owner));
                    break;
                }
                case 'build-lost': {
                    const what = BUILD_DEFS[e.kind].label;
                    this.feed(`${nm(e.by)} ${e.destroyed ? 'menghancurkan' : 'merebut'} ${what} ${nm(e.victim)}`, this.css(e.by));
                    if (e.victim === d.me) {
                        sfx.alarm();
                        toast(`${what} di wilayahmu ${e.destroyed ? 'hancur' : 'direbut'}!`, 'warn');
                    }
                    break;
                }
                case 'nuke-launch':
                    this.feed(`${nm(e.by)} meluncurkan nuklir!`, this.css(e.by));
                    if (e.target === d.me || e.by === d.me)
                        sfx.alarm();
                    if (e.target === d.me)
                        toast('Rudal nuklir menuju wilayahmu!', 'warn');
                    break;
                case 'nuke': {
                    this.feed(`${nm(e.by)} menghantam ${nm(e.victim)} dengan nuklir (${e.cells} sel)`, this.css(e.by));
                    if (e.victim === d.me) {
                        sfx.alarm();
                        toast(`Nuklir menghancurkan ${e.cells} sel wilayahmu!`, 'warn');
                        this.buzz([80, 40, 80]);
                    }
                    else if (e.by === d.me) {
                        sfx.ability();
                        toast(`Nuklir menghancurkan ${e.cells} sel ${nm(e.victim)}`, 'good');
                    }
                    break;
                }
                case 'intercept':
                    this.feed(`${nm(e.by)} mencegat nuklir ${nm(e.nukeBy)}`, this.css(e.by));
                    if (e.nukeBy === d.me)
                        toast('Nuklirmu dicegat SAM musuh', 'warn');
                    else if (e.by === d.me)
                        toast('SAM menembak jatuh nuklir musuh', 'good');
                    break;
                case 'gift':
                    if (e.to === d.me)
                        toast(`Menerima ${e.amount} emas dari ${nm(e.from)}`, 'good');
                    else if (e.from === d.me)
                        toast(`Mengirim ${e.amount} emas ke ${nm(e.to)}`, 'info');
                    break;
                case 'landing':
                    if (e.ok) {
                        this.feed(`${nm(e.owner)} mendarat${e.target ? ' di wilayah ' + nm(e.target) : ''}`, this.css(e.owner));
                        if (e.owner === d.me) {
                            sfx.conquer();
                            this.buzz(30);
                            toast('Pendaratan berhasil - kepala pantai direbut', 'good');
                        }
                        else if (e.target === d.me) {
                            sfx.alarm();
                            this.buzz([60, 40, 60]);
                            toast(`${nm(e.owner)} mendarat di wilayahmu!`, 'warn');
                        }
                    }
                    else if (e.owner === d.me)
                        sfx.error();
                    break;
                case 'dead':
                    this.feed(`${nm(e.victim)} tersingkir oleh ${nm(e.by)}`, this.css(e.victim));
                    if (e.victim === d.me)
                        this.onDefeat();
                    break;
                case 'win':
                    this.onWin(e.winner, e.reason);
                    break;
                case 'war': {
                    const text = e.why === 'independence'
                        ? `${nm(e.by)} memproklamasikan kemerdekaan dari ${nm(e.target)}!`
                        : e.why === 'join'
                            ? `${nm(e.by)} ikut berperang melawan ${nm(e.target)}`
                            : `${nm(e.by)} menyatakan perang pada ${nm(e.target)}!`;
                    this.feed(text, this.css(e.by));
                    if (e.target === d.me) {
                        sfx.alarm();
                        toast(`${nm(e.by)} menyerangmu - perang!`, 'warn');
                    }
                    else if (e.by === d.me)
                        toast(`Perang dengan ${nm(e.target)} dimulai`, 'info');
                    break;
                }
                case 'peace':
                    this.feed(`${nm(e.a)} dan ${nm(e.b)} berdamai`, this.css(e.a));
                    if (e.a === d.me || e.b === d.me) {
                        sfx.ability();
                        toast('Perdamaian tercapai - gencatan senjata 60 dtk', 'good');
                    }
                    break;
                case 'pact':
                    this.feed(`${nm(e.a)} dan ${nm(e.b)} membentuk ${e.kind === 'alliance' ? 'aliansi' : 'pakta non agresi'}`, this.css(e.a));
                    if (e.a === d.me || e.b === d.me) {
                        sfx.ability();
                        toast(e.kind === 'alliance' ? 'Aliansi terbentuk' : 'Pakta non agresi berlaku', 'good');
                    }
                    break;
                case 'pact-end': {
                    const what = e.kind === 'alliance' ? 'Aliansi' : e.kind === 'vassal' ? 'Status boneka' : 'Pakta';
                    this.feed(`${what} ${nm(e.a)} & ${nm(e.b)} berakhir`, this.css(e.a));
                    if (e.a === d.me || e.b === d.me)
                        toast(`${what} dengan ${nm(e.a === d.me ? e.b : e.a)} berakhir`, 'info');
                    break;
                }
                case 'vassal':
                    this.feed(e.surrender ? `${nm(e.vassal)} menyerah dan tunduk pada ${nm(e.lord)}` : `${nm(e.vassal)} menjadi negara boneka ${nm(e.lord)}`, this.css(e.lord));
                    if (e.vassal === d.me)
                        toast(`Kamu kini negara boneka ${nm(e.lord)} (upeti 25%)`, 'warn');
                    else if (e.lord === d.me)
                        toast(`${nm(e.vassal)} menjadi negara bonekamu`, 'good');
                    break;
                case 'offer':
                    if (e.to === d.me) {
                        toast(`${nm(e.from)} ${this.offerText(e.kind, true)} - buka Diplomasi (T)`, 'info');
                        sfx.click();
                    }
                    break;
                case 'declined':
                    if (e.from === d.me)
                        toast(`${nm(e.to)} menolak tawaranmu`, 'warn');
                    break;
                case 'revolt':
                    this.feed(`Pemberontakan! ${nm(e.rebel)} memisahkan diri dari ${nm(e.parent)}`, this.css(e.rebel));
                    if (e.parent === d.me) {
                        sfx.alarm();
                        toast(`${e.cells} sel membelot menjadi negara ${nm(e.rebel)}!`, 'warn');
                    }
                    break;
                case 'abandon':
                    if (e.owner === d.me)
                        toast(`${e.cells} sel terputus ditinggalkan (jadi netral)`, 'warn');
                    break;
                case 'vote-start':
                    this.feed(`Voting kemenangan dibuka - ${nm(e.leader)} menguasai 60% daratan`, this.css(e.leader));
                    sfx.alarm();
                    break;
                case 'vote-end':
                    this.feed(e.result === 'end' ? 'Voting: permainan diakhiri' : e.result === 'continue' ? 'Voting: permainan dilanjutkan' : 'Voting dibatalkan', '#ffd35c');
                    break;
            }
        }
    }
    onDefeat() {
        if (this.defeatShown || this.finished)
            return;
        this.defeatShown = true;
        sfx.lose();
        this.showResult(false);
    }
    onWin(winner, reason) {
        this.finished = true;
        const d = this.driver;
        const won = d.sim.sameSide(d.me, winner, reason === 'bloc');
        if (won)
            sfx.win();
        else if (!this.defeatShown)
            sfx.lose();
        this.showResult(true, winner, reason);
    }
    showResult(ended, winner = 0, reason = '') {
        const d = this.driver;
        const sim = d.sim;
        const me = sim.players[d.me];
        const won = ended && sim.sameSide(d.me, winner, reason === 'bloc');
        $('resTitle').textContent = won ? 'Kemenangan!' : ended ? `${sim.players[winner]?.name ?? 'Tidak ada'} menang` : 'Kamu tersingkir';
        const why = {
            dominance: 'menguasai lebih dari 60% daratan',
            last: 'menjadi penguasa terakhir',
            bloc: 'menyatukan dunia lewat aliansi & negara boneka',
            time: 'unggul wilayah saat waktu habis',
        };
        $('resSub').textContent = ended
            ? `${won ? (winner === d.me ? 'Kamu' : 'Blokmu') : sim.players[winner]?.name ?? ''} menang dengan ${why[reason] ?? ''} dalam ${clock(sim.tick)}.`
            : `Wilayahmu habis di menit ${clock(sim.tick)}. Permainan masih berlanjut - kamu bisa terus menonton.`;
        const rows = sim
            .ranking()
            .map((p, i) => {
            const me2 = p.id === d.me ? ' class="me"' : '';
            return `<tr${me2}><td>${i + 1}</td><td><span class="dot" style="background:${this.css(p.id)}"></span>${esc(p.name)}</td><td>${p.cells}</td><td>${(p.peakCells / sim.landTotal * 100).toFixed(1)}%</td><td>${Math.floor(p.gold)}</td><td>${p.builtTotal}</td><td>${p.alive ? 'Bertahan' : 'Tersingkir'}</td></tr>`;
        })
            .join('');
        $('resTable').innerHTML = `<thead><tr><th></th><th>Pemain</th><th>Sel</th><th>Puncak</th><th>Emas</th><th>Bangunan</th><th></th></tr></thead><tbody>${rows}</tbody>`;
        $('resWatch').classList.toggle('hidden', ended || !me);
        $('resAgain').classList.toggle('hidden', d.kind !== 'single');
        $('result').classList.remove('hidden');
    }
    // ------------------------------------------------------------------ HUD
    updatePctLabel() {
        $('pctVal').textContent = this.pct + '%';
    }
    updateToggles() {
        $('btnWide').classList.toggle('on', this.wide);
        $('btnFort').classList.toggle('on', this.fortMode);
        $('btnShip').classList.toggle('on', this.shipMode);
        $('btnBuild').classList.toggle('on', this.buildPanelOpen || !!this.buildMode);
        $('btnTech').classList.toggle('on', this.techPanelOpen);
        $('btnNuke').classList.toggle('on', this.nukeMode);
        this.r.fortGhost = this.fortMode;
        this.r.buildGhost = this.buildMode;
        if (!this.shipMode)
            this.r.shipPreview = null;
        if (!this.nukeMode)
            this.r.nukePreview = null;
    }
    updateHud(d) {
        const sim = d.sim;
        const me = sim.players[d.me];
        if (!me)
            return;
        $('troops').textContent = fmt(me.troops);
        $('troopCap').textContent = fmt(me.cap);
        $('troopBar').style.width = Math.min(100, (me.troops / Math.max(1, me.cap)) * 100) + '%';
        const shaken = sim.tick < me.shakenUntil;
        $('income').textContent = `+${me.income.toFixed(1)}/dtk${shaken ? ' (guncang)' : ''}`;
        $('territory').textContent = `${me.cells} sel · ${(sim.share(me) * 100).toFixed(1)}%`;
        $('gold').textContent = fmt(me.gold);
        $('goldIncome').textContent = `+${me.goldIncome.toFixed(1)} emas/dtk`;
        $('builtStats').textContent = `${me.cities} kota · ${me.factories} pabrik`;
        $('buildCount').textContent = String(me.cities + me.factories + me.ports + me.silos + me.sams);
        $('techStats').textContent = `${me.techs.length}/${TECHS.length}`;
        $('techStats').title = me.techs.length ? me.techs.map((id) => TECHS.find((t) => t.id === id)?.label ?? id).join(', ') : 'Belum ada teknologi';
        $('techCount').textContent = me.techs.length ? `${me.techs.length}/${TECHS.length}` : '';
        $('clock').textContent = clock(sim.tick);
        const mor = $('morale');
        mor.textContent = Math.round(me.morale * 100) + '%';
        mor.classList.toggle('low', me.morale < 0.5);
        const lordLine = $('lordLine');
        const vassals = sim.players.filter((q) => q && q.alive && q.lord === me.id).length;
        if (me.lord)
            lordLine.textContent = `Negara boneka ${sim.players[me.lord]?.name ?? ''} · upeti 25%`;
        else if (vassals)
            lordLine.textContent = `Tuan atas ${vassals} negara boneka`;
        lordLine.classList.toggle('hidden', !me.lord && !vassals);
        // wilayah terputus
        let cut = 0;
        if (me.alive && sim.tick % 5 === 0) {
            let old = 0;
            for (let c = 0; c < sim.n; c++)
                if (sim.owner[c] === me.id && !sim.linked[c]) {
                    cut++;
                    if (sim.cutAge[c] > old)
                        old = sim.cutAge[c];
                }
            this.cutCount = cut;
            this.cutOld = old;
        }
        const warn = $('cutWarn');
        $('statCard').classList.toggle('alert', me.alive && (me.capital < 0 || this.cutCount > 0));
        if (me.alive && me.capital < 0) {
            warn.textContent = 'Ibu kota runtuh - memindahkan pusat…';
            warn.classList.remove('hidden');
        }
        else if (me.alive && this.cutCount > 0) {
            warn.textContent = `${this.cutCount} sel terputus dari ibu kota - tanpa pendapatan, rapuh, bisa memberontak${this.cutOld >= 10 ? ` (${this.cutOld} dtk)` : ''}`;
            warn.classList.remove('hidden');
        }
        else
            warn.classList.add('hidden');
        // banner dominasi
        const ban = $('banner');
        if (sim.winner)
            ban.classList.add('hidden');
        else if (sim.domPlayer) {
            const left = Math.max(0, Math.ceil((CFG.domHold - (sim.tick - sim.domSince)) / TPS));
            const p = sim.players[sim.domPlayer];
            ban.textContent = sim.domPlayer === d.me ? `Pertahankan! Dominasi dalam ${left} dtk` : `${p.name} hampir menang - ${left} dtk lagi`;
            ban.classList.toggle('danger', sim.domPlayer !== d.me);
            ban.classList.remove('hidden');
        }
        else
            ban.classList.add('hidden');
        // skill
        this.skill($('btnBlitz'), sim.tick, me.blitzUntil, me.blitzReady, CFG.blitzCd);
        this.skill($('btnShield'), sim.tick, me.shieldUntil, me.shieldReady, CFG.shieldCd);
        const fc = sim.fortCost(me);
        const nf = sim.forts.filter((f) => f.owner === me.id).length;
        $('fortCost').textContent = nf >= CFG.fortMax ? 'maks' : String(fc);
        $('btnFort').disabled = !me.alive || nf >= CFG.fortMax || me.troops < fc;
        const myOffs = sim.offensives.filter((o) => o.owner === me.id);
        $('btnRetreat').disabled = !myOffs.length;
        const nShips = sim.ships.filter((x) => x.owner === me.id).length;
        $('shipCount').textContent = nShips ? `${nShips}/${CFG.maxShips}` : '';
        $('btnShip').disabled = !me.alive || nShips >= CFG.maxShips;
        const cdLeft = Math.max(0, me.nukeReady - sim.tick);
        const nukeCost = sim.nukeCost(me);
        $('btnNuke').disabled = !me.alive || me.silos <= 0;
        $('nukeCd').textContent = me.silos <= 0 ? '-' : cdLeft > 0 ? `${Math.ceil(cdLeft / TPS)}s` : me.gold >= nukeCost ? 'siap' : `${nukeCost}g`;
        $('btnBlitz').disabled = !me.alive || sim.tick < me.blitzReady;
        $('btnShield').disabled = !me.alive || sim.tick < me.shieldReady;
        $('dock').classList.toggle('hidden', !me.alive);
        $('fronts').innerHTML = myOffs
            .map((o) => `<span class="chip"><i class="dot" style="background:${o.target ? this.css(o.target) : '#8a8f87'}"></i>${o.target ? esc(sim.players[o.target].name) : 'Netral'} ${fmt(o.pool)}</span>`)
            .join('');
        // papan peringkat
        const full = sim.ranking();
        const maxShare = Math.max(0.15, sim.share(full[0]));
        const rank = full.filter((p) => p.alive).slice(0, 8);
        if (!rank.some((p) => p.id === d.me))
            rank.push(me);
        const relTag = (p) => {
            if (p.id === d.me)
                return '';
            const k = sim.relKind(d.me, p.id);
            if (k === 'war')
                return '<em class="rel war">perang</em>';
            if (k === 'alliance')
                return '<em class="rel alliance">sekutu</em>';
            if (k === 'nap')
                return '<em class="rel nap">pakta</em>';
            if (k === 'vassal')
                return p.lord === d.me ? '<em class="rel vassal">boneka</em>' : '<em class="rel lord">tuan</em>';
            return '';
        };
        const key = rank.map((p) => p.id + ':' + p.cells + p.alive + relTag(p)).join('|') + d.me;
        if (key !== this.boardKey) {
            this.boardKey = key;
            $('board').innerHTML = rank
                .map((p) => {
                const sh = sim.share(p);
                return `<div class="row${p.id === d.me ? ' me' : ''}${p.alive ? '' : ' dead'}"><i class="dot" style="background:${this.css(p.id)}"></i><span class="nm">${esc(p.name)}${relTag(p)}</span><span class="bar"><i style="width:${(sh / maxShare) * 100}%;background:${this.css(p.id)}"></i></span><span class="pc">${(sh * 100).toFixed(0)}%</span></div>`;
            })
                .join('');
        }
        // lag
        const lag = $('lagBadge');
        lag.classList.toggle('hidden', !(d.kind === 'guest' && d.stall > 1500 && !sim.winner));
        $('btnPause').textContent = d.paused ? 'Lanjut' : 'Jeda';
        $('btnSpeed').textContent = d.speed + '×';
        $('btnMute').textContent = sfx.muted ? 'Suara mati' : 'Suara';
        if (this.buildPanelOpen)
            this.renderBuildPanel(d);
        if (this.techPanelOpen)
            this.renderTechPanel(d);
        this.updateDiplo(d);
        this.updateVote(d);
    }
    cutCount = 0;
    // ------------------------------------------------------------------ diplomasi
    offerText(kind, incoming) {
        switch (kind) {
            case 'peace':
                return incoming ? 'menawarkan perdamaian' : 'perdamaian';
            case 'nap':
                return incoming ? 'menawarkan pakta non agresi' : 'pakta non agresi';
            case 'alliance':
                return incoming ? 'mengajak bersekutu' : 'aliansi';
            case 'vassal':
                return incoming ? 'menuntutmu menjadi negara bonekanya (upeti 25%)' : 'negara boneka';
        }
    }
    openDiplo(focus = 0) {
        if (!this.canAct())
            return;
        this.closeBuildPanel();
        this.closeTechPanel();
        this.diploOpen = true;
        this.diploFocus = focus;
        this.diploKey = '';
        $('diplo').classList.remove('hidden');
        $('diploScrim').classList.remove('hidden');
        this.updateDiplo(this.driver);
        if (focus)
            document.querySelector(`#diploList [data-n="${focus}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    closeDiplo() {
        this.diploOpen = false;
        this.armed = '';
        $('diplo').classList.add('hidden');
        $('diploScrim').classList.add('hidden');
        const head = $('diplo').querySelector('header');
        if (head) {
            head.style.transition = '';
            head.style.transform = '';
        }
    }
    toggleDiplo() {
        if (this.diploOpen)
            this.closeDiplo();
        else
            this.openDiplo();
    }
    updateDiplo(d) {
        const sim = d.sim;
        const me = sim.players[d.me];
        const incoming = sim.offers.filter((o) => o.to === d.me);
        const badge = $('diploBadge');
        badge.textContent = incoming.length ? `(${incoming.length})` : '';
        $('btnDiplo').classList.toggle('alert', incoming.length > 0 && !this.diploOpen);
        $('btnDiplo').disabled = !me.alive;
        if (!this.diploOpen)
            return;
        if (!me.alive)
            return this.closeDiplo();
        const nm = (id) => esc(sim.players[id]?.name ?? '?');
        const dot = (id) => `<i class="dot" style="background:${this.css(id)}"></i>`;
        const offersHtml = incoming
            .map((o) => `<div class="offer"><div>${dot(o.from)} <b>${nm(o.from)}</b> ${this.offerText(o.kind, true)}</div><div class="nact"><button class="primary" data-a="accept" data-oid="${o.id}">Terima</button><button data-a="decline" data-oid="${o.id}">Tolak</button><span class="nmeta" data-until="${o.expires}"></span></div></div>`)
            .join('');
        const label = { war: 'Perang', truce: 'Gencatan', nap: 'Pakta', alliance: 'Sekutu', vassal: 'Boneka', peace: 'Netral' };
        const weight = (id) => (sim.atWar(d.me, id) ? 0 : sim.offers.some((o) => o.to === d.me && o.from === id) ? 1 : 2);
        const others = sim.players.filter((q) => q && q.alive && q.id !== d.me).sort((a, b) => weight(a.id) - weight(b.id) || b.cells - a.cells);
        const nations = others
            .map((n) => {
            const rk = sim.relKind(d.me, n.id);
            const rel = sim.getRel(d.me, n.id);
            const iAmLord = n.lord === d.me;
            const myLord = me.lord === n.id;
            let badgeTxt = label[rk];
            let badgeCls = rk;
            if (rk === 'vassal')
                badgeTxt = iAmLord ? 'Bonekamu' : 'Tuanmu';
            else if (n.lord) {
                badgeTxt = `Boneka ${sim.players[n.lord]?.name ?? ''}`;
                badgeCls = 'vassal';
            }
            const acts = [];
            const offerBtn = (k, text) => {
                const err = sim.offerError(d.me, n.id, k);
                if (!err)
                    acts.push(`<button data-a="offer" data-k="${k}" data-id="${n.id}">${text}</button>`);
                else if (err.startsWith('Tawaran masih') || err.startsWith('Baru saja'))
                    acts.push(`<button disabled title="${esc(err)}">${text}</button>`);
            };
            const risky = (a, text) => {
                const armed = this.armed === `${a}:${n.id}`;
                acts.push(`<button class="danger${armed ? ' armed' : ''}" data-a="${a}" data-id="${n.id}">${armed ? 'Yakin?' : text}</button>`);
            };
            const plain = (a, text) => {
                acts.push(`<button data-a="${a}" data-id="${n.id}">${text}</button>`);
            };
            if (!me.lord) {
                if (rk === 'war') {
                    offerBtn('peace', 'Tawarkan damai');
                    risky('surrender', 'Menyerah');
                    offerBtn('vassal', 'Jadikan boneka');
                }
                else if (rk === 'peace' || rk === 'truce' || rk === 'nap') {
                    if (rk === 'peace' && sim.canDeclareWar(d.me, n.id) === '')
                        risky('war', 'Nyatakan perang');
                    if (rk !== 'nap')
                        offerBtn('nap', 'Pakta non agresi');
                    offerBtn('alliance', 'Ajak bersekutu');
                    offerBtn('vassal', 'Jadikan boneka');
                    if (rk === 'nap')
                        plain('break', 'Akhiri pakta');
                }
                else if (rk === 'alliance')
                    plain('break', 'Putus aliansi');
                else if (rk === 'vassal' && iAmLord)
                    plain('break', 'Lepaskan');
            }
            else if (myLord)
                risky('war', 'Merdeka (perang)');
            if (rk !== 'war' && me.gold >= 50)
                plain('gift', 'Kirim 50 emas');
            const pending = sim.offers.filter((o) => o.from === d.me && o.to === n.id).map((o) => this.offerText(o.kind, false));
            const until = rel && rel.until ? ` · <span data-until="${rel.until}"></span>` : '';
            const meta = `Pasukan <span data-troops="${n.id}"></span> · Moral ${Math.round(n.morale * 100)}%${until}${pending.length ? ` · <span class="wait">Menunggu: ${pending.join(', ')}</span>` : ''}`;
            return `<div class="nation${this.diploFocus === n.id ? ' focus' : ''}" data-n="${n.id}"><div class="nhead">${dot(n.id)}<b>${nm(n.id)}</b><span class="pc">${(sim.share(n) * 100).toFixed(0)}%</span><span class="badge ${badgeCls}">${badgeTxt}</span></div><div class="nmeta">${meta}</div>${acts.length ? `<div class="nact">${acts.join('')}</div>` : ''}</div>`;
        })
            .join('');
        const note = me.lord ? `<div class="empty">Kamu negara boneka - ikut berperang bersama tuanmu. Hanya "Merdeka" yang bisa kamu lakukan.</div>` : '';
        const html = offersHtml + '\u0001' + (nations || '<div class="empty">Tidak ada negara lain.</div>') + note;
        if (html !== this.diploKey) {
            this.diploKey = html;
            const [a, b] = html.split('\u0001');
            $('diploOffers').innerHTML = a;
            $('diploList').innerHTML = b;
        }
        document.querySelectorAll('#diplo [data-troops]').forEach((el) => (el.textContent = fmt(sim.players[Number(el.dataset.troops)]?.troops ?? 0)));
        document.querySelectorAll('#diplo [data-until]').forEach((el) => (el.textContent = Math.max(0, Math.ceil((Number(el.dataset.until) - sim.tick) / TPS)) + ' dtk'));
    }
    onDiploClick(e) {
        const b = e.target.closest('button[data-a]');
        const d = this.driver;
        if (!b || b.disabled || !d || !this.canAct())
            return;
        const a = b.dataset.a;
        const id = Number(b.dataset.id);
        if (a === 'war' || a === 'surrender') {
            const key = `${a}:${id}`;
            if (this.armed !== key) {
                // Klik pertama hanya "mengunci"; klik kedua (dalam 3 dtk) mengeksekusi.
                this.armed = key;
                this.diploKey = '';
                window.clearTimeout(this.armTimer);
                this.armTimer = window.setTimeout(() => {
                    this.armed = '';
                    this.diploKey = '';
                }, 3000);
                sfx.click();
                return;
            }
            this.armed = '';
            this.diploKey = '';
        }
        sfx.click();
        switch (a) {
            case 'war':
                this.act({ t: 'war', p: d.me, target: id });
                break;
            case 'surrender':
                this.act({ t: 'surrender', p: d.me, target: id });
                break;
            case 'break':
                this.act({ t: 'break', p: d.me, target: id });
                break;
            case 'offer':
                this.act({ t: 'offer', p: d.me, target: id, kind: b.dataset.k });
                break;
            case 'gift':
                this.act({ t: 'gift', p: d.me, target: id, amount: 50 });
                if (d.sim.players[d.me].gold >= 50)
                    toast(`Mengirim 50 emas ke ${d.sim.players[id].name}`, 'info');
                break;
            case 'accept':
            case 'decline':
                this.act({ t: 'reply', p: d.me, id: Number(b.dataset.oid), accept: a === 'accept' });
                break;
        }
    }
    // ------------------------------------------------------------------ voting kemenangan
    doVote(end) {
        const d = this.driver;
        if (!d || this.demo || !d.sim.vote)
            return;
        const me = d.sim.players[d.me];
        if (!me || !me.alive || me.kind !== 'human')
            return;
        sfx.click();
        this.act({ t: 'vote', p: d.me, end });
    }
    updateVote(d) {
        const sim = d.sim;
        const v = sim.vote;
        const el = $('votePanel');
        if (!v || sim.winner) {
            el.classList.add('hidden');
            this.voteKey = '';
            return;
        }
        const me = sim.players[d.me];
        const voters = sim.voters();
        const isVoter = !!me && me.alive && me.kind === 'human';
        const isLeader = v.leader === d.me;
        const mine = v.ballots[d.me];
        const leader = sim.players[v.leader];
        const others = voters.filter((x) => x.id !== v.leader).length;
        const key = `${v.leader}|${isVoter}|${mine}|${voters.length}`;
        if (key !== this.voteKey) {
            this.voteKey = key;
            const who = isLeader ? 'Kamu menguasai' : `<b>${esc(leader.name)}</b> menguasai`;
            let body;
            if (!isVoter)
                body = '<p>Menunggu pemain memutuskan…</p>';
            else if (isLeader)
                body = `<p>Akhiri permainan dengan kemenanganmu, atau terus berjuang?${others ? ' Kemenangan juga butuh persetujuan mayoritas pemain lain.' : ' Bot tidak ikut memilih - keputusan di tanganmu.'}</p><div class="vrow"><button data-v="1" class="${mine === true ? 'on' : ''}">Menang sekarang</button><button data-v="0" class="${mine === false ? 'on' : ''}">Lanjut bermain</button></div>`;
            else
                body = `<p>Menyerah dan biarkan ${esc(leader.name)} menang, atau lanjut melawan?${leader.kind === 'human' ? ' (Pemimpin juga harus memilih menang.)' : ' Bot tidak ikut memilih.'}</p><div class="vrow"><button data-v="1" class="${mine === true ? 'on' : ''}">Menyerah - biarkan menang</button><button data-v="0" class="${mine === false ? 'on' : ''}">Lanjut melawan</button></div>`;
            el.innerHTML = `<h4>Voting kemenangan</h4><p style="margin-bottom:6px">${who} <b id="voteShare"></b> daratan.</p>${body}<div class="vmeta">Suara masuk <span id="voteDone"></span> · sisa <span id="voteLeft"></span></div>`;
        }
        $('voteShare').textContent = Math.round((sim.blocCells(v.leader) / sim.landTotal) * 100) + '%';
        $('voteDone').textContent = `${voters.filter((x) => x.id in v.ballots).length}/${voters.length}`;
        $('voteLeft').textContent = Math.max(0, Math.ceil((v.endsAt - sim.tick) / TPS)) + ' dtk';
        el.classList.remove('hidden');
    }
    skill(btn, tick, until, ready, cd) {
        const active = tick < until;
        btn.classList.toggle('active', active);
        const f = tick < ready ? Math.min(1, (ready - tick) / cd) : 0;
        btn.style.setProperty('--cd', String(active ? 0 : f));
    }
    // ------------------------------------------------------------------ perintah
    canAct() {
        const d = this.driver;
        if (!d || this.demo || d.sim.winner)
            return false;
        const me = d.sim.players[d.me];
        return !!me && me.alive;
    }
    act(c) {
        this.driver.submit(c);
    }
    doBlitz() {
        if (!this.canAct())
            return;
        const me = this.driver.sim.players[this.driver.me];
        if (this.driver.sim.tick < me.blitzReady)
            return toast('Blitz masih pendinginan', 'warn');
        sfx.ability();
        this.act({ t: 'blitz', p: this.driver.me });
    }
    doShield() {
        if (!this.canAct())
            return;
        const me = this.driver.sim.players[this.driver.me];
        if (this.driver.sim.tick < me.shieldReady)
            return toast('Perisai masih pendinginan', 'warn');
        sfx.shield();
        this.act({ t: 'shield', p: this.driver.me });
    }
    doRetreat() {
        if (!this.canAct())
            return;
        sfx.click();
        this.act({ t: 'retreat', p: this.driver.me });
        toast('Pasukan ditarik mundur', 'info');
    }
    toggleShip() {
        if (!this.canAct())
            return;
        this.closeDiplo();
        this.shipMode = !this.shipMode;
        if (this.shipMode) {
            this.fortMode = false;
            this.nukeMode = false;
            this.buildMode = null;
            this.closeBuildPanel();
            this.closeTechPanel();
        }
        this.updateToggles();
        if (this.shipMode)
            toast(`Ketuk pantai tujuan di seberang laut (maks ${this.driver.sim.map.shipRange} sel dari pesisirmu)`, 'info');
    }
    /** Pratinjau rute kapal saat mouse melayang di atas sel (mode Kapal). */
    updateShipPreview(cell) {
        const d = this.driver;
        if (!this.shipMode || !d || cell < 0) {
            this.r.shipPreview = null;
            return;
        }
        const me = d.sim.players[d.me];
        const plan = me && !d.sim.shipError(me, cell) ? d.sim.shipPlan(d.me, cell) : null;
        this.r.shipPreview = { src: plan ? plan.src : -1, dst: cell, ok: !!plan };
    }
    /** Pratinjau bangunan/nuklir + tooltip info sel saat mouse melayang. */
    updateHover(cell, sx = -1, sy = -1) {
        const d = this.driver;
        if (!d || this.demo)
            return;
        const sim = d.sim;
        const me = sim.players[d.me];
        if (this.buildMode && cell >= 0 && me) {
            this.r.buildGhost = this.buildMode;
            this.r.buildGhostOk = !sim.buildError(me, cell, this.buildMode);
        }
        else
            this.r.buildGhost = null;
        if (this.nukeMode && cell >= 0 && me) {
            this.r.nukePreview = { idx: cell, ok: !sim.nukeError(me, cell) };
        }
        else
            this.r.nukePreview = null;
        this.updateShipPreview(cell);
        this.updateTip(cell, sx, sy);
    }
    updateTip(cell, sx, sy) {
        const tip = $('tip');
        const d = this.driver;
        if (!d || cell < 0 || sx < 0) {
            tip.classList.add('hidden');
            this.tipKey = '';
            return;
        }
        const sim = d.sim;
        const me = sim.players[d.me];
        const owner = sim.owner[cell];
        const feat = sim.feat[cell];
        const b = sim.buildings.find((x) => x.idx === cell);
        const parts = [];
        parts.push(owner ? `<b>${esc(sim.players[owner].name)}</b>` : 'Netral');
        parts.push(['Laut', 'Daratan', 'Hutan', 'Gunung', 'Selat'][sim.terrain[cell]] ?? '');
        if (b)
            parts.push(`${esc(BUILD_DEFS[b.kind].label)}${b.readyAt > sim.tick ? ' (dibangun)' : ''}`);
        else if (feat === F_CAPITAL)
            parts.push('Ibu kota');
        else if (feat === F_MINE)
            parts.push('Tambang');
        else if (feat === F_FORT)
            parts.push('Benteng');
        if (sim.fallout[cell] > 0)
            parts.push(`☢ Radiasi ${sim.fallout[cell]}s`);
        if (me && owner === d.me && this.buildMode) {
            const err = sim.buildError(me, cell, this.buildMode);
            parts.push(err ? `<em>${esc(err)}</em>` : `<em class="ok">${esc(BUILD_DEFS[this.buildMode].label)} · ${sim.buildCost(me, this.buildMode)} emas</em>`);
        }
        if (me && this.nukeMode) {
            const err = sim.nukeError(me, cell);
            parts.push(err ? `<em>${esc(err)}</em>` : `<em class="ok">Nuklir · ${sim.nukeCost(me)} emas</em>`);
        }
        const html = parts.filter(Boolean).join(' · ');
        if (html !== this.tipKey) {
            this.tipKey = html;
            tip.innerHTML = html;
        }
        tip.classList.remove('hidden');
        const w = tip.offsetWidth || 180;
        const h = tip.offsetHeight || 40;
        tip.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, sx + 16)) + 'px';
        tip.style.top = Math.max(6, Math.min(window.innerHeight - h - 6, sy + 16)) + 'px';
    }
    launchShip(cell) {
        const d = this.driver;
        const sim = d.sim;
        const ow = sim.owner[cell];
        if (ow && !sim.atWar(d.me, ow)) {
            sfx.error();
            toast(`Belum berperang dengan ${sim.players[ow].name} - nyatakan perang dulu`, 'warn');
            this.openDiplo(ow);
            return;
        }
        const err = sim.shipError(sim.players[d.me], cell);
        if (err) {
            sfx.error();
            toast(err, 'warn');
            return;
        }
        this.shipMode = false;
        this.updateToggles();
        this.act({ t: 'ship', p: d.me, idx: cell, pct: this.pct });
        sfx.send();
        this.buzz(18);
        this.r.pulse(cell, this.css(d.me));
        toast('Armada berlayar…', 'info');
    }
    /** Getar singkat di perangkat sentuh (bila didukung). */
    buzz(ms) {
        try {
            navigator.vibrate?.(ms);
        }
        catch {
            /* abaikan */
        }
    }
    toggleFort() {
        if (!this.canAct())
            return;
        this.closeDiplo();
        this.shipMode = false;
        this.nukeMode = false;
        this.buildMode = null;
        this.closeBuildPanel();
        this.closeTechPanel();
        this.fortMode = !this.fortMode;
        this.updateToggles();
        if (this.fortMode)
            toast('Ketuk sel wilayahmu untuk benteng (tekan Benteng lagi untuk batal)', 'info');
    }
    // ------------------------------------------------------------------ bangun & nuklir
    toggleBuildPanel() {
        if (!this.canAct())
            return;
        this.closeDiplo();
        if (this.buildPanelOpen)
            return this.closeBuildPanel();
        this.closeTechPanel();
        this.buildPanelOpen = true;
        this.shipMode = false;
        this.fortMode = false;
        this.nukeMode = false;
        this.r.buildGhost = null;
        this.r.nukePreview = null;
        this.renderBuildPanel(this.driver);
        $('buildPanel').classList.remove('hidden');
        this.updateToggles();
        sfx.click();
    }
    closeBuildPanel() {
        this.buildPanelOpen = false;
        this.buildMode = null;
        this.buildKey = '';
        $('buildPanel').classList.add('hidden');
        this.r.buildGhost = null;
        this.updateToggles();
    }
    selectBuild(kind) {
        if (!this.canAct() || !BUILD_DEFS[kind])
            return;
        this.buildMode = this.buildMode === kind ? null : kind;
        if (this.buildMode) {
            this.shipMode = false;
            this.fortMode = false;
            this.nukeMode = false;
            this.r.nukePreview = null;
            toast(`Ketuk sel wilayahmu untuk ${BUILD_DEFS[kind].label}`, 'info');
        }
        this.buildKey = '';
        this.renderBuildPanel(this.driver);
        this.updateToggles();
        sfx.click();
    }
    renderBuildPanel(d) {
        const sim = d.sim;
        const me = sim.players[d.me];
        if (!me)
            return;
        const key = `${me.cities}|${me.factories}|${me.ports}|${me.silos}|${me.sams}|${this.buildMode}`;
        if (key !== this.buildKey) {
            this.buildKey = key;
            const cards = BUILD_KINDS.map((kind) => {
                const def = BUILD_DEFS[kind];
                const n = sim.builtCount(d.me, kind);
                const max = sim.maxFor(kind);
                const cost = sim.buildCost(me, kind);
                const disabled = n >= max || me.gold < cost || !me.alive;
                const on = this.buildMode === kind;
                const tag = n >= max ? 'maks' : `${cost} emas`;
                return `<button type="button" class="bcard${on ? ' on' : ''}${disabled ? ' off' : ''}" data-b="${kind}"${disabled ? ' disabled' : ''}><span class="bico b-${kind}">${esc(def.short)}</span><span class="bmeta"><b>${esc(def.label)}</b><small>${n}/${max} · ${tag}</small></span><span class="bdesc">${esc(def.desc)}</span></button>`;
            }).join('');
            $('buildList').innerHTML = cards;
        }
        // Perbarui status mampu-beli tanpa membangun ulang DOM (agar klik tidak terganggu).
        $('buildList')
            .querySelectorAll('button[data-b]')
            .forEach((el) => {
            const kind = el.dataset.b;
            const off = sim.builtCount(d.me, kind) >= sim.maxFor(kind) || me.gold < sim.buildCost(me, kind) || !me.alive;
            el.disabled = off;
            el.classList.toggle('off', off);
        });
    }
    // ------------------------------------------------------------------ riset
    toggleTechPanel() {
        if (!this.canAct())
            return;
        if (this.techPanelOpen)
            return this.closeTechPanel();
        this.techPanelOpen = true;
        this.shipMode = false;
        this.fortMode = false;
        this.nukeMode = false;
        this.buildMode = null;
        this.closeBuildPanel();
        this.closeDiplo();
        this.r.buildGhost = null;
        this.r.nukePreview = null;
        this.techKey = '';
        this.renderTechPanel(this.driver);
        $('techPanel').classList.remove('hidden');
        this.updateToggles();
        sfx.click();
    }
    closeTechPanel() {
        if (!this.techPanelOpen)
            return;
        this.techPanelOpen = false;
        this.techKey = '';
        $('techPanel').classList.add('hidden');
        this.updateToggles();
    }
    researchTech(tech) {
        const d = this.driver;
        if (!d || !this.canAct())
            return;
        const err = d.sim.researchError(d.sim.players[d.me], tech);
        if (err) {
            sfx.error();
            toast(err, 'warn');
            return;
        }
        this.act({ t: 'tech', p: d.me, tech });
        sfx.click();
        this.buzz(8);
    }
    renderTechPanel(d) {
        const sim = d.sim;
        const me = sim.players[d.me];
        if (!me)
            return;
        const key = `${me.techs.join('|')}|${me.alive}`;
        if (key !== this.techKey) {
            this.techKey = key;
            const cards = TECHS.map((def) => {
                const owned = me.techs.includes(def.id);
                const cost = sim.researchCost(def.id);
                const poor = me.gold < cost;
                const off = owned || poor || !me.alive;
                const tag = owned ? 'Sudah diteliti' : `${cost} emas`;
                return `<button type="button" class="bcard tcard${owned ? ' done' : ''}${off ? ' off' : ''}" data-tech="${def.id}"${owned || !me.alive ? ' disabled' : ''}><span class="bico t-${def.id}">${esc(def.icon ?? def.label.slice(0, 4))}</span><span class="bmeta"><b>${esc(def.label)}</b><small>${tag}</small></span><span class="bdesc">${esc(def.blurb)}</span></button>`;
            }).join('');
            $('techList').innerHTML = cards;
        }
        $('techList')
            .querySelectorAll('button[data-tech]')
            .forEach((el) => {
            const id = el.dataset.tech;
            const def = TECHS.find((t) => t.id === id);
            const owned = me.techs.includes(id);
            const cost = sim.researchCost(id);
            const poor = me.gold < cost;
            const off = owned || poor || !me.alive;
            el.disabled = owned || !me.alive;
            el.classList.toggle('off', off);
            el.setAttribute('aria-disabled', String(off));
            el.title = owned ? 'Sudah diteliti' : poor ? `Emas kurang (butuh ${cost})` : def?.blurb ?? '';
        });
    }
    toggleNuke() {
        if (!this.canAct())
            return;
        this.closeDiplo();
        if (!this.nukeMode) {
            const me = this.driver.sim.players[this.driver.me];
            if (me.silos <= 0) {
                toast('Butuh Silo Rudal yang sudah selesai untuk meluncurkan nuklir', 'warn');
                return;
            }
        }
        this.nukeMode = !this.nukeMode;
        if (this.nukeMode) {
            this.shipMode = false;
            this.fortMode = false;
            this.buildMode = null;
            this.closeBuildPanel();
            this.closeTechPanel();
            toast(`Ketuk target nuklir - ${this.driver.sim.nukeCost(this.driver.sim.players[this.driver.me])} emas, radius ${CFG.nukeRadius} sel`, 'info');
        }
        this.r.buildGhost = null;
        this.r.nukePreview = null;
        this.updateToggles();
        sfx.click();
    }
    clickCell(cell, shift) {
        const d = this.driver;
        if (!d || !this.canAct() || cell < 0)
            return;
        const sim = d.sim;
        const me = sim.players[d.me];
        if (this.buildMode) {
            const kind = this.buildMode;
            const err = sim.buildError(me, cell, kind);
            if (err) {
                sfx.error();
                toast(err, 'warn');
                return;
            }
            this.act({ t: 'build', p: d.me, idx: cell, kind });
            this.buildMode = null;
            this.buildKey = '';
            this.r.buildGhost = null;
            this.updateToggles();
            sfx.build();
            this.buzz(14);
            this.r.pulse(cell, '#8ee6a0');
            return;
        }
        if (this.nukeMode) {
            const err = sim.nukeError(me, cell);
            if (err) {
                sfx.error();
                toast(err, 'warn');
                return;
            }
            this.act({ t: 'nuke', p: d.me, idx: cell });
            this.nukeMode = false;
            this.r.nukePreview = null;
            this.updateToggles();
            sfx.alarm();
            this.buzz([20, 40, 20]);
            this.r.pulse(cell, '#ff7a6b');
            return;
        }
        if (this.fortMode) {
            this.fortMode = false;
            this.updateToggles();
            if (sim.owner[cell] !== d.me)
                return toast('Benteng hanya di wilayahmu', 'warn');
            if (sim.feat[cell] !== 0)
                return toast('Sel ini sudah terpakai', 'warn');
            this.act({ t: 'fort', p: d.me, idx: cell });
            this.r.pulse(cell, '#ffd35c');
            return;
        }
        if (sim.terrain[cell] === T_WATER)
            return toast('Itu laut - tidak bisa diserang', 'warn');
        if (sim.owner[cell] === d.me)
            return;
        // Daratan lain yang belum kita pijak (atau mode Kapal aktif): berlayar, bukan merambah lewat darat.
        if (this.shipMode || !sim.ownsLandmass(d.me, sim.landComp[cell]))
            return this.launchShip(cell);
        const ow = sim.owner[cell];
        if (ow && !sim.atWar(d.me, ow) && sim.frontier(d.me, ow, cell, false, 1) > 0) {
            sfx.error();
            toast(`Belum berperang dengan ${sim.players[ow].name} - nyatakan perang dulu`, 'warn');
            this.openDiplo(ow);
            return;
        }
        this.act({ t: 'atk', p: d.me, idx: cell, pct: this.pct, wide: this.wide || shift });
        sfx.send();
        this.buzz(8);
        this.r.pulse(cell, this.css(d.me));
    }
    // ------------------------------------------------------------------ input
    bind() {
        if (this.bound)
            return;
        this.bound = true;
        const cv = this.r.canvas;
        cv.addEventListener('contextmenu', (e) => e.preventDefault());
        cv.addEventListener('pointerdown', (e) => {
            sfx.unlock();
            // Ketukan di peta saat panel diplomasi terbuka hanya menutup panel, tidak ikut menyerang.
            if (this.diploOpen) {
                this.closeDiplo();
                return;
            }
            cv.setPointerCapture(e.pointerId);
            this.closePopovers();
            this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY, button: e.button, moved: false });
            if (this.pointers.size === 2)
                this.pinch = this.pinchDist();
        });
        cv.addEventListener('pointermove', (e) => {
            const p = this.pointers.get(e.pointerId);
            if (!p) {
                if (!this.demo) {
                    this.r.hover = this.r.screenToCell(e.offsetX, e.offsetY);
                    this.updateHover(this.r.hover, e.clientX, e.clientY);
                }
                return;
            }
            const dx = e.offsetX - p.x;
            const dy = e.offsetY - p.y;
            p.x = e.offsetX;
            p.y = e.offsetY;
            if (this.pointers.size === 2) {
                const dist = this.pinchDist();
                const mid = this.pinchMid();
                if (this.pinch > 0 && dist > 0)
                    this.r.zoomAt(mid.x, mid.y, dist / this.pinch);
                // geser peta mengikuti titik tengah kedua jari
                if (this.pinchMidPrev) {
                    this.r.camera.x -= (mid.x - this.pinchMidPrev.x) / this.r.camera.z;
                    this.r.camera.y -= (mid.y - this.pinchMidPrev.y) / this.r.camera.z;
                    this.r.clampCamera();
                }
                this.pinchMidPrev = mid;
                this.pinch = dist;
                p.moved = true;
                return;
            }
            // Jari butuh ambang geser lebih besar daripada mouse agar ketukan tidak dianggap seretan.
            if (!p.moved && Math.hypot(e.offsetX - p.sx, e.offsetY - p.sy) > (e.pointerType === 'mouse' ? 6 : 11))
                p.moved = true;
            if (p.moved) {
                this.r.camera.x -= dx / this.r.camera.z;
                this.r.camera.y -= dy / this.r.camera.z;
                this.r.clampCamera();
            }
            if (e.pointerType === 'mouse') {
                this.r.hover = this.r.screenToCell(e.offsetX, e.offsetY);
                this.updateHover(this.r.hover, e.clientX, e.clientY);
            }
        });
        const up = (e) => {
            const p = this.pointers.get(e.pointerId);
            this.pointers.delete(e.pointerId);
            if (this.pointers.size < 2) {
                this.pinch = 0;
                this.pinchMidPrev = null;
            }
            if (p && !p.moved && p.button === 0 && !this.demo)
                this.clickCell(this.r.screenToCell(e.offsetX, e.offsetY), e.shiftKey);
        };
        cv.addEventListener('pointerup', up);
        cv.addEventListener('pointercancel', (e) => {
            this.pointers.delete(e.pointerId);
            this.pinch = 0;
            this.pinchMidPrev = null;
        });
        cv.addEventListener('pointerleave', () => {
            if (!this.pointers.size) {
                this.r.hover = -1;
                $('tip').classList.add('hidden');
                this.r.buildGhost = null;
                this.r.nukePreview = null;
            }
        });
        cv.addEventListener('wheel', (e) => {
            if (this.demo)
                return;
            e.preventDefault();
            this.r.zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.18 : 1 / 1.18);
        }, { passive: false });
        window.addEventListener('resize', () => {
            this.r.resize();
            this.r.clampCamera();
        });
        window.addEventListener('orientationchange', () => setTimeout(() => this.r.resize(), 250));
        window.addEventListener('keydown', (e) => this.onKey(e, true));
        window.addEventListener('keyup', (e) => this.onKey(e, false));
        window.addEventListener('blur', () => this.keys.clear());
        $('pct').addEventListener('input', (e) => {
            this.pct = Number(e.target.value);
            this.updatePctLabel();
        });
        $('btnWide').addEventListener('click', () => {
            this.wide = !this.wide;
            this.updateToggles();
        });
        $('btnFort').addEventListener('click', () => this.toggleFort());
        $('btnShip').addEventListener('click', () => this.toggleShip());
        $('btnBuild').addEventListener('click', () => this.toggleBuildPanel());
        $('btnTech').addEventListener('click', () => this.toggleTechPanel());
        $('btnNuke').addEventListener('click', () => this.toggleNuke());
        $('buildClose').addEventListener('click', () => this.closeBuildPanel());
        $('buildList').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-b]');
            if (b && !b.disabled)
                this.selectBuild(b.dataset.b);
        });
        $('techClose').addEventListener('click', () => this.closeTechPanel());
        $('techList').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-tech]');
            if (b && !b.disabled)
                this.researchTech(b.dataset.tech);
        });
        const fs = $('btnFull');
        if (!document.documentElement.requestFullscreen)
            fs.remove();
        else
            fs.addEventListener('click', () => {
                this.closePopovers();
                if (document.fullscreenElement)
                    void document.exitFullscreen();
                else
                    void document.documentElement.requestFullscreen().catch(() => undefined);
            });
        $('btnBlitz').addEventListener('click', () => this.doBlitz());
        $('btnShield').addEventListener('click', () => this.doShield());
        $('btnRetreat').addEventListener('click', () => this.doRetreat());
        $('btnDiplo').addEventListener('click', () => this.toggleDiplo());
        $('diploClose').addEventListener('click', () => this.closeDiplo());
        $('diplo').addEventListener('click', (e) => this.onDiploClick(e));
        // Di HP panel diplomasi menutupi dock: ketuk area gelap di luar panel untuk menutup.
        $('diploScrim').addEventListener('click', () => this.closeDiplo());
        document.addEventListener('pointerdown', (e) => {
            const t = e.target;
            if (!t)
                return;
            if (this.diploOpen && !t.closest('#diplo') && !t.closest('#btnDiplo') && !t.closest('#diploScrim'))
                this.closeDiplo();
            if (!t.closest('#side') && !t.closest('#btnMore') && !t.closest('#btnBoard'))
                this.closePopovers();
            if (!t.closest('#statCard'))
                $('statCard').classList.remove('open');
        });
        // Geser header panel ke bawah untuk menutup (ramah satu tangan di HP).
        const dhead = $('diplo').querySelector('header');
        let drag = null;
        const endDrag = (e) => {
            if (!drag || drag.id !== e.pointerId)
                return;
            const dy = e.clientY - drag.y;
            const dx = e.clientX - drag.x;
            drag = null;
            dhead.style.transition = 'transform 0.15s ease-out';
            dhead.style.transform = '';
            if (dy > 56 && dy > Math.abs(dx) * 1.2)
                this.closeDiplo();
        };
        dhead.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button'))
                return;
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
            dhead.setPointerCapture(e.pointerId);
        });
        dhead.addEventListener('pointermove', (e) => {
            if (!drag || drag.id !== e.pointerId)
                return;
            const dy = e.clientY - drag.y;
            const dx = e.clientX - drag.x;
            if (dy > 0 && dy > Math.abs(dx)) {
                dhead.style.transition = 'none';
                dhead.style.transform = `translateY(${Math.min(dy, 150)}px)`;
            }
        });
        dhead.addEventListener('pointerup', endDrag);
        dhead.addEventListener('pointercancel', endDrag);
        $('votePanel').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-v]');
            if (b)
                this.doVote(b.dataset.v === '1');
        });
        $('btnHome').addEventListener('click', () => this.goHome());
        // HUD ringkas (HP): ⋯ = menu sistem, Skor = papan peringkat, Peta = minimap, kartu = detail, ▾ = ciutkan dock
        const side = $('side');
        $('btnMore').addEventListener('click', () => {
            side.classList.toggle('menu');
            side.classList.remove('board');
        });
        $('btnBoard').addEventListener('click', () => {
            side.classList.toggle('board');
            side.classList.remove('menu');
        });
        $('btnMini').addEventListener('click', () => $('mini').classList.toggle('show'));
        $('sysBtns').addEventListener('click', (e) => {
            if (e.target.closest('button'))
                side.classList.remove('menu');
        });
        $('statCard').addEventListener('click', () => $('statCard').classList.toggle('open'));
        $('dockToggle').addEventListener('click', () => {
            const min = $('dock').classList.toggle('min');
            $('dockToggle').textContent = min ? '▴' : '▾';
        });
        $('btnMute').addEventListener('click', () => {
            sfx.setMuted(!sfx.muted);
            sfx.click();
        });
        $('btnPause').addEventListener('click', () => this.togglePause());
        $('btnSpeed').addEventListener('click', () => {
            const d = this.driver;
            if (d)
                d.speed = d.speed >= 3 ? 1 : d.speed + 1;
        });
        $('btnMenu').addEventListener('click', () => this.openPause());
        $('pauseResume').addEventListener('click', () => this.closePause());
        $('pauseExit').addEventListener('click', () => this.cb.onExit());
        $('resMenu').addEventListener('click', () => this.cb.onExit());
        $('resAgain').addEventListener('click', () => this.cb.onRematch());
        $('resWatch').addEventListener('click', () => {
            this.watching = true;
            $('result').classList.add('hidden');
        });
        this.mini.addEventListener('pointerdown', (e) => this.miniMove(e));
        this.mini.addEventListener('pointermove', (e) => {
            if (e.buttons)
                this.miniMove(e);
        });
    }
    closePopovers() {
        $('side').classList.remove('menu', 'board');
    }
    miniMove(e) {
        const d = this.driver;
        if (!d)
            return;
        const rect = this.mini.getBoundingClientRect();
        this.r.camera.x = ((e.clientX - rect.left) / rect.width) * d.sim.w;
        this.r.camera.y = ((e.clientY - rect.top) / rect.height) * d.sim.h;
        this.r.clampCamera();
    }
    pinchDist() {
        const pts = [...this.pointers.values()];
        return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
    pinchMid() {
        const pts = [...this.pointers.values()];
        return { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    }
    goHome() {
        const d = this.driver;
        if (!d)
            return;
        const me = d.sim.players[d.me];
        if (me && me.capital >= 0)
            this.r.fit(me.capital);
        else
            this.r.fit();
    }
    togglePause() {
        const d = this.driver;
        if (!d || d.kind !== 'single')
            return;
        d.paused = !d.paused;
    }
    openPause() {
        if (this.driver?.kind === 'single')
            this.driver.paused = true;
        $('pause').classList.remove('hidden');
    }
    closePause() {
        if (this.driver?.kind === 'single')
            this.driver.paused = false;
        $('pause').classList.add('hidden');
    }
    onKey(e, down) {
        if (this.demo || !this.driver)
            return;
        const tag = e.target?.tagName;
        if (tag === 'INPUT' && e.target.type !== 'range')
            return;
        const k = e.key.toLowerCase();
        if (down)
            this.keys.add(k);
        else
            this.keys.delete(k);
        if (!down || e.repeat || e.ctrlKey || e.metaKey)
            return;
        if (k >= '0' && k <= '9') {
            this.pct = k === '0' ? 100 : Number(k) * 10;
            $('pct').value = String(this.pct);
            this.updatePctLabel();
        }
        else if (k === 'q')
            this.doBlitz();
        else if (k === 'e')
            this.doShield();
        else if (k === 'b')
            this.toggleFort();
        else if (k === 'v')
            this.toggleShip();
        else if (k === 'g')
            this.toggleBuildPanel();
        else if (k === 'r')
            this.toggleTechPanel();
        else if (k === 'n')
            this.toggleNuke();
        else if (k === 'x')
            this.doRetreat();
        else if (k === 't')
            this.toggleDiplo();
        else if (k === 'f')
            this.goHome();
        else if (k === 'm')
            sfx.setMuted(!sfx.muted);
        else if (k === ' ') {
            e.preventDefault();
            this.togglePause();
        }
        else if (k === '+' || k === '=')
            this.r.zoomAt(this.r.viewW / 2, this.r.viewH / 2, 1.2);
        else if (k === '-')
            this.r.zoomAt(this.r.viewW / 2, this.r.viewH / 2, 1 / 1.2);
        else if (k === 'escape') {
            if (this.diploOpen)
                this.closeDiplo();
            else if (this.buildMode) {
                this.buildMode = null;
                this.buildKey = '';
                if (this.driver)
                    this.renderBuildPanel(this.driver);
                this.updateToggles();
            }
            else if (this.buildPanelOpen)
                this.closeBuildPanel();
            else if (this.techPanelOpen)
                this.closeTechPanel();
            else if (this.nukeMode || this.fortMode || this.shipMode) {
                this.nukeMode = false;
                this.fortMode = false;
                this.shipMode = false;
                this.updateToggles();
            }
            else if ($('pause').classList.contains('hidden'))
                this.openPause();
            else
                this.closePause();
        }
    }
}
