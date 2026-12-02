// Full-game scripted playthrough against the real engine (monsters, darkness damage, timers all live).
require('../web/levels.js');
const { Game, DIR } = require('../web/js/core.js');
const g = new Game(globalThis.GO_DATA);
const DT = 1 / 60;
let log = [], minHp = 99, hurts = 0, dissolved = 0, events = {};

function pump() {
  for (const e of g.drain()) {
    events[e.type] = (events[e.type] || 0) + 1;
    if (e.type === 'dialog' || e.type === 'note' || e.type === 'minigame') { /* UI would pause; skip instantly */ }
    if (e.type === 'msg') log.push(`  [${g.save.cur}] ${e.text}`);
    if (e.type === 'hurt') { hurts++; if (g.save.cur === 'tower') log.push(`  hurt(${e.why}) hp=${g.P.hp} @${g.P.x},${g.P.y} held=${g.P.held&&g.P.held.t}`); }
    if (e.type === 'dissolve') dissolved++;
    if (e.type === 'death') throw new Error(`DIED in ${g.save.cur} at ${g.P.x},${g.P.y} (${e.why})`);
    if (e.type === 'rescue') log.push(`  ** rescued ${e.name}`);
    if (e.type === 'map') log.push(`-> map ${e.id}`);
    if (e.type === 'ending') log.push(`== ENDING ${e.kind}: ${e.title} (${e.rescued}/${e.total})`);
  }
  minHp = Math.min(minHp, g.P.hp);
}
function wait(s) { for (let t = 0; t < s; t += DT) { g.tick(DT); pump(); } }
function step(dir) {
  let tries = 0;
  while (g.move) { g.tick(DT); pump(); }
  const ok = g.tryMove(dir); pump();
  while (g.move) { g.tick(DT); pump(); }
  g.tick(DT); pump();
  return ok;
}
function face(dir) { g.P.dir = dir; }
function act() { while (g.move) { g.tick(DT); pump(); } g.act(); pump(); wait(0.05); }
function rot() { g.rotate(); pump(); }
function goto(tx, ty, opts = {}) {
  for (let guard = 0; guard < 400; guard++) {
    const p = g.P;
    if (p.x === tx && p.y === ty) return;
    const pass = (x, y) => (x === tx && y === ty) ? !g.tileSolid(x, y) || !!g.doorAt(x, y) : (g.walkable(x, y) || (g.doorAt(x, y) && !g.doorAt(x, y).lock && !g.doorAt(x, y).need)) && !g.M.ents.some(e => e.t === 'exit' && e.x === x && e.y === y);
    let path = g.bfs(p.x, p.y, (x, y) => x === tx && y === ty, (x, y) => pass(x, y), 200);
    if (!path) path = g.bfs(p.x, p.y, (x, y) => x === tx && y === ty, (x, y) => pass(x, y) || (g.M.ents.some(e => e.t === 'monster' && e.alive && e.x === x && e.y === y)), 200);
    if (!path) throw new Error(`no path in ${g.save.cur} from ${p.x},${p.y} to ${tx},${ty}`);
    const [nx, ny] = path[1];
    const dir = nx > p.x ? 'right' : nx < p.x ? 'left' : ny > p.y ? 'down' : 'up';
    if (!step(dir)) wait(0.2);   // blocked by a monster or door opening: wait a moment
  }
  throw new Error(`goto stuck in ${g.save.cur} -> ${tx},${ty} at ${g.P.x},${g.P.y}`);
}
function expect(cond, what) { if (!cond) throw new Error('EXPECT FAILED: ' + what + ` (map ${g.save.cur} @${g.P.x},${g.P.y})`); log.push('  ok ' + what); }
const ent = (pred) => g.M.ents.find(pred);

try {
  pump();
  // ================= ACT I — HOSPITAL
  goto(18, 13); face('right'); wait(1.6);
  expect(g.save.stats.rescued.includes('Edgar'), 'rescued Edgar (flashlight)');
  goto(11, 6); face('up'); act();
  wait(0.1); expect(g.M.ents.filter(e => e.t === 'ceiling' && e.on).length === 4, 'lobby lights switched on');
  goto(4, 5); step('up'); step('up'); goto(3, 2);
  expect(g.has('ward_key'), 'got ward key');
  goto(22, 2); step('right'); step('right');
  expect(g.save.cur === 'ward', 'entered the ward');
  goto(2, 5); face('up'); wait(1.6);
  expect(g.save.stats.rescued.includes('Martin'), 'rescued Martin');
  goto(24, 6); face('up'); wait(1.6);
  expect(g.has('h_fuse'), 'Nurse Agatha gave the generator fuse');
  goto(13, 1); face('up'); act();
  goto(4, 14); face('up'); act();
  goto(3, 14); face('up'); act();
  expect(g.P.held && g.P.held.t === 'mirror', 'took ward mirror');
  goto(13, 12); face('up'); act(); face('up'); rot();
  wait(0.2); expect(g.doorAt(21, 13).open, 'moonbeam bent onto the Eye -> stair gate open');
  goto(4, 14); face('up'); act();
  expect(g.P.held && g.P.held.t === 'flashlight', 'flashlight back');
  goto(22, 12); step('right');
  expect(g.save.cur === 'basement', 'down to the basement');
  goto(6, 2); face('up'); act();
  wait(0.1); expect(g.doorAt(16, 4).open, 'generator powered -> morgue unlocked');
  goto(21, 3); face('right'); wait(1.6);
  expect(g.save.stats.rescued.includes('Susan'), 'found Susan');
  goto(8, 13); step('right'); goto(10, 12); step('down'); step('down');
  goto(14, 13); step('left'); goto(12, 12); step('down'); step('down');
  wait(0.1); expect(g.doorAt(16, 13).open, 'crates on both plates -> theatre gate open');
  goto(19, 15); face('right'); wait(1.6);
  expect(g.mode === 'cutscene', 'found Helen — Act I ends');
  g.startAct2(); pump();
  expect(g.save.cur === 'road' && !g.P.held, 'Act II begins on the Old Road');
  // ================= ACT II — TOWN
  // ---------------- ROAD
  step('right'); face('down'); act();
  expect(g.P.held && g.P.held.t === 'lantern', 'picked up the lantern');
  goto(11, 13); step('up'); goto(10, 9);
  expect(g.has('gate_key'), 'got gate key');
  goto(13, 10); face('right'); act();
  expect(g.M.win['14,10'] === 'open', 'opened shed window');
  goto(11, 11); step('down'); step('down');
  goto(27, 5); step('right'); step('right'); step('right'); step('right');
  expect(g.save.cur === 'square', 'reached the square');
  // ---------------- SQUARE (first visit)
  goto(3, 6); wait(1.6);
  expect(g.save.stats.rescued.includes('Old Maeve'), 'rescued Old Maeve');
  goto(1, 8); step('left'); step('left');
  expect(g.save.cur === 'inn', 'entered the inn');
  // ---------------- INN
  goto(25, 2); expect(g.has('matches'), 'got matches');
  goto(9, 1); face('up'); act();
  expect(Object.keys(g.M.fire).length === 1, 'lit the hearth');
  wait(1.6);
  expect(g.has('chapel_key'), 'Bram gave the chapel key');
  goto(4, 12); step('down'); step('down');
  goto(1, 16); expect(g.has('fuse'), 'got the fuse');
  goto(10, 15); wait(1.6);
  expect(g.save.stats.rescued.includes('Little Pip'), 'rescued Pip');
  goto(20, 9); step('down'); step('down');
  goto(24, 12); face('right'); act();
  goto(17, 11); face('left'); act();
  expect(g.save.stats.secrets.length === 2, 'found Worm + Darts secrets');
  goto(26, 8); step('right'); step('right');
  expect(g.save.cur === 'square', 'back in square');
  // ---------------- SQUARE power
  goto(5, 5); face('up'); act();
  wait(0.1);
  expect(g.M.ents.filter(e => e.t === 'lamp' && e.on).length === 6, 'square lamps powered');
  goto(17, 3); step('up'); step('up');
  expect(g.save.cur === 'chapel', 'entered chapel');
  // ---------------- CHAPEL
  goto(24, 9); face('right'); act();
  goto(21, 4); face('right'); act();   // place lantern at (22,4) by Sister Ilse
  wait(1.6);
  expect(g.save.stats.rescued.includes('Sister Ilse'), 'rescued Sister Ilse');
  face('right'); act();                 // pick it back up
  goto(18, 7); face('right'); act();    // set lantern at (19,7) beside mirror A
  goto(20, 8); face('up'); act();
  expect(g.P.held && g.P.held.t === 'mirror', 'took mirror A');
  goto(15, 9); face('left'); act(); face('left'); rot();
  expect(ent(e => e.t === 'mirror' && e.x === 14 && e.y === 9 && e.o === '\\'), 'placed mirror A at (14,9) as \\');
  goto(18, 6); face('down'); act();     // take lantern from (19,7)? (18,6) faces (18,7)
  if (!g.P.held) { goto(18, 7); face('right'); act(); }
  expect(g.P.held && g.P.held.t === 'lantern', 'lantern again');
  goto(5, 15); face('left'); act();     // lantern at (4,15) next to mirror B
  goto(3, 14); face('down'); act();
  expect(g.P.held && g.P.held.t === 'mirror', 'took mirror B');
  goto(14, 6); face('up'); act(); face('up'); rot();
  wait(0.2);
  expect(g.doorAt(5, 3).open, 'Eye lit by moonbeam -> crypt chamber open');
  goto(5, 14); face('down'); act();     // lantern back from (4,15)? (5,14) faces (5,15)
  if (!g.P.held) { goto(5, 15); face('left'); act(); }
  expect(g.P.held && g.P.held.t === 'lantern', 'lantern in hand for the vestry');
  goto(20, 14); step('right'); step('right');
  goto(23, 15); expect(g.P.inv.oil >= 0, 'vestry oil');
  goto(23, 12); face('right'); act();
  expect(g.save.stats.secrets.includes('pong'), 'found Bell-Tennis');
  if (!g.P.held) { const L = g.M.ents.find(e => e.t === 'lantern'); goto(L.x - 1, L.y); face('right'); act(); }
  expect(g.P.held && g.P.held.t === 'lantern', 'lantern back in hand');
  goto(2, 3); step('up');
  expect(g.save.cur === 'crypt', 'descended into the crypt');
  // ---------------- CRYPT
  goto(7, 9); step('left');                  // box (6,9) -> (5,9)
  goto(5, 8); step('down'); step('down'); step('down');   // box -> (5,12)
  goto(8, 11); face('down'); act();          // lantern on plate_b (8,12)
  wait(0.1);
  expect(g.doorAt(12, 8).open, 'both plates pressed -> iron gate open');
  goto(10, 9); face('down'); act();
  expect(g.P.held && g.P.held.t === 'flashlight', 'took flashlight');
  goto(21, 4); goto(21, 3); expect(g.has('mill_key'), 'got the mill key');
  goto(21, 11); face('down'); wait(1.6);
  expect(g.save.stats.rescued.includes('Gravedigger Cole'), 'rescued Cole (flashlight beam)');
  expect(g.has('crowbar'), 'got crowbar');
  goto(9, 12); face('left');                  // leave flashlight by the plates, retrieve lantern
  goto(9, 11); face('left'); act();          // place flashlight at (8,11)
  goto(8, 10); face('down');
  // lantern sits on plate (8,12) beneath the flashlight at (8,11); approach from (7,12)/(9,12)
  goto(9, 12); face('left'); act();
  expect(g.P.held && g.P.held.t === 'lantern', 'retrieved lantern');
  goto(3, 1); step('left');
  expect(g.save.cur === 'chapel', 'back up to chapel');
  goto(13, 16); step('down'); step('down');
  expect(g.save.cur === 'square', 'square again');
  // ---------------- MILL
  goto(32, 12); step('right'); step('right');
  expect(g.save.cur === 'mill', 'entered the mill grounds');
  goto(3, 16); face('down'); act();
  goto(20, 10);
  expect(g.P.x === 20, 'made the timed run through the sluice gate');
  goto(25, 9); step('left'); step('left'); step('left');
  goto(21, 10); step('up');
  wait(0.1); expect(g.doorAt(22, 12).open, 'plate opens the key cage');
  goto(21, 14); expect(g.has('tower_key'), 'got the tower key');
  goto(26, 14); wait(1.6);
  expect(g.save.stats.rescued.includes('Miller Hale'), 'rescued Miller Hale');
  goto(27, 9); face('right'); act();
  expect(g.M.win['28,9'] === 'open', 'pried the boards off');
  goto(21, 11); face('left'); act();          // inner lever at (20,11)
  goto(18, 10); goto(1, 10); step('left');
  expect(g.save.cur === 'square', 'left the mill');
  // ---------------- TOWER
  goto(29, 4); step('up'); step('up');
  expect(g.save.cur === 'tower', 'entered the clock tower');
  goto(20, 15); face('right'); act();
  goto(3, 10); face('left'); act();          // lantern at (2,10) by eye_w
  goto(6, 17); face('down'); act();
  expect(g.P.held && g.P.held.t === 'mirror', 'took tower mirror');
  goto(12, 15); face('left'); act();          // mirror at (11,15) '\'
  goto(16, 18); face('down'); act();
  expect(g.P.held && g.P.held.t === 'flashlight', 'took tower flashlight');
  goto(19, 11); face('up'); act();            // flashlight at (19,10) facing up
  wait(0.2);
  const st = g.triggerState();
  log.push('  eyes: ' + JSON.stringify(st));
  expect(g.doorAt(10, 6).open, 'all three Eyes lit -> tower gate open');
  goto(10, 4); face('up'); act();
  expect(g.mode === 'ending', 'lit the Great Lantern');
} catch (err) {
  console.log(log.slice(-25).join('\n'));
  console.log('\nFAIL:', err.message);
  console.log('player', JSON.stringify({ map: g.save.cur, x: g.P.x, y: g.P.y, hp: g.P.hp, held: g.P.held && g.P.held.t, inv: g.P.inv }));
  process.exit(1);
}
console.log(log.join('\n'));
console.log(`\nPASS. time=${g.save.stats.time.toFixed(0)}s steps=${g.save.stats.steps} minHp=${minHp} hurts=${hurts} dissolved=${dissolved} rescued=${g.save.stats.rescued.length} secrets=${g.save.stats.secrets.length}`);
console.log('events', JSON.stringify(events));
