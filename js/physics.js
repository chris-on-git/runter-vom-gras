(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});
  const { clamp, lerp, dist, normalizeAngle, pointToSegmentInfo } = DrehGame.Utils;

  const STRIDE_RADIUS = 42;
  const FOOT_COLLIDER_R = 5.0;
  const BODY_COLLIDER_R = 5.2;
  const DOG_COLLIDER_R = 8.2;

  const POLICE_FAIL_LINES = [
    'Runter vom Gras!',
    'Die Wiese nicht betreten!',
    'Halt! Das gibt ein Knöllchen!',
    'Steht doch da: Nicht betreten!'
  ];

  function createGameState(level, options) {
    const startX = level.start.x;
    const startY = level.start.y;

    const pivotX = startX - 16;
    const pivotY = startY - STRIDE_RADIUS * 0.5;
    const angle = Math.PI * 0.5;
    const swingX = pivotX + Math.cos(angle) * STRIDE_RADIUS;
    const swingY = pivotY + Math.sin(angle) * STRIDE_RADIUS;
    const midX = (pivotX + swingX) * 0.5;
    const midY = (pivotY + swingY) * 0.5;

    const dogEnabled = Boolean(options && options.dogEnabled);
    const dogStrict = Boolean(options && options.dogStrict);
    const rawSpeed = options && typeof options.levelSpeedMultiplier === 'number'
      ? options.levelSpeedMultiplier
      : 1.0;
    const levelSpeedMultiplier = level.isEndless ? 1.0 : clamp(rawSpeed, 0.6, 1.4);

    const dogStartX = startX - 74;
    const dogStartY = startY + 8;
    const leashNodes = [];
    const nodeCount = 5;
    for (let i = 0; i < nodeCount; i++) {
      const t = i / (nodeCount - 1);
      const nx = lerp(midX, dogStartX, t);
      const ny = lerp(midY, dogStartY, t);
      leashNodes.push({ x: nx, y: ny, px: nx, py: ny });
    }

    const balls = (level.balls || []).map(function (b) {
      return Object.assign({}, b);
    });
    const soccerGoals = (level.soccerGoals || []).map(function (g) {
      return Object.assign({}, g);
    });

    const pmStart = level.policeman || { x: startX + 130, y: startY + 145 };

    return {
      level,
      levelSpeedMultiplier,
      status: 'playing', // 'playing' | 'dying' | 'gameover' | 'victory'
      elapsed: 0,
      failTimer: 0,
      failDuration: 0.5,
      failInfo: null,
      policeman: {
        x: pmStart.x,
        y: pmStart.y,
        targetX: pmStart.x,
        targetY: pmStart.y,
        mode: 'idle', // 'idle' | 'chasing' | 'arrived'
        runPhase: 0,
        dustAccum: 0,
        line: ''
      },
      winTimer: 0,
      goalHintCooldown: 0,
      progress: 0,
      maxX: startX,
      scoreMeters: 0,
      steps: 0,
      goalsScored: 0,
      goalsTotal: soccerGoals.length,
      minClearance: 50,
      dogClearance: 50,
      balls,
      soccerGoals,
      player: {
        strideRadius: STRIDE_RADIUS,
        pivotFoot: { x: pivotX, y: pivotY },
        swingFoot: { x: swingX, y: swingY },
        angle,
        direction: -1,
        isLeftPivot: true,
        bodyPos: { x: midX, y: midY },
        bodyVel: { x: 0, y: 0 },
        squash: 0,
        lookAngle: 0
      },
      dog: {
        enabled: dogEnabled,
        strict: dogStrict,
        pos: { x: dogStartX, y: dogStartY },
        prevPos: { x: dogStartX, y: dogStartY },
        facing: 0,
        stepPhase: 0,
        tailPhase: 0,
        leashNodes
      },
      footprints: [],
      particles: [],
      popups: []
    };
  }

  function spawnPopup(state, x, y, text, color) {
    state.popups.push({
      x,
      y,
      text,
      color: color || '#F8C44C',
      life: 0,
      maxLife: 1.15
    });
  }

  function spawnStepParticles(state, x, y) {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.5;
      const spd = 25 + Math.random() * 45;
      state.particles.push({
        kind: 'dust',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 4 + Math.random() * 4,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.18,
        color: '#FFF8CE'
      });
    }
  }

  function spawnFailParticles(state, x, y, hitObstacle) {
    const colors = hitObstacle && hitObstacle.type === 'jam'
      ? ['#E84369', '#FF6B9D', '#FAF49E']
      : ['#3BA944', '#F8C44C', '#FF6B9D', '#FFFDF5'];

    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.35;
      const spd = 70 + Math.random() * 140;
      state.particles.push({
        kind: i % 3 === 0 ? 'star' : 'splat',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        color: colors[i % colors.length]
      });
    }
  }

  function spawnVictoryConfetti(state, x, y) {
    const colors = ['#F8C44C', '#38A3F1', '#FF6B9D', '#3BA944', '#F2545B'];
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 190;
      state.particles.push({
        kind: 'confetti',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        r: 5 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.6,
        color: colors[i % colors.length]
      });
    }
  }

  function switchPivot(state) {
    if (state.status !== 'playing') return false;
    const p = state.player;

    const oldPivotX = p.pivotFoot.x;
    const oldPivotY = p.pivotFoot.y;
    p.pivotFoot.x = p.swingFoot.x;
    p.pivotFoot.y = p.swingFoot.y;
    p.swingFoot.x = oldPivotX;
    p.swingFoot.y = oldPivotY;

    p.angle = normalizeAngle(p.angle + Math.PI);
    p.direction *= -1;
    p.isLeftPivot = !p.isLeftPivot;
    p.squash = 1.0;
    state.steps += 1;

    state.footprints.push({
      x: p.pivotFoot.x,
      y: p.pivotFoot.y,
      angle: p.lookAngle,
      isLeft: p.isLeftPivot,
      life: 0,
      maxLife: 4.5
    });
    if (state.footprints.length > 35) {
      state.footprints.shift();
    }

    spawnStepParticles(state, p.pivotFoot.x, p.pivotFoot.y);
    return true;
  }

  function evaluateGoalBoxMargin(x, y, radius, goal) {
    const mouthDirX = Math.cos(goal.angle);
    const mouthDirY = Math.sin(goal.angle);
    const dx = x - goal.x;
    const dy = y - goal.y;

    const localIn = dx * (-mouthDirX) + dy * (-mouthDirY);
    const localAcross = dx * (-mouthDirY) + dy * mouthDirX;
    const hw = goal.width * 0.5;

    const clampedIn = clamp(localIn, 0, goal.depth);
    const clampedAcross = clamp(localAcross, -hw, hw);
    const d = Math.hypot(localIn - clampedIn, localAcross - clampedAcross);
    return d - (radius + 3);
  }

  function evaluatePointSafety(x, y, radius, level, soccerGoals) {
    let bestPathMargin = -Infinity;
    let nearestSeg = null;
    let nearestInfo = null;
    let nearestHalfW = 0;

    const segs = level.segments;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const info = pointToSegmentInfo(x, y, s.x1, s.y1, s.x2, s.y2);
      const halfW = lerp(s.r1, s.r2, info.t);
      const margin = halfW - info.dist - radius;
      if (margin > bestPathMargin) {
        bestPathMargin = margin;
        nearestSeg = s;
        nearestInfo = info;
        nearestHalfW = halfW;
      }
    }

    let minObsMargin = Infinity;
    let hitObstacle = null;
    const obstacles = level.obstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const d = dist(x, y, o.x, o.y);
      // Forgiving 78% obstacle hitbox so grazing the ink outline feels fair
      const margin = d - (o.radius * 0.78 + radius);
      if (margin < minObsMargin) {
        minObsMargin = margin;
        if (margin < 0) hitObstacle = o;
      }
    }

    let minGoalMargin = Infinity;
    let hitGoal = null;
    const goals = soccerGoals || level.soccerGoals || [];
    for (let g = 0; g < goals.length; g++) {
      const goal = goals[g];
      const margin = evaluateGoalBoxMargin(x, y, radius, goal);
      if (margin < minGoalMargin) {
        minGoalMargin = margin;
        if (margin < 0) hitGoal = goal;
      }
    }

    const totalMargin = Math.min(bestPathMargin, minObsMargin, minGoalMargin);
    return {
      safe: totalMargin >= 0,
      margin: totalMargin,
      offPath: bestPathMargin < 0,
      hitObstacle: minObsMargin < 0 ? hitObstacle : null,
      hitGoal: minGoalMargin < 0 ? hitGoal : null,
      nearestSeg,
      nearestInfo,
      nearestHalfW
    };
  }

  function computeSpineProgress(x, y, level) {
    if (!level.spine || level.spine.length < 2 || level.totalLen <= 0) return 0;
    let bestDist = Infinity;
    let bestLen = 0;
    const spine = level.spine;
    for (let i = 0; i < spine.length - 1; i++) {
      const a = spine[i];
      const b = spine[i + 1];
      const info = pointToSegmentInfo(x, y, a.x, a.y, b.x, b.y);
      if (info.dist < bestDist) {
        bestDist = info.dist;
        bestLen = lerp(a.cumLen, b.cumLen, info.t);
      }
    }
    return clamp(bestLen / level.totalLen, 0, 1);
  }

  function updateDogVerlet(state, dt) {
    const dog = state.dog;
    if (!dog.enabled) return;

    const p = state.player;
    const anchorX = p.bodyPos.x;
    const anchorY = p.bodyPos.y;

    const vx = (dog.pos.x - dog.prevPos.x) * 0.86;
    const vy = (dog.pos.y - dog.prevPos.y) * 0.86;
    dog.prevPos.x = dog.pos.x;
    dog.prevPos.y = dog.pos.y;

    dog.pos.x += vx;
    dog.pos.y += vy;

    const dx = anchorX - dog.pos.x;
    const dy = anchorY - dog.pos.y;
    const d = Math.hypot(dx, dy) || 1;
    const restLen = 58;
    const minKeepDist = 26;

    if (d > restLen) {
      const stretch = d - restLen;
      const pull = Math.min(stretch * 11.5 * dt, stretch * 0.55);
      dog.pos.x += (dx / d) * pull;
      dog.pos.y += (dy / d) * pull;

      const perpX = -dy / d;
      const perpY = dx / d;
      const wiggle = Math.sin(state.elapsed * 7.5) * 18 * dt;
      dog.pos.x += perpX * wiggle;
      dog.pos.y += perpY * wiggle;
    } else if (d < minKeepDist) {
      const push = (minKeepDist - d) * 0.2;
      dog.pos.x -= (dx / d) * push;
      dog.pos.y -= (dy / d) * push;
    }

    const maxLen = 84;
    const dx2 = anchorX - dog.pos.x;
    const dy2 = anchorY - dog.pos.y;
    const d2 = Math.hypot(dx2, dy2) || 1;
    if (d2 > maxLen) {
      const excess = d2 - maxLen;
      dog.pos.x += (dx2 / d2) * excess * 0.7;
      dog.pos.y += (dy2 / d2) * excess * 0.7;
    }

    const moveSpeed = Math.hypot(dog.pos.x - dog.prevPos.x, dog.pos.y - dog.prevPos.y) / Math.max(dt, 0.001);
    dog.stepPhase += (2.5 + moveSpeed * 0.08) * dt;
    dog.tailPhase += (7 + moveSpeed * 0.05) * dt;

    if (d > 8) {
      const targetFacing = Math.atan2(anchorY - dog.pos.y, anchorX - dog.pos.x);
      const diff = normalizeAngle(targetFacing - dog.facing);
      dog.facing = normalizeAngle(dog.facing + diff * Math.min(1, 10 * dt));
    }

    const nodes = dog.leashNodes;
    const segLen = 14;
    for (let i = 1; i < nodes.length - 1; i++) {
      const n = nodes[i];
      const nvx = (n.x - n.px) * 0.85;
      const nvy = (n.y - n.py) * 0.85;
      n.px = n.x;
      n.py = n.y;
      n.x += nvx;
      n.y += nvy + 22 * dt;
    }

    for (let iter = 0; iter < 5; iter++) {
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
      nodes[nodes.length - 1].x = dog.pos.x;
      nodes[nodes.length - 1].y = dog.pos.y;

      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const ldx = b.x - a.x;
        const ldy = b.y - a.y;
        const ld = Math.hypot(ldx, ldy) || 0.001;
        if (ld > segLen) {
          const diff = (ld - segLen) / ld;
          if (i === 0) {
            b.x -= ldx * diff;
            b.y -= ldy * diff;
          } else if (i + 1 === nodes.length - 1) {
            a.x += ldx * diff;
            a.y += ldy * diff;
          } else {
            a.x += ldx * diff * 0.5;
            a.y += ldy * diff * 0.5;
            b.x -= ldx * diff * 0.5;
            b.y -= ldy * diff * 0.5;
          }
        }
      }
    }
  }

  function bounceBallOffSegment(b, x1, y1, x2, y2, wallR) {
    const info = pointToSegmentInfo(b.x, b.y, x1, y1, x2, y2);
    const minDist = b.radius + wallR;
    if (info.dist < minDist && info.dist > 0.0001) {
      const nx = (b.x - info.closestX) / info.dist;
      const ny = (b.y - info.closestY) / info.dist;
      b.x = info.closestX + nx * minDist;
      b.y = info.closestY + ny * minDist;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= 1.75 * vn * nx;
        b.vy -= 1.75 * vn * ny;
      }
    }
  }

  function bounceBallOffPoint(b, px, py, pointR) {
    const dx = b.x - px;
    const dy = b.y - py;
    const d = Math.hypot(dx, dy);
    const minDist = b.radius + pointR;
    if (d < minDist && d > 0.0001) {
      const nx = dx / d;
      const ny = dy / d;
      b.x = px + nx * minDist;
      b.y = py + ny * minDist;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= 1.75 * vn * nx;
        b.vy -= 1.75 * vn * ny;
      }
    }
  }

  function updateSoccer(state, dt, callbacks) {
    const balls = state.balls;
    const goals = state.soccerGoals;

    for (let g = 0; g < goals.length; g++) {
      if (goals[g].netShake > 0) {
        goals[g].netShake = Math.max(0, goals[g].netShake - dt * 2.5);
      }
    }

    if (!balls.length) return;
    const p = state.player;
    const swingTan = p.angle + (p.direction > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    const swingDirX = Math.cos(swingTan);
    const swingDirY = Math.sin(swingTan);

    const kickers = [
      { kind: 'swing', x: p.swingFoot.x, y: p.swingFoot.y, r: 9.5, speed: 550 },
      { kind: 'pivot', x: p.pivotFoot.x, y: p.pivotFoot.y, r: 9.5, speed: 440 },
      { kind: 'body', x: p.bodyPos.x, y: p.bodyPos.y, r: 12.5, speed: 420 }
    ];
    if (state.dog.enabled) {
      kickers.push({ kind: 'dog', x: state.dog.pos.x, y: state.dog.pos.y, r: 9, speed: 360 });
    }

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      b.kickCooldown = b.kickCooldown ? Math.max(0, b.kickCooldown - dt) : 0;

      if (!b.scored) {
        // Ball is a true solid object: kick briskly away on any contact (never carried/stuck)
        for (let k = 0; k < kickers.length; k++) {
          const kr = kickers[k];
          const dx = b.x - kr.x;
          const dy = b.y - kr.y;
          const d = Math.hypot(dx, dy);
          const minDist = b.radius + kr.r;

          if (d < minDist) {
            const pushX = d > 0.001 ? dx / d : swingDirX;
            const pushY = d > 0.001 ? dy / d : swingDirY;

            // Push well clear of character so it never sticks to foot or body
            b.x = kr.x + pushX * (minDist + 4);
            b.y = kr.y + pushY * (minDist + 4);

            if (b.kickCooldown <= 0) {
              let dirX = pushX;
              let dirY = pushY;
              if (kr.kind === 'swing') {
                dirX = pushX * 0.58 + swingDirX * 0.42;
                dirY = pushY * 0.58 + swingDirY * 0.42;
              }
              const len = Math.hypot(dirX, dirY) || 1;
              b.vx = (dirX / len) * kr.speed;
              b.vy = (dirY / len) * kr.speed;
              b.kickCooldown = 0.06;
              spawnStepParticles(state, b.x, b.y);
              if (callbacks && callbacks.onKick) callbacks.onKick();
            } else {
              // Ensure ball never gets passively carried during cooldown
              const vn = b.vx * pushX + b.vy * pushY;
              if (vn < 300) {
                b.vx += pushX * (320 - vn);
                b.vy += pushY * (320 - vn);
              }
            }
          }
        }
      }

      // Move & apply lighter grass friction so a light kick glides cleanly into the goal
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const damp = Math.pow(0.36, dt);
      b.vx *= damp;
      b.vy *= damp;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed < 4) {
        b.vx = 0;
        b.vy = 0;
      } else {
        b.rot += speed * dt * 0.08;
      }

      // Check goal scoring & solid goal post/net collisions
      if (!b.scored) {
        for (let g = 0; g < goals.length; g++) {
          const goal = goals[g];
          const mouthDirX = Math.cos(goal.angle);
          const mouthDirY = Math.sin(goal.angle);
          const inX = -mouthDirX;
          const inY = -mouthDirY;
          const acrossX = -mouthDirY;
          const acrossY = mouthDirX;
          const hw = goal.width * 0.5;

          const dx = b.x - goal.x;
          const dy = b.y - goal.y;
          const localIn = dx * inX + dy * inY;
          const localAcross = dx * acrossX + dy * acrossY;

          // Score if entering open mouth
          if (!goal.scored && localIn >= -2 && localIn <= goal.depth + 6 && Math.abs(localAcross) <= hw - 6) {
            goal.scored = true;
            goal.netShake = 1.0;
            b.scored = true;
            b.vx *= 0.18;
            b.vy *= 0.18;
            state.goalsScored += 1;
            spawnVictoryConfetti(state, goal.x, goal.y);
            spawnPopup(state, goal.x, goal.y - 36, 'TOOOOR!', '#F8C44C');
            if (callbacks && callbacks.onGoalScored) {
              callbacks.onGoalScored(goal);
            }
            break;
          }

          // Solid goalposts & net walls (so balls bounce off posts and exterior net!)
          const lpX = goal.x - acrossX * hw;
          const lpY = goal.y - acrossY * hw;
          const rpX = goal.x + acrossX * hw;
          const rpY = goal.y + acrossY * hw;
          const lbX = lpX + inX * goal.depth;
          const lbY = lpY + inY * goal.depth;
          const rbX = rpX + inX * goal.depth;
          const rbY = rpY + inY * goal.depth;

          bounceBallOffPoint(b, lpX, lpY, 6);
          bounceBallOffPoint(b, rpX, rpY, 6);
          bounceBallOffSegment(b, lpX, lpY, lbX, lbY, 4);
          bounceBallOffSegment(b, rpX, rpY, rbX, rbY, 4);
          bounceBallOffSegment(b, lbX, lbY, rbX, rbY, 4);
        }
      }

      // Keep unscored balls inside the walkable court (bounce off grass edge & obstacles)
      if (!b.scored) {
        const res = evaluatePointSafety(b.x, b.y, b.radius, state.level, null);
        if (res.offPath && res.nearestInfo) {
          const maxDist = Math.max(4, res.nearestHalfW - b.radius);
          const d = res.nearestInfo.dist;
          if (d > maxDist && d > 0.001) {
            const nx = (res.nearestInfo.closestX - b.x) / d;
            const ny = (res.nearestInfo.closestY - b.y) / d;
            b.x = res.nearestInfo.closestX - nx * maxDist;
            b.y = res.nearestInfo.closestY - ny * maxDist;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= 1.72 * vn * nx;
              b.vy -= 1.72 * vn * ny;
            }
          }
        }
        if (res.hitObstacle) {
          bounceBallOffPoint(b, res.hitObstacle.x, res.hitObstacle.y, res.hitObstacle.radius);
        }
      }
    }
  }

  function describeFailure(targetName, evalResult) {
    if (evalResult.hitGoal) {
      if (targetName === 'dog') {
        return 'Wuff! Dein Hund hat sich im Fußballtor verheddert!';
      }
      return 'Klonk! Gegen das Fußballtor gerannt – da musst du drumherum!';
    }
    if (evalResult.hitObstacle) {
      const t = evalResult.hitObstacle.type;
      if (targetName === 'dog') {
        return t === 'jam'
          ? 'Wuff! Dein Hund hat die Erdbeermarmelade geschleckt!'
          : 'Uups! Dein Hund ist gegen ein Hindernis gedotzt!';
      }
      if (t === 'jam') return 'Flutsch! Voll in die klebrige Erdbeermarmelade!';
      if (t === 'bush') return 'Autsch! Im pieksigen Beerenbusch gelandet!';
      return 'Klonk! Über einen Kieselstein gestolpert!';
    }
    if (targetName === 'dog') {
      return 'Polizist: „Hey! Auch dein Hund muss runter vom Gras!“';
    }
    return 'Polizist: „Runter vom Gras! Die Wiese nicht betreten!“';
  }

  function triggerFail(state, x, y, who, evalResult, callbacks) {
    state.status = 'dying';
    state.failTimer = 0;
    const isLawnViolation = !evalResult.hitObstacle && !evalResult.hitGoal;
    // Snappy arcade fail timings (<1s total restart loop) while keeping the policeman gag crisp
    state.failDuration = isLawnViolation ? 0.54 : 0.32;

    state.failInfo = {
      x,
      y,
      who,
      isLawnViolation,
      reason: describeFailure(who, evalResult)
    };

    if (isLawnViolation) {
      const pm = state.policeman;
      const d = dist(pm.x, pm.y, x, y);
      // If policeman is off-screen far back, start his sprint just outside the visible viewport
      if (d > 280) {
        const entryAngle = Math.PI + (Math.random() - 0.5) * 1.1;
        pm.x = x + Math.cos(entryAngle) * 260;
        pm.y = y + Math.sin(entryAngle) * 200;
      }
      pm.targetX = x + 44;
      pm.targetY = y - 10;
      pm.mode = 'chasing';
      pm.runPhase = 0;
      pm.dustAccum = 0;
      pm.line = POLICE_FAIL_LINES[state.steps % POLICE_FAIL_LINES.length];
    }

    spawnFailParticles(state, x, y, evalResult.hitObstacle);
    if (callbacks && callbacks.onFail) {
      callbacks.onFail(state.failInfo);
    }
  }

  function updateParticlesAndPrints(state, dt) {
    for (let i = state.footprints.length - 1; i >= 0; i--) {
      state.footprints[i].life += dt;
      if (state.footprints[i].life >= state.footprints[i].maxLife) {
        state.footprints.splice(i, 1);
      }
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.08, dt);
      pt.vy *= Math.pow(0.08, dt);
      if (pt.kind === 'confetti') {
        pt.vy += 120 * dt;
      }
      if (pt.vrot) {
        pt.rot += pt.vrot * dt;
      }
    }

    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.life += dt;
      pop.y -= 28 * dt;
      if (pop.life >= pop.maxLife) {
        state.popups.splice(i, 1);
      }
    }
  }

  function stepPhysics(state, dt, callbacks) {
    updateParticlesAndPrints(state, dt);

    if (state.status === 'dying') {
      state.failTimer += dt;
      const pm = state.policeman;
      if (pm && pm.mode === 'chasing') {
        const dx = pm.targetX - pm.x;
        const dy = pm.targetY - pm.y;
        const d = Math.hypot(dx, dy);
        const sprintSpeed = 1280;
        pm.runPhase += 44 * dt;
        pm.dustAccum += dt;
        if (pm.dustAccum >= 0.045) {
          pm.dustAccum = 0;
          state.particles.push({
            kind: 'dust',
            x: pm.x,
            y: pm.y + 7,
            vx: -dx * 0.25,
            vy: -dy * 0.25,
            r: 5,
            life: 0,
            maxLife: 0.28,
            color: '#FFFDF5'
          });
        }
        if (d <= sprintSpeed * dt) {
          pm.x = pm.targetX;
          pm.y = pm.targetY;
          pm.mode = 'arrived';
          spawnStepParticles(state, pm.x, pm.y + 8);
        } else {
          pm.x += (dx / d) * sprintSpeed * dt;
          pm.y += (dy / d) * sprintSpeed * dt;
        }
      }

      if (state.failTimer >= state.failDuration) {
        state.status = 'gameover';
        if (callbacks && callbacks.onGameOver) {
          callbacks.onGameOver(state.failInfo);
        }
      }
      return;
    }

    if (state.status !== 'playing') {
      if (state.status === 'victory') {
        state.winTimer += dt;
      }
      return;
    }

    state.elapsed += dt;
    if (state.goalHintCooldown > 0) {
      state.goalHintCooldown = Math.max(0, state.goalHintCooldown - dt);
    }

    const p = state.player;
    p.squash = Math.max(0, p.squash - dt * 5.2);

    // Smooth asymptotic speed increase up to +2.40 rad/s (max ~7.15 rad/s) matching API anti-cheat ceiling
    // Hand-crafted levels honor user's custom speed multiplier; Endloswiese stays locked at 1.0x for fair global scores
    const speedBonus = state.level.isEndless
      ? 2.4 * (1 - Math.exp(-state.scoreMeters / 220))
      : 0;
    const speedMult = state.level.isEndless ? 1.0 : (state.levelSpeedMultiplier || 1.0);
    const angularSpeed = (state.level.baseAngularSpeed + speedBonus) * speedMult;

    const subSteps = 2;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      p.angle = normalizeAngle(p.angle + angularSpeed * p.direction * subDt);
      p.swingFoot.x = p.pivotFoot.x + Math.cos(p.angle) * p.strideRadius;
      p.swingFoot.y = p.pivotFoot.y + Math.sin(p.angle) * p.strideRadius;

      const midX = (p.pivotFoot.x + p.swingFoot.x) * 0.5;
      const midY = (p.pivotFoot.y + p.swingFoot.y) * 0.5;

      const stiffness = 210;
      const damping = 22;
      const ax = (midX - p.bodyPos.x) * stiffness - p.bodyVel.x * damping;
      const ay = (midY - p.bodyPos.y) * stiffness - p.bodyVel.y * damping;
      p.bodyVel.x += ax * subDt;
      p.bodyVel.y += ay * subDt;
      p.bodyPos.x += p.bodyVel.x * subDt;
      p.bodyPos.y += p.bodyVel.y * subDt;

      const tanAngle = p.angle + (p.direction > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      const angleDelta = normalizeAngle(tanAngle - p.lookAngle);
      p.lookAngle = normalizeAngle(p.lookAngle + angleDelta * Math.min(1, 10 * subDt));

      updateDogVerlet(state, subDt);
      updateSoccer(state, subDt, callbacks);

      const checks = [
        { name: 'swing', x: p.swingFoot.x, y: p.swingFoot.y, r: FOOT_COLLIDER_R },
        { name: 'pivot', x: p.pivotFoot.x, y: p.pivotFoot.y, r: FOOT_COLLIDER_R },
        { name: 'body', x: p.bodyPos.x, y: p.bodyPos.y, r: BODY_COLLIDER_R }
      ];

      let minClear = Infinity;
      for (let c = 0; c < checks.length; c++) {
        const chk = checks[c];
        const res = evaluatePointSafety(chk.x, chk.y, chk.r, state.level, state.soccerGoals);
        if (res.margin < minClear) minClear = res.margin;
        if (!res.safe) {
          triggerFail(state, chk.x, chk.y, chk.name, res, callbacks);
          return;
        }
      }
      state.minClearance = minClear;

      if (state.dog.enabled) {
        const dogRes = evaluatePointSafety(
          state.dog.pos.x,
          state.dog.pos.y,
          DOG_COLLIDER_R,
          state.level,
          state.soccerGoals
        );
        state.dogClearance = dogRes.margin;
        if (state.dog.strict && !dogRes.safe) {
          triggerFail(state, state.dog.pos.x, state.dog.pos.y, 'dog', dogRes, callbacks);
          return;
        }
      }

      if (state.level.goal) {
        const g = state.level.goal;
        if (dist(midX, midY, g.x, g.y) <= g.radius) {
          if (state.goalsTotal > 0 && state.goalsScored < state.goalsTotal) {
            if (state.goalHintCooldown <= 0) {
              const missing = state.goalsTotal - state.goalsScored;
              spawnPopup(
                state,
                g.x,
                g.y - 45,
                'Noch ' + missing + (missing === 1 ? ' Tor!' : ' Tore!'),
                '#FF6B9D'
              );
              state.goalHintCooldown = 1.6;
            }
          } else {
            state.status = 'victory';
            state.progress = 1;
            state.winTimer = 0;
            spawnVictoryConfetti(state, g.x, g.y);
            if (callbacks && callbacks.onVictory) {
              callbacks.onVictory();
            }
            return;
          }
        }
      }
    }

    if (state.level.isEndless) {
      if (p.bodyPos.x > state.maxX) {
        state.maxX = p.bodyPos.x;
        state.scoreMeters = Math.max(0, Math.floor((state.maxX - state.level.start.x) / 26));
      }
    } else {
      const prog = computeSpineProgress(p.bodyPos.x, p.bodyPos.y, state.level);
      state.progress = Math.max(state.progress, prog);
    }
  }

  function setDogOptions(state, enabled, strict) {
    if (!state || !state.dog) return;
    const wasEnabled = state.dog.enabled;
    state.dog.enabled = Boolean(enabled);
    state.dog.strict = Boolean(strict);

    if (state.dog.enabled && !wasEnabled) {
      // Spawn dog right behind player's current body position so mid-game toggle never warps across grass
      const p = state.player;
      const backX = -Math.cos(p.lookAngle || 0);
      const backY = -Math.sin(p.lookAngle || 0);
      const startX = p.bodyPos.x + backX * 42;
      const startY = p.bodyPos.y + backY * 42;
      state.dog.pos.x = startX;
      state.dog.pos.y = startY;
      state.dog.prevPos.x = startX;
      state.dog.prevPos.y = startY;
      const nodes = state.dog.leashNodes;
      for (let i = 0; i < nodes.length; i++) {
        const t = i / (nodes.length - 1);
        nodes[i].x = lerp(p.bodyPos.x, startX, t);
        nodes[i].y = lerp(p.bodyPos.y, startY, t);
        nodes[i].px = nodes[i].x;
        nodes[i].py = nodes[i].y;
      }
      state.dogClearance = 50;
    }
  }

  function setLevelSpeedMultiplier(state, mult) {
    if (!state || !state.level || state.level.isEndless) return;
    state.levelSpeedMultiplier = clamp(Number(mult) || 1.0, 0.6, 1.4);
  }

  DrehGame.Physics = {
    createGameState,
    switchPivot,
    stepPhysics,
    setDogOptions,
    setLevelSpeedMultiplier
  };
})(window);
