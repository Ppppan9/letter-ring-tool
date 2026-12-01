import test from 'node:test';
import assert from 'node:assert/strict';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { Game, slot } from '../src/game.js';
import { CAT, CAKE, CAMPAIGN, campaignLevel, buildLevel, buildPreset, checkLevel, generated, jet, R, wrap } from '../src/levels.js';
import { geometryFor } from '../src/mesh-geometry.js';
import { EYE_BORE_RADIUS, jadeBore, JADE_TUBE_RADIUS, NETWORK_FORMAT, SIDE_PLAY, sleeveWeld, TUBE_RADIUS } from '../src/joints.js';
import { constructLevel } from '../src/level-layout.js';
import { strokes } from '../src/glyphs.js';
import { LAYOUT_PATTERNS } from '../src/layout-patterns.js';
import { generateNetwork, NETWORK_PATTERNS } from '../src/network-layout.js';
import { NETWORK_RECIPES } from '../src/words.js';

const near = (actual, expected, eps = 1e-6) => assert(Math.abs(actual - expected) < eps, `${actual} != ${expected}`);
const length = joint => Math.hypot(joint.eye[0] - joint.anchor[0], joint.eye[1] - joint.anchor[1]);

function solve(game, t = 0) {
  for (let i = 0; i < game.level.links.length; i++) {
    const path = game.gesture(5);
    if (!path) break;
    assert(game.begin(...path(0), t));
    for (let j = 1; j <= 12; j++) game.move(...path(j / 12));
    assert(game.release(t += 500));
    game.tick(t += 1000);
  }
  assert.notEqual(game.wonAt, null);
  return game;
}

test('CAT needs a directional pull followed by a ring rotation', () => {
  const g = new Game(CAT, {});
  assert.equal(g.hit(371, 972), 0);
  assert(g.begin(502, 855, 0));
  g.move(614, 855);
  assert.equal(g.release(300), false);
  g.tick(800);
  assert.equal(g.pieces[2].phase, 'linked');
  assert.deepEqual(g.offset(800), [0, 0]);
  const path = g.gesture();
  assert(g.begin(...path(0), 800));
  g.move(...path(1));
  assert(g.release(1100));
  g.tick(1750);
  assert.equal(g.pieces[2].phase, 'slotted');
  assert.deepEqual(g.pose(g.pieces[2], 1800), { x: slot(2, 3)[0], y: 253, scale: .43, rot: 0 });
  solve(g, 1800);
});

test('CAKE releases E then A then K/C, without skipping the slot flight', () => {
  const g = new Game(CAKE, { autoSpeed: 2 }, (name, t, o) => events.push([name, o?.index]));
  const events = [];
  solve(g);
  assert.deepEqual(events.filter(e => e[0] === 'land').map(e => e[1]), [3, 1, 2, 0]);
  assert.equal(events.filter(e => e[0] === 'win').length, 1);
});

test('a plain tap and pointer cancellation never unlock the ring', () => {
  const g = new Game(CAT, {});
  assert(g.begin(502, 858, 0));
  g.move(502, 743);
  assert.equal(g.release(100, true), false);
  assert(g.begin(371, 970, 200));
  assert.equal(g.release(250), false);
  assert.equal(g.pieces.every(p => p.phase === 'linked'), true);
});

test('seeded levels and validated custom layouts can be replayed', () => {
  for (let i = 1; i <= 400; i++) {
    const level = generated(i);
    assert.deepEqual(level, generated(i));
    solve(new Game(checkLevel(level), {}));
  }
});

test('CLAY seed 2719 mounts L on its stroke and pulls Y along its open stem', () => {
  const broken = { word: 'CLAY', center: [360, 845], angle: 55,
    links: [{ x: 349, y: 1056, bearing: 93 }, { x: 179, y: 727, bearing: -147 },
      { x: 552, y: 747, bearing: -27, pull: -27 }] };
  assert.throws(() => checkLevel(broken), /L 的杆根/);
  const level = generated(2719), g = new Game(level, {});
  assert.equal(level.word, 'CLAY');
  assert.equal(level.links[2].pull, -90);
  assert.deepEqual(level.links[2].anchor, [0, 48]);
  const contact = game => game.connections(0).every(j => sleeveWeld(j.anchor, j.eye, j.axis, j.scale).contact);
  assert(contact(g));
  assert(g.begin(...g.gesture()(0), 0));
  g.move(...g.gesture()(.3));
  assert(contact(g));
  assert.equal(g.release(30, true), false);
  solve(g, 40);
});

test('builder supports 2–6 letters, exact round trips and blocks invalid arrangements', () => {
  for (const word of ['CC', 'CAT', 'CAKE', 'CWWWWW', 'CQQQQQ', 'CYYYYY']) {
    const built = buildLevel(word, 2719);
    assert.deepEqual(checkLevel(JSON.parse(JSON.stringify(built))), built);
    solve(new Game(built, {}));
  }
  assert.throws(() => checkLevel(constructLevel({ word: 'CLAY', bearings: [0, 0, 90] })), /两个扣件太近/);
  const badWeld = constructLevel({ word: 'CLAY', slide: 3 });
  badWeld.links[2].y -= 77;
  assert.throws(() => checkLevel(badWeld), /套筒侧壁/);
  assert.throws(() => checkLevel({ ...CAT, angle: CAT.links[0].bearing }), /初始缺口/);
  assert.throws(() => checkLevel({ ...CAT, links: [CAT.links[0], { ...CAT.links[1], pull: -30 }] }), /同轴/);
});

test('four templates keep distinct geometry, support two to six letters and respect a selected slide', () => {
  for (const [word, slide] of [['CT', 1], ['CAT', 2], ['CAKE', 3], ['CYASQ', 1], ['CWWWWW', 0], ['CEYYYY', 5]]) {
    const signatures = new Set();
    for (const { id: pattern } of LAYOUT_PATTERNS) {
      const request = { pattern, word, slide };
      const { level } = buildPreset(request);
      assert.deepEqual(checkLevel(JSON.parse(JSON.stringify(level))), level);
      assert.equal(level.links.findIndex(j => j.pull !== undefined) + 1, slide);
      const other = buildPreset({ ...request, variant: 1, avoid: level }).level;
      assert.notDeepEqual(other.links, level.links);
      signatures.add(JSON.stringify(level.links.map(({ x, y }) => [x, y])));
      solve(new Game(level, {}));
    }
    assert.equal(signatures.size, LAYOUT_PATTERNS.length, word);
  }
  const layouts = LAYOUT_PATTERNS.map(({ id: pattern }) => buildPreset({ pattern, word: 'CYASQ', slide: 1 }).level);
  const gaps = level => {
    const angles = level.links.map(j => j.bearing).sort((a, b) => a - b);
    return angles.map((a, i) => Math.abs(wrap(angles[(i + 1) % angles.length] - a))).sort((a, b) => a - b).join(',');
  };
  assert.equal(new Set(layouts.map(gaps)).size, 4);
});

test('all 26 outer letter meshes match playable strokes and mount a connected rod', () => {
  for (const glyph of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const points = strokes(glyph).flat(), mesh = geometryFor({ kind: 'letter', glyph });
    try {
      mesh.computeBoundingBox();
      const { min, max } = mesh.boundingBox;
      const x = points.map(p => p[0]), y = points.map(p => -p[1]);
      assert(min.x < Math.min(...x) - 8 && max.x > Math.max(...x) + 8, glyph);
      assert(min.y < Math.min(...y) - 8 && max.y > Math.max(...y) + 8, glyph);
      assert(max.x - min.x < 145 && max.y - min.y < 190, glyph);
      assert(mesh.getAttribute('normal').array.every(Number.isFinite), glyph);
      near(max.z - min.z, 21);
    } finally { mesh.dispose(); }
    const g = new Game(buildLevel('C' + glyph, 2719), {});
    assert(g.connections(0).every(j => sleeveWeld(j.anchor, j.eye, j.axis, j.scale).contact), glyph);
    solve(g);
  }
});

test('S has one continuous stroke without hard elbows at the curve joins', () => {
  const [path, ...rest] = strokes('S');
  assert.equal(rest.length, 0);
  assert(path[0][0] > 0 && path.at(-1)[0] < 0);
  for (let i = 1; i < path.length - 1; i++) {
    const [x, y] = path[i], a = new Vector3(x - path[i - 1][0], y - path[i - 1][1], 0);
    const b = new Vector3(path[i + 1][0] - x, path[i + 1][1] - y, 0);
    assert(a.normalize().dot(b.normalize()) > .94, `S at sample ${i}`);
  }
});

test('a saved S rod on the former outer corner still sits on the new curve', () => {
  const raw = constructLevel({ word: 'CYASQ', slide: 1, bearings: [0, 90, 180, -90] });
  raw.links[2] = { x: 157, y: 811, bearing: -180, anchor: [50, 34] };
  const level = checkLevel(raw);
  assert.deepEqual(level.links[2], raw.links[2]);
  solve(new Game(level, {}));
});

test('malformed or overlapping custom layouts are rejected', () => {
  assert.throws(() => checkLevel({ ...CAT, word: 'dog' }));
  assert.throws(() => checkLevel({ ...CAT, links: [CAT.links[0], CAT.links[0]] }));
  assert.throws(() => checkLevel({ ...CAT, links: [null, CAT.links[0]] }));
});

test('reference rods distinguish the letter the rod grows from and the letter its eye captures', () => {
  const roles = level => new Game(level, {}).connections(0).map(({ owner, target }) =>
    [level.word[owner], level.word[target]]);
  assert.deepEqual(roles(CAT), [['A', 'C'], ['C', 'T']]);
  assert.deepEqual(roles(CAKE), [['A', 'C'], ['K', 'C'], ['C', 'E']]);
  assert.deepEqual(roles(checkLevel(CAKE)), roles(CAKE));
});

test('CAT T slides axially with bounded side play; a short pull stays attached', () => {
  const g = new Game(CAT, {});
  const initial = g.connections(0)[1];
  assert(g.begin(502, 858, 0));
  g.move(669, 827);
  let p = g.pose(g.pieces[2], 100);
  assert(Math.abs(p.x - 502) <= 4.001);
  assert(Math.abs(p.y - 858) < 32);
  assert.deepEqual(g.connections(100)[1].eye, initial.eye);
  assert.equal(g.release(120), false);
  assert(g.connections(120)[1].attached);
  assert(g.begin(502, 858, 400));
  g.move(503, 608);
  p = g.pose(g.pieces[2], 500);
  assert(p.y >= 789 && p.y <= 802);
  assert(g.release(500));
  assert(!g.connections(500)[1].attached);
  near(g.pose(g.pieces[2], 500).y, p.y);
});

test('classic and network slides release at the displayed position even after a diagonal pull', () => {
  for (const level of [CAT, campaignLevel('route-5')]) {
    const g = new Game(level, {});
    const j = g.joints.findLast(q => q.kind === 'slide'), p = g.pieces[j.target];
    const move = (travel, side) => {
      const [dx, dy] = jet(j.pull, travel), [sx, sy] = jet(j.pull + 90, side);
      g.move(p.x + dx + sx, p.y + dy + sy);
      return g.pose(p, 0);
    };
    assert(g.begin(p.x, p.y, 0));
    const aligned = move(j.exit + 5, SIDE_PLAY);
    assert.deepEqual(move(j.exit + 5, 110), aligned);
    move(j.exit - 2, 110);
    assert.equal(g.release(10), false, 'pushing the tip back into the sleeve still holds it');
    assert(g.begin(p.x, p.y, 200));
    assert.deepEqual(move(j.exit + 5, 110), aligned);
    assert(g.release(210), `${level.word}: the visibly cleared piece should not rebound`);
    assert.equal(p.phase, 'flying');
    assert.deepEqual(g.pose(p, 210), aligned);
  }
});

test('a captured ring has bounded twist; after T leaves the empty eye follows C, not T', () => {
  const g = new Game(CAT, {});
  assert(g.begin(371, 973, 0));
  g.move(294, 897);
  assert(Math.abs(g.angle - CAT.angle) <= 4.001);
  g.release(120);
  const pull = g.gesture();
  assert(g.begin(...pull(0), 200));
  g.move(...pull(1));
  assert(g.release(320));
  g.tick(900);
  const before = g.connections(900);
  const turn = g.gesture();
  assert(g.begin(...turn(0), 910));
  g.move(...turn(.5));
  const halfway = g.connections(950);
  assert.deepEqual(halfway[0].eye, before[0].eye);
  assert.notDeepEqual(halfway[1].eye, before[1].eye);
  near(length(halfway[1]), length(before[1]));
  g.move(...turn(1));
  assert(g.release(990));
  const leaving = g.connections(1090);
  assert.notDeepEqual(leaving[0].eye, halfway[0].eye);
  near(length(leaving[0]) / g.pose(g.pieces[1], 1090).scale, length(before[0]));
});

test('CAKE E has horizontal travel; K can only pivot and slide its eye along the C rim', () => {
  const g = new Game(CAKE, {});
  const e = g.pieces[3], k = g.pieces[2];
  const rest = g.connections(0);
  assert(g.begin(e.x, e.y, 0));
  g.move(e.x - 250, e.y + 2);
  assert(g.pose(e, 100).x >= e.x - 82.001);
  assert(Math.abs(g.pose(e, 100).y - e.y) <= 4);
  assert.deepEqual(g.connections(100)[2].eye, rest[2].eye);
  assert(g.release(110));
  assert(g.begin(k.x, k.y, 200));
  g.move(k.x + 500, k.y + 500);
  const joint = g.connections(225)[1], pose = g.pose(k, 225);
  near(length(joint), length(rest[1]));
  near(Math.hypot(joint.eye[0] - CAKE.center[0], joint.eye[1] - CAKE.center[1]), R);
  assert(Math.hypot(pose.x - k.x, pose.y - k.y) < 38);
  assert.equal(g.release(300), false);
  assert.deepEqual(g.connections(600)[1].eye, rest[1].eye);
});

test('reference slide stops at the T crossbar and E elbow instead of passing through', () => {
  for (const [level, i, dx, dy, observed] of [[CAT, 2, 0, 500, [0, 96]], [CAKE, 3, 500, 0, [25, 0]]]) {
    const game = new Game(level, {}), p = game.pieces[i];
    assert(game.begin(p.x, p.y, 0));
    game.move(p.x + dx, p.y + dy);
    const offset = game.offset(200);
    near(offset[0], observed[0]); near(offset[1], observed[1]);
    assert.equal(game.release(250), false);
  }
});

test('solution picks the current slide pose after a rejected pull', () => {
  const g = new Game(generated(2719), {});
  const y = g.pieces[3];
  assert(g.begin(y.x, y.y, 100));
  g.move(y.x + 90, y.y - 4);
  assert.equal(g.release(450), false);
  const path = g.gesture();
  assert.deepEqual(path(0), [y.x, y.y]);
  assert(g.begin(...path(0), 700));
  g.move(...path(1));
  assert(g.release(710));
});

test('3D collar has a true open bore with clearance for the captured tube', () => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const finish of [undefined, 'gold']) {
    const eye = new Mesh(geometryFor({ kind: 'eye', finish }), material);
    const ray = x => new Raycaster(new Vector3(x, -40, .03), new Vector3(0, 1, 0)).intersectObject(eye);
    const bore = finish ? jadeBore() : EYE_BORE_RADIUS;
    assert.equal(ray(0).length, 0);
    assert.equal(ray(bore - .14).length, 0);
    assert(ray(bore + 1.35).length >= 2);
    eye.geometry.dispose();
  }
  material.dispose();
  assert(jadeBore() - JADE_TUBE_RADIUS > SIDE_PLAY);
  near(jadeBore() - JADE_TUBE_RADIUS, EYE_BORE_RADIUS - TUBE_RADIUS);
  const jadeT = geometryFor({ kind: 'letter', glyph: 'T', finish: 'jade' });
  jadeT.computeBoundingBox();
  near(jadeT.boundingBox.max.z, JADE_TUBE_RADIUS);
  near(jadeT.boundingBox.min.y, -78 - TUBE_RADIUS, .06);
  jadeT.dispose();
  for (const length of [14.75, 42, 180]) {
    const rod = geometryFor({ kind: 'rod', finish: 'gold', length });
    rod.computeBoundingBox();
    near(rod.boundingBox.min.x, 0); near(rod.boundingBox.max.x, length);
    near(rod.boundingBox.max.y, 5.8);
    rod.dispose();
  }
});

test('twelve campaign levels have distinct boards, correct ownership and playable independent orders', () => {
  const geometries = new Set(), topology = new Set();
  assert.deepEqual(CAMPAIGN.map(r => r.word),
    ['AT', 'KEY', 'TREE', 'MELT', 'THEME', 'STEEL', 'SLEEPY', 'NEEDLE', 'LANTERN', 'ELEMENTS', 'FEATHERY', 'FRIENDLY']);
  for (const recipe of CAMPAIGN) {
    const level = campaignLevel(recipe.id), g = new Game(level, {});
    assert.equal(level.format, NETWORK_FORMAT);
    assert.equal(level.number, recipe.number);
    assert.equal(level.word, recipe.word);
    assert.equal(g.pieces.length, recipe.count);
    assert(g.pieces.every(p => !p.ring));
    assert(g.connections(0).every(j => sleeveWeld(j.anchor, j.eye, j.axis).contact));
    assert.equal(level.links.length, recipe.count - (recipe.topology === 'twin' ? 2 : 1));
    topology.add(recipe.topology); geometries.add(JSON.stringify(level.pieces));
    solve(g);
    assert.equal(g.pieces.map(p => p.letter).join(''), recipe.word);
    for (const [i, piece] of g.pieces.entries()) assert.equal(g.pose(piece, g.wonAt).x, slot(i, recipe.count)[0]);
    const reverse = new Game(checkLevel(JSON.parse(JSON.stringify(level))), {});
    for (let i = 0; i < reverse.joints.length; i++) {
      const j = reverse.joints.findLast(q => reverse.canPull(q)), p = reverse.pieces[j.target], t = i * 1000;
      const [x, y] = jet(j.pull, j.exit + 13);
      assert(reverse.begin(p.x, p.y, t));
      reverse.move(p.x + x, p.y + y);
      assert(reverse.release(t + 99), recipe.name);
      reverse.tick(t + 999);
    }
    assert.notEqual(reverse.wonAt, null);
  }
  assert.equal(geometries.size, CAMPAIGN.length);
  assert.equal(topology.size, NETWORK_PATTERNS.length);
});

test('every word recipe is playable and random assembly can reroll the word without changing topology', () => {
  for (const pattern of NETWORK_PATTERNS) {
    for (let n = pattern.min; n <= 8; n++) {
      const words = NETWORK_RECIPES[pattern.id][n];
      assert(words.length >= 2);
      assert.equal(new Set(words.map(([word]) => word)).size, words.length);
      for (const [word] of words) {
        assert.equal(word.length, n);
        const level = generateNetwork(n, pattern.id, 0xced0f1, { word });
        assert.equal(level.word, word);
        solve(new Game(level, {}));
      }
      const level = generateNetwork(n, pattern.id, 0xd12375b9 + n);
      const other = generateNetwork(n, pattern.id, 0xd12375b9 + n, { avoidWord: level.word });
      assert.notEqual(other.word, level.word);
      assert.equal(other.topology, level.topology);
      assert.equal(other.word.length, n);
      assert.deepEqual(checkLevel(level), level);
      assert.deepEqual(generateNetwork(n, pattern.id, 0xd12375b9 + n), level);
    }
  }
  for (const n of [NaN, 1, 2.6, 9]) assert.throws(() => generateNetwork(n, 'mix', 17), /字母数量/);
  assert.throws(() => generateNetwork(3, 'twin', 17), /无法使用/);
  assert.throws(() => generateNetwork(4, 'chain', 17, { word: 'ZXQY' }), /没有该单词/);
  const noC = generateNetwork(8, 'twin', 57149);
  assert.equal(noC.word.includes('C'), false);
  assert.deepEqual(generateNetwork(8, 'twin', 57149), noC);
});

test('chain parent waits for its child; empty sleeve follows its owner within the pull limit', () => {
  const level = generateNetwork(3, 'stairs', 7912), g = new Game(level, {});
  const [upstream, downstream] = g.joints, parent = g.pieces[upstream.target], child = g.pieces[downstream.target];
  const push = (p, j, amount) => {
    const [dx, dy] = jet(j.pull, amount);
    g.move(p.x + dx, p.y + dy);
  };
  assert(g.begin(parent.x, parent.y, 0));
  push(parent, upstream, 160);
  assert.equal(g.pose(parent, 5).x, parent.x);
  assert.equal(g.pose(parent, 5).y, parent.y);
  assert.equal(g.release(10), false);
  const rest = g.connections(20);
  assert(g.begin(child.x, child.y, 30));
  push(child, downstream, -500);
  near(Math.hypot(g.pose(child, 40).x - child.x, g.pose(child, 40).y - child.y), downstream.back);
  assert.equal(g.release(50), false);
  assert(g.begin(child.x, child.y, 60));
  push(child, downstream, 500);
  assert.equal(g.release(70, true), false);
  assert(g.begin(child.x, child.y, 80));
  push(child, downstream, 500);
  assert(g.release(90));
  g.tick(750);
  assert(g.begin(parent.x, parent.y, 760));
  push(parent, upstream, upstream.exit * .5);
  const midway = g.connections(770);
  assert.deepEqual(midway[0].eye, rest[0].eye);
  assert.notDeepEqual(midway[1].eye, rest[1].eye);
  near(length(midway[1]), length(rest[1]));
  assert(midway[1].visible && !midway[1].attached);
  push(parent, upstream, 500);
  assert(g.release(800));
  g.tick(1500);
  assert.notEqual(g.wonAt, null);
});

test('network rejects cyclic, duplicate, misaligned and colliding drafts', () => {
  const level = generateNetwork(4, 'branch', 9187);
  const edited = fn => { const raw = structuredClone(level); fn(raw); return checkLevel(raw); };
  assert.throws(() => edited(r => {
    const joint = r.links[0];
    joint.owner = joint.target;
    joint.root = joint.seat;
  }), /不能连成回路/);
  assert.throws(() => edited(r => { r.links[1] = r.links[0]; }), /重复/);
  assert.throws(() => edited(r => { r.links[0].pull += 45; }), /开放笔画/);
  assert.throws(() => edited(r => { r.pieces[1] = r.pieces[0]; }), /重叠|侧壁/);
  assert.throws(() => edited(r => { r.links[0].exit = 0; }), /限位/);
});
