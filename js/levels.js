(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});
  const { lerp, clamp, dist, hashUnit, pointToSegmentInfo } = DrehGame.Utils;

  const OBSTACLE_TYPES = ['stone', 'jam', 'bush'];
  const SIGN_TEXT = 'DIE WIESE NICHT BETRETEN';

  // Subdivide control polyline into smooth Catmull-Rom sampled segments
  function buildSmoothChain(points, subdivisionsPerSpan, startSegId) {
    if (points.length < 2) return { segments: [], sampled: [] };

    const padded = [points[0]].concat(points, [points[points.length - 1]]);
    const sampled = [];

    for (let i = 1; i < padded.length - 2; i++) {
      const p0 = padded[i - 1];
      const p1 = padded[i];
      const p2 = padded[i + 1];
      const p3 = padded[i + 2];

      const steps = subdivisionsPerSpan || 5;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;

        const x = 0.5 * (
          (2 * p1[0]) +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
        );
        const y = 0.5 * (
          (2 * p1[1]) +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
        );
        const hw = lerp(p1[2], p2[2], t);
        sampled.push({ x, y, hw });
      }
    }
    const last = points[points.length - 1];
    sampled.push({ x: last[0], y: last[1], hw: last[2] });

    const segments = [];
    let segId = startSegId || 1;
    for (let i = 0; i < sampled.length - 1; i++) {
      const a = sampled[i];
      const b = sampled[i + 1];
      segments.push({
        id: segId++,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        r1: a.hw,
        r2: b.hw
      });
    }
    return { segments, sampled, nextSegId: segId };
  }

  function buildSpine(sampled) {
    const spine = [];
    let totalLen = 0;
    for (let i = 0; i < sampled.length; i++) {
      if (i > 0) {
        totalLen += dist(sampled[i - 1].x, sampled[i - 1].y, sampled[i].x, sampled[i].y);
      }
      spine.push({
        x: sampled[i].x,
        y: sampled[i].y,
        cumLen: totalLen
      });
    }
    return { spine, totalLen };
  }

  function isPointNearSegments(x, y, segments, margin) {
    for (let j = 0; j < segments.length; j++) {
      const check = segments[j];
      const info = pointToSegmentInfo(x, y, check.x1, check.y1, check.x2, check.y2);
      const w = lerp(check.r1, check.r2, info.t);
      if (info.dist < w + margin) {
        return true;
      }
    }
    return false;
  }

  function generateDecorAroundSegments(segments, obstacles, seedBase, allSegments) {
    const checkSegs = allSegments || segments;
    const decor = [];
    const flowerColors = ['#FFFDF5', '#FF6B9D', '#F8C44C', '#7AD7F0'];

    for (let i = 0; i < segments.length; i += 2) {
      const seg = segments[i];
      const mx = (seg.x1 + seg.x2) * 0.5;
      const my = (seg.y1 + seg.y2) * 0.5;
      const maxR = Math.max(seg.r1, seg.r2);

      for (let k = 0; k < 3; k++) {
        const s = seedBase + i * 31 + k * 97;
        const ang = hashUnit(s) * Math.PI * 2;
        const offset = maxR + 34 + hashUnit(s + 3) * 190;
        const dx = mx + Math.cos(ang) * offset;
        const dy = my + Math.sin(ang) * offset;

        if (isPointNearSegments(dx, dy, checkSegs, 24)) continue;

        const kindRoll = hashUnit(s + 7);
        decor.push({
          id: s,
          x: dx,
          y: dy,
          kind: kindRoll < 0.45 ? 'tuft' : kindRoll < 0.85 ? 'flower' : 'clover',
          color: flowerColors[Math.floor(hashUnit(s + 11) * flowerColors.length)],
          scale: 0.78 + hashUnit(s + 13) * 0.5
        });
      }
    }

    // Add tiny pebbles inside the cream path (purely visual)
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const s = seedBase + i * 53 + 9001;
      if (hashUnit(s) > 0.55) continue;
      const t = 0.2 + hashUnit(s + 2) * 0.6;
      const px = lerp(seg.x1, seg.x2, t) + (hashUnit(s + 4) - 0.5) * seg.r1 * 0.85;
      const py = lerp(seg.y1, seg.y2, t) + (hashUnit(s + 6) - 0.5) * seg.r1 * 0.85;
      let hitsObs = false;
      for (let o = 0; o < obstacles.length; o++) {
        if (dist(px, py, obstacles[o].x, obstacles[o].y) < obstacles[o].radius + 8) {
          hitsObs = true;
          break;
        }
      }
      if (!hitsObs) {
        decor.push({
          id: s,
          x: px,
          y: py,
          kind: 'pebble',
          scale: 0.7 + hashUnit(s + 8) * 0.7
        });
      }
    }

    return decor;
  }

  function generateParkProps(segments, seedBase, allSegments, isIntro) {
    const checkSegs = allSegments || segments;
    const signs = [];
    let policeman = null;

    // Always place one "KEEP OFF THE GRASS" sign & the single policeman near the start
    if (isIntro && segments.length > 0) {
      const st = segments[0];
      const sx = st.x1 + 55;
      const sy = st.y1 - st.r1 - 48;
      if (!isPointNearSegments(sx, sy, checkSegs, 28)) {
        signs.push({
          id: seedBase + 1,
          x: sx,
          y: sy,
          text: SIGN_TEXT,
          tilt: -0.06
        });
      }
      const gx = st.x1 + 140;
      const gy = st.y1 + st.r1 + 54;
      if (!isPointNearSegments(gx, gy, checkSegs, 28)) {
        policeman = {
          id: seedBase + 2,
          x: gx,
          y: gy
        };
      }
    }

    const startIdx = isIntro ? 12 : 4;
    for (let i = startIdx; i < segments.length; i += 14) {
      const seg = segments[i];
      const mx = (seg.x1 + seg.x2) * 0.5;
      const my = (seg.y1 + seg.y2) * 0.5;
      const dir = Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
      const maxR = Math.max(seg.r1, seg.r2);
      const s = seedBase + i * 71 + 401;

      const side = (Math.floor(i / 14) % 2 === 0) ? -1 : 1;
      const perp = dir + Math.PI * 0.5 * side;
      const distOut = maxR + 46 + hashUnit(s + 2) * 30;
      const px = mx + Math.cos(perp) * distOut;
      const py = my + Math.sin(perp) * distOut;

      if (isPointNearSegments(px, py, checkSegs, 30)) continue;

      let tooClose = false;
      for (let k = 0; k < signs.length; k++) {
        if (dist(px, py, signs[k].x, signs[k].y) < 110) {
          tooClose = true;
          break;
        }
      }
      if (policeman && dist(px, py, policeman.x, policeman.y) < 90) {
        tooClose = true;
      }
      if (tooClose) continue;

      signs.push({
        id: s,
        x: px,
        y: py,
        text: SIGN_TEXT,
        tilt: (hashUnit(s + 5) - 0.5) * 0.16
      });
    }

    return { signs, policeman };
  }

  function createHandcraftedLevel(config) {
    let segId = 1;
    const main = buildSmoothChain(config.mainPoints, config.subdivisions || 5, segId);
    segId = main.nextSegId;
    let segments = main.segments.slice();

    if (config.branches) {
      for (let b = 0; b < config.branches.length; b++) {
        const br = buildSmoothChain(config.branches[b], config.subdivisions || 5, segId);
        segId = br.nextSegId;
        segments = segments.concat(br.segments);
      }
    }

    const { spine, totalLen } = buildSpine(main.sampled);
    const obstacles = (config.obstacles || []).map(function (obs, idx) {
      return {
        id: 10000 + idx,
        x: obs.x,
        y: obs.y,
        radius: obs.radius,
        type: obs.type || OBSTACLE_TYPES[idx % OBSTACLE_TYPES.length]
      };
    });

    const soccerGoals = (config.soccerGoals || []).map(function (g, idx) {
      return {
        id: 5000 + idx,
        x: g.x,
        y: g.y,
        width: g.width || 96,
        depth: g.depth || 38,
        angle: g.angle !== undefined ? g.angle : Math.PI,
        scored: false,
        netShake: 0
      };
    });

    const balls = (config.balls || []).map(function (b, idx) {
      return {
        id: 6000 + idx,
        x: b.x,
        y: b.y,
        vx: 0,
        vy: 0,
        radius: 13,
        rot: 0,
        kickCooldown: 0,
        scored: false
      };
    });

    const decor = generateDecorAroundSegments(segments, obstacles, config.seed || 100);
    const props = generateParkProps(segments, config.seed || 100, segments, true);
    const startPt = config.mainPoints[0];
    const endPt = config.mainPoints[config.mainPoints.length - 1];

    return {
      id: config.id,
      name: config.name,
      isEndless: false,
      baseAngularSpeed: config.angularSpeed || 4.55,
      start: { x: startPt[0], y: startPt[1], heading: config.startHeading || 0 },
      goal: { x: endPt[0], y: endPt[1], radius: config.goalRadius || 54 },
      segments,
      obstacles,
      soccerGoals,
      balls,
      decor,
      signs: props.signs,
      policeman: props.policeman || { x: startPt[0] + 130, y: startPt[1] + 145 },
      spine,
      totalLen
    };
  }

  // ---------------------------------------------------------------------------
  // 4 Hand-crafted levels (+25% brisker speed & fairer obstacle spacing)
  // ---------------------------------------------------------------------------
  const LEVEL_DEFS = [
    // Level 1: Honigpfad (Broad S-curves + roomy obstacle zones)
    {
      id: 0,
      name: 'Level 1 · Honigpfad',
      angularSpeed: 4.45,
      startHeading: 0,
      goalRadius: 56,
      seed: 101,
      mainPoints: [
        [0, 0, 98],
        [180, 0, 90],
        [380, -45, 88],
        [600, -100, 88],
        [820, -40, 88],
        [1020, 90, 90],
        [1240, 140, 108],
        [1470, 75, 90],
        [1680, -60, 90],
        [1910, -110, 110],
        [2140, -30, 90],
        [2360, 10, 96]
      ],
      branches: [],
      obstacles: [
        { x: 1245, y: 158, radius: 16, type: 'stone' },
        { x: 1915, y: -128, radius: 16, type: 'jam' }
      ]
    },

    // Level 2: Marmeladen-Kurven (Tighter bends, central meadow island split, generous obstacle lanes)
    {
      id: 1,
      name: 'Level 2 · Marmeladen-Kurven',
      angularSpeed: 4.8,
      startHeading: 0,
      goalRadius: 54,
      seed: 202,
      mainPoints: [
        [0, 0, 92],
        [170, 0, 80],
        [350, -90, 78],
        [520, -210, 96],
        [740, -220, 80],
        [930, -90, 90],
        [1140, -180, 82],
        [1390, -190, 96],
        [1600, -60, 88],
        [1770, 130, 78],
        [1990, 220, 102],
        [2230, 160, 102],
        [2440, 10, 78],
        [2680, -90, 94],
        [2920, -40, 90]
      ],
      branches: [
        [
          [930, -90, 78],
          [1120, 100, 82],
          [1410, 110, 82],
          [1600, -60, 78]
        ]
      ],
      obstacles: [
        { x: 525, y: -228, radius: 15, type: 'jam' },
        { x: 1270, y: -206, radius: 15, type: 'bush' },
        { x: 1265, y: 122, radius: 15, type: 'stone' },
        { x: 1995, y: 238, radius: 17, type: 'stone' },
        { x: 2235, y: 144, radius: 16, type: 'jam' },
        { x: 2675, y: -102, radius: 15, type: 'bush' }
      ]
    },

    // Level 3: Wiesen-Labyrinth (Branching maze, tricky twists, fair obstacle pockets)
    {
      id: 2,
      name: 'Level 3 · Wiesen-Labyrinth',
      angularSpeed: 5.1,
      startHeading: 0,
      goalRadius: 52,
      seed: 303,
      mainPoints: [
        [0, 0, 90],
        [150, 0, 72],
        [310, -120, 68],
        [490, -240, 88],
        [710, -220, 66],
        [870, -60, 76],
        [860, 160, 68],
        [1050, 290, 88],
        [1280, 230, 70],
        [1430, 50, 68],
        [1640, -110, 92],
        [1880, -160, 68],
        [2080, -20, 68],
        [2060, 190, 70],
        [2270, 290, 90],
        [2510, 210, 68],
        [2710, 40, 92],
        [2950, -80, 68],
        [3190, -30, 84],
        [3420, 40, 88]
      ],
      branches: [
        [
          [490, -240, 64],
          [460, -430, 62],
          [630, -510, 70]
        ],
        [
          [870, -60, 66],
          [1140, -50, 78],
          [1430, 50, 66]
        ],
        [
          [1640, -110, 66],
          [1680, -330, 62],
          [1870, -390, 68]
        ],
        [
          [2270, 290, 64],
          [2460, 430, 62],
          [2700, 360, 68]
        ]
      ],
      obstacles: [
        { x: 492, y: -252, radius: 14, type: 'stone' },
        { x: 1140, y: -64, radius: 14, type: 'bush' },
        { x: 1055, y: 304, radius: 14, type: 'jam' },
        { x: 1645, y: -124, radius: 15, type: 'stone' },
        { x: 2275, y: 304, radius: 14, type: 'bush' },
        { x: 2715, y: 24, radius: 15, type: 'jam' },
        { x: 3185, y: -42, radius: 14, type: 'stone' }
      ]
    },

    // Level 4: Bolzplatz-Kick (Kick 3 soccer balls into goals along the park pitch!)
    {
      id: 3,
      name: 'Level 4 · Bolzplatz-Kick',
      angularSpeed: 4.55,
      startHeading: 0,
      goalRadius: 56,
      seed: 404,
      mainPoints: [
        [0, 0, 100],
        [200, 0, 122],
        [430, 0, 130],
        [630, -90, 96],
        [860, -165, 98],
        [1110, -155, 126],
        [1360, -45, 132],
        [1590, 100, 96],
        [1820, 130, 98],
        [2060, 95, 130],
        [2310, 85, 138],
        [2520, 105, 108]
      ],
      branches: [],
      obstacles: [
        { x: 855, y: -182, radius: 15, type: 'stone' },
        { x: 1710, y: 138, radius: 15, type: 'bush' }
      ],
      balls: [
        { x: 215, y: -10 },
        { x: 1120, y: -145 },
        { x: 2070, y: 92 }
      ],
      soccerGoals: [
        // Goal 1: offset above centerline with roomy path below to walk around
        { x: 420, y: -36, width: 92, depth: 34, angle: Math.PI },
        // Goal 2: angled corner goal in second wide pitch
        { x: 1345, y: -85, width: 94, depth: 34, angle: Math.PI + 0.35 },
        // Goal 3: final penalty goal angled above finish route
        { x: 2305, y: 12, width: 98, depth: 36, angle: Math.PI - 0.3 }
      ]
    }
  ];

  // ---------------------------------------------------------------------------
  // Endless Mode Generator
  // ---------------------------------------------------------------------------
  function createEndlessLevel() {
    const level = {
      id: 'endless',
      name: 'Endlos-Wiese',
      isEndless: true,
      baseAngularSpeed: 4.75,
      start: { x: 0, y: 0, heading: 0 },
      goal: null,
      segments: [],
      obstacles: [],
      soccerGoals: [],
      balls: [],
      decor: [],
      signs: [],
      policeman: null,
      spine: [],
      totalLen: 0,
      _gen: {
        x: 0,
        y: 0,
        hw: 94,
        heading: 0,
        chunkIdx: 0,
        nextSegId: 1,
        nextObsId: 10000,
        seed: Math.floor(Math.random() * 100000) + 1
      }
    };

    const intro = [
      [0, 0, 96],
      [150, 0, 88],
      [310, 0, 84]
    ];
    const chain = buildSmoothChain(intro, 4, level._gen.nextSegId);
    level._gen.nextSegId = chain.nextSegId;
    level.segments.push.apply(level.segments, chain.segments);
    level.decor.push.apply(level.decor, generateDecorAroundSegments(chain.segments, [], 700, level.segments));
    const introProps = generateParkProps(chain.segments, 700, level.segments, true);
    level.signs.push.apply(level.signs, introProps.signs);
    level.policeman = introProps.policeman || { x: 130, y: 145 };

    level._gen.x = 310;
    level._gen.y = 0;
    level._gen.hw = 84;

    extendEndlessLevel(level, 1800);
    return level;
  }

  function extendEndlessLevel(level, targetX) {
    if (!level.isEndless) return;
    const g = level._gen;

    while (g.x < targetX) {
      g.chunkIdx += 1;
      // Smooth logarithmic/asymptotic scaling so width narrows steadily without ever becoming impossible
      const diff = 1 - Math.exp(-g.chunkIdx / 20);
      const baseHW = lerp(88, 54, diff);
      const pts = [[g.x, g.y, g.hw]];

      const chunkSteps = 3;
      for (let s = 0; s < chunkSteps; s++) {
        const seed = g.seed + g.chunkIdx * 47 + s * 13;
        const turn = (hashUnit(seed) - 0.5) * lerp(1.1, 1.9, diff);
        g.heading = clamp(g.heading * 0.55 + turn, -1.1, 1.1);
        const stepLen = 145 + hashUnit(seed + 5) * 60;
        g.x += Math.cos(g.heading) * stepLen;
        g.y += Math.sin(g.heading) * stepLen;

        const widen = s === 1 && hashUnit(seed + 9) < (0.35 + diff * 0.25) ? lerp(26, 14, diff) : 0;
        const hw = baseHW + widen;
        pts.push([g.x, g.y, hw]);
        g.hw = hw;
      }

      const chain = buildSmoothChain(pts, 4, g.nextSegId);
      g.nextSegId = chain.nextSegId;
      level.segments.push.apply(level.segments, chain.segments);

      const newObstacles = [];
      const obsSeed = g.seed + g.chunkIdx * 91;
      if (g.chunkIdx >= 2 && hashUnit(obsSeed) < (0.4 + diff * 0.35) && chain.sampled.length >= 3) {
        const midIdx = Math.floor(chain.sampled.length * 0.5);
        const midSample = chain.sampled[midIdx];
        const prevSample = chain.sampled[Math.max(0, midIdx - 1)];
        const nextSample = chain.sampled[Math.min(chain.sampled.length - 1, midIdx + 1)];
        const localTan = Math.atan2(nextSample.y - prevSample.y, nextSample.x - prevSample.x);

        // Only place an obstacle if a generous >= 58 px passing lane remains clear on the opposite bank
        if (midSample && midSample.hw >= 68) {
          const obsR = lerp(12, 15, hashUnit(obsSeed + 2));
          const maxOffset = Math.max(0, midSample.hw - obsR - 14);
          const sideSign = hashUnit(obsSeed + 4) < 0.5 ? -1 : 1;
          const minOffsetForClearance = Math.max(18, 58 + obsR - midSample.hw);
          if (maxOffset >= minOffsetForClearance) {
            const absOffset = lerp(minOffsetForClearance, maxOffset, 0.35 + 0.65 * hashUnit(obsSeed + 6));
            const sideOffset = sideSign * absOffset;
            const perpAngle = localTan + Math.PI * 0.5;
            const ox = midSample.x + Math.cos(perpAngle) * sideOffset;
            const oy = midSample.y + Math.sin(perpAngle) * sideOffset;

            newObstacles.push({
              id: g.nextObsId++,
              x: ox,
              y: oy,
              radius: obsR,
              type: OBSTACLE_TYPES[g.chunkIdx % OBSTACLE_TYPES.length]
            });
          }
        }
      }

      if (g.chunkIdx >= 4 && hashUnit(obsSeed + 17) < 0.24 && chain.sampled.length >= 8) {
        const a = chain.sampled[1];
        const b = chain.sampled[chain.sampled.length - 2];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const dir = Math.atan2(b.y - a.y, b.x - a.x);
        const side = hashUnit(obsSeed + 21) < 0.5 ? 1 : -1;
        const bulge = (135 + hashUnit(obsSeed + 23) * 45) * side;
        const ctrlX = mx + Math.cos(dir + Math.PI * 0.5) * bulge;
        const ctrlY = my + Math.sin(dir + Math.PI * 0.5) * bulge;
        const brHW = Math.max(54, baseHW * 0.94);
        const brMidHW = Math.max(54, baseHW * 0.9);
        const branchPts = [
          [a.x, a.y, brHW],
          [ctrlX, ctrlY, brMidHW],
          [b.x, b.y, brHW]
        ];
        const brChain = buildSmoothChain(branchPts, 4, g.nextSegId);
        g.nextSegId = brChain.nextSegId;
        level.segments.push.apply(level.segments, brChain.segments);
        level.decor.push.apply(
          level.decor,
          generateDecorAroundSegments(brChain.segments, newObstacles, obsSeed + 500, level.segments)
        );
      }

      level.obstacles.push.apply(level.obstacles, newObstacles);
      level.decor.push.apply(
        level.decor,
        generateDecorAroundSegments(chain.segments, newObstacles, obsSeed + 200, level.segments)
      );
      const chunkProps = generateParkProps(chain.segments, obsSeed + 700, level.segments, false);
      level.signs.push.apply(level.signs, chunkProps.signs);
    }
  }

  function pruneEndlessLevel(level, minX) {
    if (!level.isEndless) return;
    if (level.segments.length < 60) return;

    level.segments = level.segments.filter(function (s) {
      return Math.max(s.x1, s.x2) > minX;
    });
    level.obstacles = level.obstacles.filter(function (o) {
      return o.x + o.radius > minX;
    });
    level.decor = level.decor.filter(function (d) {
      return d.x > minX - 200;
    });
    level.signs = level.signs.filter(function (s) {
      return s.x > minX - 200;
    });
  }

  function createLevel(indexOrEndless) {
    if (indexOrEndless === 'endless') {
      return createEndlessLevel();
    }
    const def = LEVEL_DEFS[indexOrEndless] || LEVEL_DEFS[0];
    return createHandcraftedLevel(def);
  }

  DrehGame.Levels = {
    COUNT: LEVEL_DEFS.length,
    createLevel,
    extendEndlessLevel,
    pruneEndlessLevel
  };
})(window);
