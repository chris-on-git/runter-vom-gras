(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});
  const { hashSigned, boilOffset, clamp } = DrehGame.Utils;

  const COLORS = {
    ink: '#1A1715',
    grass: '#3BA944',
    grassDark: '#26782E',
    path: '#FAF49E',
    pathPebble: '#E4DA75',
    honey: '#F8C44C',
    blue: '#38A3F1',
    pink: '#FF6B9D',
    red: '#F2545B',
    jam: '#E84369',
    jamHighlight: '#FF8FA8',
    stone: '#9AA5B1',
    stoneShade: '#7B8794',
    bush: '#257A32',
    skin: '#FFE2B8',
    white: '#FFFDF5',
    dogFur: '#E88B38',
    dogEar: '#B55B18'
  };

  function traceBoilCircle(ctx, x, y, r, seed, boilFrame, amp, segments) {
    const count = segments || 12;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count;
      const jitter = hashSigned(seed + i * 19, boilFrame) * (amp || 1.5);
      const rr = Math.max(1, r + jitter);
      pts.push({
        x: x + Math.cos(a) * rr,
        y: y + Math.sin(a) * rr
      });
    }

    ctx.beginPath();
    const firstMidX = (pts[count - 1].x + pts[0].x) * 0.5;
    const firstMidY = (pts[count - 1].y + pts[0].y) * 0.5;
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < count; i++) {
      const next = pts[(i + 1) % count];
      const midX = (pts[i].x + next.x) * 0.5;
      const midY = (pts[i].y + next.y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    ctx.closePath();
  }

  function drawBoilCircle(ctx, x, y, r, fill, stroke, lineWidth, seed, boilFrame, amp) {
    traceBoilCircle(ctx, x, y, r, seed, boilFrame, amp, 12);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 3.5;
      ctx.stroke();
    }
  }

  function drawBoilLine(ctx, x1, y1, x2, y2, seed, boilFrame, amp) {
    const mx = (x1 + x2) * 0.5 + hashSigned(seed + 7, boilFrame) * (amp || 1.8);
    const my = (y1 + y2) * 0.5 + hashSigned(seed + 13, boilFrame) * (amp || 1.8);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
  }

  function getViewBounds(camera, viewW, viewH) {
    const halfW = (viewW * 0.5) / camera.scale + 260;
    const halfH = (viewH * 0.5) / camera.scale + 260;
    return {
      minX: camera.x - halfW,
      maxX: camera.x + halfW,
      minY: camera.y - halfH,
      maxY: camera.y + halfH
    };
  }

  function isSegmentVisible(s, bounds) {
    const pad = Math.max(s.r1, s.r2) + 20;
    const sMinX = Math.min(s.x1, s.x2) - pad;
    const sMaxX = Math.max(s.x1, s.x2) + pad;
    const sMinY = Math.min(s.y1, s.y2) - pad;
    const sMaxY = Math.max(s.y1, s.y2) + pad;
    return !(sMaxX < bounds.minX || sMinX > bounds.maxX || sMaxY < bounds.minY || sMinY > bounds.maxY);
  }

  function fillTaperedCapsule(ctx, x1, y1, r1, x2, y2, r2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    ctx.beginPath();
    if (d <= Math.abs(r1 - r2) + 0.05) {
      const bigX = r1 >= r2 ? x1 : x2;
      const bigY = r1 >= r2 ? y1 : y2;
      ctx.arc(bigX, bigY, Math.max(r1, r2), 0, Math.PI * 2);
    } else {
      const baseAngle = Math.atan2(dy, dx);
      const alpha = Math.acos(clamp((r1 - r2) / d, -1, 1));
      ctx.arc(x1, y1, r1, baseAngle + alpha, baseAngle - alpha, false);
      ctx.arc(x2, y2, r2, baseAngle - alpha, baseAngle + alpha, false);
      ctx.closePath();
    }
    ctx.fill();
  }

  function drawPath(ctx, level, bounds, boilFrame) {
    const visible = [];
    for (let i = 0; i < level.segments.length; i++) {
      const s = level.segments[i];
      if (!isSegmentVisible(s, bounds)) continue;
      const b1 = boilOffset(Math.round(s.x1) * 7 + Math.round(s.y1), boilFrame, 1.3);
      const b2 = boilOffset(Math.round(s.x2) * 7 + Math.round(s.y2), boilFrame, 1.3);
      visible.push({
        x1: s.x1 + b1.x,
        y1: s.y1 + b1.y,
        x2: s.x2 + b2.x,
        y2: s.y2 + b2.y,
        r1: s.r1,
        r2: s.r2
      });
    }

    // Pass 1: Unified thick ink outline (4px border) matching exact tapered path radii
    ctx.fillStyle = COLORS.ink;
    for (let i = 0; i < visible.length; i++) {
      const v = visible[i];
      fillTaperedCapsule(ctx, v.x1, v.y1, v.r1 + 4, v.x2, v.y2, v.r2 + 4);
    }

    // Pass 2: Warm cream walkable surface matching physics lerp(r1, r2, t) exactly
    ctx.fillStyle = COLORS.path;
    for (let i = 0; i < visible.length; i++) {
      const v = visible[i];
      fillTaperedCapsule(ctx, v.x1, v.y1, v.r1, v.x2, v.y2, v.r2);
    }
  }

  function drawDecor(ctx, decorList, bounds, boilFrame) {
    for (let i = 0; i < decorList.length; i++) {
      const d = decorList[i];
      if (d.x < bounds.minX || d.x > bounds.maxX || d.y < bounds.minY || d.y > bounds.maxY) {
        continue;
      }

      if (d.kind === 'pebble') {
        drawBoilCircle(ctx, d.x, d.y, 4.2 * d.scale, COLORS.pathPebble, null, 0, d.id, boilFrame, 0.7);
      } else if (d.kind === 'tuft') {
        const s = 10 * d.scale;
        ctx.strokeStyle = COLORS.grassDark;
        ctx.lineWidth = 3;
        drawBoilLine(ctx, d.x, d.y, d.x - s * 0.7, d.y - s, d.id, boilFrame, 1.1);
        drawBoilLine(ctx, d.x, d.y, d.x + s * 0.1, d.y - s * 1.2, d.id + 3, boilFrame, 1.1);
        drawBoilLine(ctx, d.x, d.y, d.x + s * 0.8, d.y - s * 0.85, d.id + 5, boilFrame, 1.1);
      } else if (d.kind === 'clover') {
        ctx.fillStyle = COLORS.grassDark;
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = 2.4;
        for (let p = 0; p < 3; p++) {
          const a = (Math.PI * 2 * p) / 3 + (d.id % 5);
          const lx = d.x + Math.cos(a) * 5 * d.scale;
          const ly = d.y + Math.sin(a) * 5 * d.scale;
          drawBoilCircle(ctx, lx, ly, 4.5 * d.scale, COLORS.grassDark, COLORS.ink, 2.2, d.id + p, boilFrame, 0.7);
        }
      } else if (d.kind === 'flower') {
        const r = 4.6 * d.scale;
        for (let p = 0; p < 4; p++) {
          const a = (Math.PI * 2 * p) / 4 + 0.4;
          const px = d.x + Math.cos(a) * r * 1.15;
          const py = d.y + Math.sin(a) * r * 1.15;
          drawBoilCircle(ctx, px, py, r * 0.75, d.color, COLORS.ink, 2.3, d.id + p * 7, boilFrame, 0.6);
        }
        drawBoilCircle(ctx, d.x, d.y, r * 0.55, COLORS.honey, COLORS.ink, 2.3, d.id + 99, boilFrame, 0.5);
      }
    }
  }

  function drawObstacles(ctx, obstacles, bounds, boilFrame) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.x + o.radius < bounds.minX || o.x - o.radius > bounds.maxX ||
          o.y + o.radius < bounds.minY || o.y - o.radius > bounds.maxY) {
        continue;
      }

      if (o.type === 'stone') {
        drawBoilCircle(ctx, o.x, o.y, o.radius, COLORS.stone, COLORS.ink, 3.8, o.id, boilFrame, 2.0);
        // Flat highlight/shade patch
        drawBoilCircle(
          ctx,
          o.x + o.radius * 0.2,
          o.y + o.radius * 0.22,
          o.radius * 0.48,
          COLORS.stoneShade,
          null,
          0,
          o.id + 11,
          boilFrame,
          1.2
        );
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = 2.5;
        drawBoilLine(
          ctx,
          o.x - o.radius * 0.35,
          o.y - o.radius * 0.25,
          o.x + o.radius * 0.1,
          o.y - o.radius * 0.05,
          o.id + 23,
          boilFrame,
          1.0
        );
      } else if (o.type === 'jam') {
        // Sticky strawberry jam puddle
        drawBoilCircle(ctx, o.x, o.y, o.radius, COLORS.jam, COLORS.ink, 3.6, o.id, boilFrame, 2.8);
        drawBoilCircle(
          ctx,
          o.x - o.radius * 0.26,
          o.y - o.radius * 0.24,
          o.radius * 0.28,
          COLORS.jamHighlight,
          null,
          0,
          o.id + 5,
          boilFrame,
          0.9
        );
        // Tiny jam seeds
        ctx.fillStyle = COLORS.path;
        for (let s = 0; s < 3; s++) {
          const sx = o.x + hashSigned(o.id + s * 17, 0) * o.radius * 0.45;
          const sy = o.y + hashSigned(o.id + s * 29, 0) * o.radius * 0.45;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Prickly berry bush
        for (let b = 0; b < 5; b++) {
          const a = (Math.PI * 2 * b) / 5;
          const bx = o.x + Math.cos(a) * o.radius * 0.42;
          const by = o.y + Math.sin(a) * o.radius * 0.42;
          drawBoilCircle(ctx, bx, by, o.radius * 0.56, COLORS.bush, COLORS.ink, 3.2, o.id + b * 9, boilFrame, 1.5);
        }
        drawBoilCircle(ctx, o.x, o.y, o.radius * 0.65, COLORS.grass, null, 0, o.id + 55, boilFrame, 1.3);
        // Bright pink berries
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + 0.5;
          const px = o.x + Math.cos(a) * o.radius * 0.38;
          const py = o.y + Math.sin(a) * o.radius * 0.38;
          drawBoilCircle(ctx, px, py, 4.3, COLORS.pink, COLORS.ink, 2.2, o.id + 80 + k, boilFrame, 0.5);
        }
      }
    }
  }

  function drawSigns(ctx, signs, bounds, boilFrame) {
    if (!signs) return;
    for (let i = 0; i < signs.length; i++) {
      const s = signs[i];
      if (s.x < bounds.minX - 60 || s.x > bounds.maxX + 60 || s.y < bounds.minY - 60 || s.y > bounds.maxY + 60) {
        continue;
      }

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.tilt || 0);

      // Ground shadow
      ctx.fillStyle = 'rgba(26, 23, 21, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wooden post
      ctx.fillStyle = '#B87333';
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-4, -2, 8, 17, 3);
      ctx.fill();
      ctx.stroke();

      // White/red prohibition sign board
      ctx.fillStyle = COLORS.white;
      ctx.beginPath();
      ctx.roundRect(-42, -29, 84, 30, 7);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = COLORS.red;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-38, -25, 76, 22, 4);
      ctx.stroke();

      // Render "DIE WIESE / NICHT BETRETEN" cleanly on 2 lines
      ctx.fillStyle = COLORS.ink;
      ctx.font = '900 7.8px "Fredoka", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (s.text === 'DIE WIESE NICHT BETRETEN') {
        ctx.fillText('DIE WIESE', 0, -18);
        ctx.fillText('NICHT BETRETEN', 0, -9.5);
      } else {
        ctx.fillText(s.text, 0, -14);
      }

      ctx.restore();
    }
  }

  function drawPoliceman(ctx, pm, bounds, targetPos, boilFrame) {
    if (!pm) return;
    if (pm.mode === 'idle') {
      if (pm.x < bounds.minX - 60 || pm.x > bounds.maxX + 60 || pm.y < bounds.minY - 60 || pm.y > bounds.maxY + 60) {
        return;
      }
    }

    const x = pm.x;
    const y = pm.y;
    const isChasing = pm.mode === 'chasing';
    const isArrived = pm.mode === 'arrived';
    const isAngry = isChasing || isArrived;
    const seed = 777;

    ctx.save();
    ctx.translate(x, y);

    const gazeAngle = Math.atan2(targetPos.y - y, targetPos.x - x);
    const gx = Math.cos(gazeAngle) * 1.8;
    const gy = Math.sin(gazeAngle) * 1.4;

    // Speed lines & frantic lean while sprinting across the lawn
    if (isChasing) {
      const moveAngle = Math.atan2(pm.targetY - y, pm.targetX - x);
      const bx = -Math.cos(moveAngle);
      const by = -Math.sin(moveAngle);
      ctx.strokeStyle = 'rgba(255, 253, 245, 0.85)';
      ctx.lineWidth = 3;
      for (let k = -1; k <= 1; k++) {
        const ox = -by * k * 9;
        const oy = bx * k * 9 - 10;
        ctx.beginPath();
        ctx.moveTo(ox + bx * 14, oy + by * 14);
        ctx.lineTo(ox + bx * 36, oy + by * 36);
        ctx.stroke();
      }
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(26, 23, 21, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 9, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lean forward frantically when sprinting
    const lean = isChasing ? (pm.targetX >= x ? 0.24 : -0.24) : 0;
    ctx.rotate(lean);

    // Boots (frantic cartoon run cycle when chasing)
    const runOffset = isChasing ? Math.sin(pm.runPhase) * 9 : 0;
    const runLift = isChasing ? Math.abs(Math.cos(pm.runPhase)) * 5 : 0;
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.ellipse(-6 + runOffset, 7 - runLift * 0.5, 5.2, 3.6, 0, 0, Math.PI * 2);
    ctx.ellipse(6 - runOffset, 7 - (5 - runLift) * 0.5, 5.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Police uniform body
    drawBoilCircle(ctx, 0, -3, 12.5, '#2D6CDF', COLORS.ink, 3.2, seed, boilFrame, 0.9);

    // Arms
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3.2;
    if (isArrived) {
      drawBoilLine(ctx, -10, -4, -22, -13, seed + 2, boilFrame, 0.9);
      drawBoilCircle(ctx, -22, -13, 3.6, COLORS.skin, COLORS.ink, 2.2, seed + 3, boilFrame, 0.4);
      drawBoilLine(ctx, 10, -3, 15, 4, seed + 4, boilFrame, 0.8);
    } else if (isChasing) {
      const armSwing = Math.cos(pm.runPhase) * 9;
      drawBoilLine(ctx, -10, -4, -18, -2 + armSwing, seed + 2, boilFrame, 0.8);
      drawBoilLine(ctx, 10, -4, 18, -2 - armSwing, seed + 4, boilFrame, 0.8);
    } else {
      drawBoilLine(ctx, -10, -3, -15, 4, seed + 2, boilFrame, 0.8);
      drawBoilLine(ctx, 10, -3, 15, 4, seed + 4, boilFrame, 0.8);
    }

    // Head
    drawBoilCircle(ctx, 0, -18, 12.5, COLORS.skin, COLORS.ink, 3.3, seed + 5, boilFrame, 1.0);

    // Eyes tracking player
    [-4.5, 4.5].forEach(function (ex, idx) {
      drawBoilCircle(ctx, ex, -19, 4, COLORS.white, COLORS.ink, 2.1, seed + 10 + idx, boilFrame, 0.4);
      ctx.fillStyle = COLORS.ink;
      ctx.beginPath();
      ctx.arc(ex + gx, -19 + gy, 1.7, 0, Math.PI * 2);
      ctx.fill();
    });

    // Grumpy eyebrows
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-8, -24.5);
    ctx.lineTo(-2, -22.5);
    ctx.moveTo(8, -24.5);
    ctx.lineTo(2, -22.5);
    ctx.stroke();

    // Mouth / silver whistle
    if (isAngry) {
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(3, -12, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, -11, 3.6, Math.PI + 0.3, -0.3);
      ctx.stroke();
    }

    // Police peaked cap with gold badge
    ctx.fillStyle = '#1E4BA8';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -29, 13.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.ellipse(0, -25.5, 11.5, 3, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = COLORS.honey;
    ctx.beginPath();
    ctx.arc(0, -29, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(-lean);

    // Speech bubble when arrived beside player (or tiny "HEY!" while sprinting)
    const bubbleText = isArrived ? pm.line : isChasing ? 'HEY!!' : null;
    if (bubbleText) {
      ctx.font = '900 12px "Fredoka", "Trebuchet MS", sans-serif';
      const padX = 11;
      const tw = ctx.measureText(bubbleText).width;
      const bw = tw + padX * 2;
      const bh = 28;
      const bx = -bw * 0.5;
      const by = -68;

      ctx.fillStyle = COLORS.white;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 12);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-6, by + bh - 1);
      ctx.lineTo(-10, by + bh + 9);
      ctx.lineTo(4, by + bh - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = COLORS.white;
      ctx.fillRect(-5, by + bh - 3, 8, 4);

      ctx.fillStyle = COLORS.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bubbleText, 0, by + bh * 0.5);
    }

    ctx.restore();
  }

  function drawSoccerGoals(ctx, goals, bounds, boilFrame) {
    if (!goals || !goals.length) return;
    for (let i = 0; i < goals.length; i++) {
      const g = goals[i];
      if (g.x < bounds.minX - 120 || g.x > bounds.maxX + 120 || g.y < bounds.minY - 120 || g.y > bounds.maxY + 120) {
        continue;
      }

      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);

      const hw = g.width * 0.5;
      const d = g.depth;
      const shake = g.netShake ? Math.sin(g.netShake * 28) * 5 * g.netShake : 0;

      // Chalk penalty box line in front of goal (+X is out toward pitch)
      ctx.strokeStyle = 'rgba(255, 253, 245, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(0, -hw - 10);
      ctx.lineTo(26, -hw - 10);
      ctx.lineTo(26, hw + 10);
      ctx.lineTo(0, hw + 10);
      ctx.stroke();
      ctx.setLineDash([]);

      // Net floor shadow
      ctx.fillStyle = g.scored ? 'rgba(59, 169, 68, 0.25)' : 'rgba(26, 23, 21, 0.12)';
      ctx.beginPath();
      ctx.rect(-d, -hw, d, g.width);
      ctx.fill();

      // Net criss-cross mesh (-X is into net)
      ctx.strokeStyle = 'rgba(26, 23, 21, 0.45)';
      ctx.lineWidth = 2;
      const meshSteps = 5;
      for (let m = 1; m < meshSteps; m++) {
        const y = -hw + (g.width * m) / meshSteps;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(-d + shake, y);
        ctx.stroke();
      }
      for (let k = 1; k <= 3; k++) {
        const x = (-d * k) / 3 + shake * (k / 3);
        ctx.beginPath();
        ctx.moveTo(x, -hw);
        ctx.lineTo(x, hw);
        ctx.stroke();
      }

      // Outer net frame & crossbar
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -hw);
      ctx.lineTo(-d + shake, -hw + 4);
      ctx.lineTo(-d + shake, hw - 4);
      ctx.lineTo(0, hw);
      ctx.stroke();

      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Goal posts
      [-hw, hw].forEach(function (py, idx) {
        drawBoilCircle(ctx, 0, py, 6.2, COLORS.white, COLORS.ink, 3.2, g.id + idx, boilFrame, 0.6);
      });

      if (g.scored) {
        ctx.rotate(-g.angle);
        drawBoilCircle(ctx, 0, -4, 15, COLORS.grass, COLORS.ink, 3, g.id + 50, boilFrame, 0.8);
        ctx.fillStyle = COLORS.white;
        ctx.font = '900 16px "Fredoka", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', 0, -3);
      }

      ctx.restore();
    }
  }

  function drawSoccerBalls(ctx, balls, goals, bounds, boilFrame, elapsed) {
    if (!balls || !balls.length) return;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.x < bounds.minX - 60 || b.x > bounds.maxX + 60 || b.y < bounds.minY - 60 || b.y > bounds.maxY + 60) {
        continue;
      }

      // Subtle pulsing ring + pointer chevron toward nearest unscored goal
      if (!b.scored) {
        const pulseR = b.radius + 7 + Math.sin(elapsed * 5) * 2.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(248, 196, 76, 0.75)';
        ctx.lineWidth = 2.8;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(b.x, b.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Nearest unscored goal indicator arrow
        let bestGoal = null;
        let bestD = Infinity;
        for (let g = 0; g < goals.length; g++) {
          if (goals[g].scored) continue;
          const gd = Math.hypot(goals[g].x - b.x, goals[g].y - b.y);
          if (gd < bestD) {
            bestD = gd;
            bestGoal = goals[g];
          }
        }
        if (bestGoal && bestD > 30) {
          const ang = Math.atan2(bestGoal.y - b.y, bestGoal.x - b.x);
          const ax = b.x + Math.cos(ang) * (b.radius + 18);
          const ay = b.y + Math.sin(ang) * (b.radius + 18);
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = COLORS.honey;
          ctx.strokeStyle = COLORS.ink;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(8, 0);
          ctx.lineTo(-4, -5.5);
          ctx.lineTo(-4, 5.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Ball shadow
      ctx.fillStyle = 'rgba(26, 23, 21, 0.18)';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 5, b.radius * 0.9, b.radius * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      // Classic cartoon soccer ball
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot || 0);
      drawBoilCircle(ctx, 0, 0, b.radius, COLORS.white, COLORS.ink, 3.2, b.id, boilFrame, 0.6);

      ctx.fillStyle = COLORS.ink;
      // Center pentagon
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (Math.PI * 2 * k) / 5 - Math.PI * 0.5;
        const px = Math.cos(a) * 4.6;
        const py = Math.sin(a) * 4.6;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Outer edge patches + seam lines
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.8;
      for (let k = 0; k < 5; k++) {
        const a = (Math.PI * 2 * k) / 5 - Math.PI * 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 4.2, Math.sin(a) * 4.2);
        ctx.lineTo(Math.cos(a) * (b.radius - 1), Math.sin(a) * (b.radius - 1));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawPopups(ctx, popups) {
    if (!popups || !popups.length) return;
    for (let i = 0; i < popups.length; i++) {
      const pop = popups[i];
      const t = pop.life / pop.maxLife;
      const alpha = clamp(1 - t * t, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 20px "Fredoka", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = COLORS.ink;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  function drawStartAndGoal(ctx, level, bounds, boilFrame, elapsed) {
    // Start pad
    const st = level.start;
    if (st.x + 80 >= bounds.minX && st.x - 80 <= bounds.maxX) {
      drawBoilCircle(ctx, st.x - 16, st.y, 44, COLORS.honey, COLORS.ink, 3.2, 404, boilFrame, 1.4);
      ctx.fillStyle = COLORS.ink;
      ctx.font = '900 13px "Fredoka", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('START', st.x - 16, st.y + 30);
    }

    // Goal pad: Cartoon Erdbeermarmeladebrot mit Honig!
    if (level.goal) {
      const g = level.goal;
      if (g.x + g.radius + 80 < bounds.minX || g.x - g.radius - 80 > bounds.maxX ||
          g.y + g.radius + 80 < bounds.minY || g.y - g.radius - 80 > bounds.maxY) {
        return;
      }

      const pulse = 1 + Math.sin(elapsed * 4) * 0.04;
      const gr = g.radius * pulse;

      // Outer golden honey glow ring
      drawBoilCircle(ctx, g.x, g.y, gr, COLORS.honey, COLORS.ink, 4, 808, boilFrame, 1.8);

      // Slice of toast / bread in the middle
      const bw = gr * 1.15;
      const bh = gr * 1.05;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(-0.08);
      ctx.fillStyle = '#E5B46C';
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh * 0.45, bw, bh * 0.9, 12);
      ctx.fill();
      ctx.stroke();

      // Honey & strawberry jam spread
      drawBoilCircle(ctx, 0, 2, gr * 0.4, COLORS.jam, COLORS.ink, 2.8, 909, boilFrame, 1.5);
      drawBoilCircle(ctx, -6, -4, gr * 0.16, COLORS.honey, null, 0, 912, boilFrame, 0.8);
      ctx.restore();

      // Little waving finish flag pole
      const fx = g.x + gr * 0.68;
      const fy = g.y - gr * 0.35;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 3.5;
      drawBoilLine(ctx, fx, fy + 26, fx, fy - 24, 920, boilFrame, 1.0);
      const wave = Math.sin(elapsed * 6) * 4;
      ctx.fillStyle = COLORS.pink;
      ctx.beginPath();
      ctx.moveTo(fx, fy - 24);
      ctx.lineTo(fx + 28, fy - 15 + wave);
      ctx.lineTo(fx, fy - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = COLORS.ink;
      ctx.font = '900 14px "Fredoka", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ZIEL!', g.x, g.y + gr + 16);
    }
  }

  function drawFootprints(ctx, footprints) {
    for (let i = 0; i < footprints.length; i++) {
      const fp = footprints[i];
      const alpha = (1 - fp.life / fp.maxLife) * 0.35;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(fp.x, fp.y);
      ctx.rotate(fp.angle);
      ctx.fillStyle = '#C9BD62';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawShoe(ctx, x, y, angle, color, isPivot, seed, boilFrame) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    if (isPivot) {
      // Planted anchor ring
      drawBoilCircle(ctx, 0, 0, 14.5, null, COLORS.honey, 3.2, seed + 1, boilFrame, 1.2);
    }

    ctx.fillStyle = color;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3.2;
    const rx = isPivot ? 10.5 : 10;
    const ry = isPivot ? 6.8 : 6.4;
    ctx.beginPath();
    ctx.ellipse(2, isPivot ? 0 : -2, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute white shoe stripe / toe cap
    ctx.fillStyle = COLORS.white;
    ctx.beginPath();
    ctx.ellipse(6.5, isPivot ? 0 : -2, 3.4, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSwingGuideArc(ctx, player, boilFrame) {
    const p = player;
    const sweep = 1.05 * p.direction;
    const startA = p.angle;
    const endA = p.angle + sweep;

    ctx.save();
    ctx.strokeStyle = 'rgba(26, 23, 21, 0.25)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(
      p.pivotFoot.x,
      p.pivotFoot.y,
      p.strideRadius,
      startA,
      endA,
      p.direction < 0
    );
    ctx.stroke();
    ctx.setLineDash([]);

    // Small directional arrowhead at end of arc
    const ax = p.pivotFoot.x + Math.cos(endA) * p.strideRadius;
    const ay = p.pivotFoot.y + Math.sin(endA) * p.strideRadius;
    const tan = endA + (p.direction > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    ctx.translate(ax, ay);
    ctx.rotate(tan);
    ctx.fillStyle = 'rgba(26, 23, 21, 0.35)';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCharacter(ctx, state, boilFrame) {
    const p = state.player;
    const isDead = state.status === 'dying' || state.status === 'gameover';
    const isWin = state.status === 'victory';
    const isDanger = state.status === 'playing' && state.minClearance < 14;

    const pivotColor = p.isLeftPivot ? COLORS.red : COLORS.blue;
    const swingColor = p.isLeftPivot ? COLORS.blue : COLORS.red;

    if (state.status === 'playing') {
      drawSwingGuideArc(ctx, p, boilFrame);
    }

    // Flat ground shadow at midpoint
    ctx.fillStyle = 'rgba(26, 23, 21, 0.14)';
    ctx.beginPath();
    ctx.ellipse(p.bodyPos.x, p.bodyPos.y + 3, 15, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shoes (drawn on ground plane)
    const swingAngle = p.angle + (p.direction > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    drawShoe(ctx, p.pivotFoot.x, p.pivotFoot.y, p.lookAngle, pivotColor, !isDead, 10, boilFrame);
    drawShoe(ctx, p.swingFoot.x, p.swingFoot.y, swingAngle, swingColor, false, 20, boilFrame);

    // Body anchor slightly lifted for charming oblique cartoon perspective
    const bounce = isWin
      ? Math.abs(Math.sin(state.winTimer * 9)) * 12
      : p.squash * 5;
    const hipX = p.bodyPos.x;
    const hipY = p.bodyPos.y - 7 - bounce;

    // Noodle legs connecting hips to both feet
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    drawBoilLine(ctx, hipX - 4, hipY + 3, p.pivotFoot.x, p.pivotFoot.y - 2, 31, boilFrame, 2.0);
    drawBoilLine(ctx, hipX + 4, hipY + 3, p.swingFoot.x, p.swingFoot.y - 4, 37, boilFrame, 2.0);

    // Torso
    const squashX = 1 + p.squash * 0.16;
    const squashY = 1 - p.squash * 0.14;

    ctx.save();
    ctx.translate(hipX, hipY - 9);
    ctx.scale(squashX, squashY);

    // Little flailing stick arms
    const armWave = isDead ? 0.9 : Math.sin(state.elapsed * 8) * 0.35;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3.5;
    drawBoilLine(ctx, -10, -2, -19, 3 + armWave * 8, 41, boilFrame, 1.3);
    drawBoilLine(ctx, 10, -2, 19, 3 - armWave * 8, 43, boilFrame, 1.3);
    drawBoilCircle(ctx, -19, 3 + armWave * 8, 3.6, COLORS.skin, COLORS.ink, 2.4, 44, boilFrame, 0.5);
    drawBoilCircle(ctx, 19, 3 - armWave * 8, 3.6, COLORS.skin, COLORS.ink, 2.4, 45, boilFrame, 0.5);

    // Shirt / Torso
    drawBoilCircle(ctx, 0, 0, 12.5, COLORS.blue, COLORS.ink, 3.6, 50, boilFrame, 1.1);
    // Warm honey collar
    drawBoilCircle(ctx, 0, -5, 6.5, COLORS.honey, COLORS.ink, 2.4, 52, boilFrame, 0.7);

    // Head
    const hx = Math.cos(p.lookAngle) * 2.5;
    const hy = -18 + Math.sin(p.lookAngle) * 1.5;
    drawBoilCircle(ctx, hx, hy, 15.5, COLORS.skin, COLORS.ink, 3.8, 60, boilFrame, 1.3);

    // 3 funny hair spikes on top
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3.2;
    drawBoilLine(ctx, hx - 4, hy - 14, hx - 8, hy - 22, 62, boilFrame, 1.0);
    drawBoilLine(ctx, hx, hy - 15, hx + 1, hy - 24, 63, boilFrame, 1.0);
    drawBoilLine(ctx, hx + 5, hy - 14, hx + 10, hy - 21, 64, boilFrame, 1.0);

    // Expressive Googly Eyes!
    const eyeY = hy - 2;
    const eyeSpread = 5.8;
    const gazeX = Math.cos(p.lookAngle) * 2.1;
    const gazeY = Math.sin(p.lookAngle) * 1.6;

    if (isDead) {
      // Big shocked X eyes
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.6;
      [-eyeSpread, eyeSpread].forEach(function (ex) {
        ctx.beginPath();
        ctx.moveTo(hx + ex - 3.2, eyeY - 3.2);
        ctx.lineTo(hx + ex + 3.2, eyeY + 3.2);
        ctx.moveTo(hx + ex + 3.2, eyeY - 3.2);
        ctx.lineTo(hx + ex - 3.2, eyeY + 3.2);
        ctx.stroke();
      });
      // Wide shocked O mouth
      drawBoilCircle(ctx, hx, hy + 7.5, 4.4, COLORS.red, COLORS.ink, 2.5, 69, boilFrame, 0.6);
    } else if (isWin) {
      // Happy ^_^ eyes
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.8;
      [-eyeSpread, eyeSpread].forEach(function (ex) {
        ctx.beginPath();
        ctx.arc(hx + ex, eyeY + 1, 4, Math.PI, 0);
        ctx.stroke();
      });
      // Big happy smile
      ctx.fillStyle = COLORS.red;
      ctx.beginPath();
      ctx.arc(hx, hy + 5, 6, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Big cartoon googly eyes
      [-eyeSpread, eyeSpread].forEach(function (ex, idx) {
        const r = idx === 0 ? 5.6 : 5.1;
        drawBoilCircle(ctx, hx + ex, eyeY, r, COLORS.white, COLORS.ink, 2.5, 70 + idx, boilFrame, 0.5);
        ctx.fillStyle = COLORS.ink;
        ctx.beginPath();
        ctx.arc(hx + ex + gazeX, eyeY + gazeY, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Focused or nervous mouth
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.5;
      if (isDanger) {
        // Wobbly nervous mouth + sweat drop!
        ctx.beginPath();
        ctx.moveTo(hx - 4.5, hy + 7);
        ctx.quadraticCurveTo(hx - 1.5, hy + 4.5, hx, hy + 7);
        ctx.quadraticCurveTo(hx + 2, hy + 9.5, hx + 4.5, hy + 7);
        ctx.stroke();

        // Sweat drop
        ctx.fillStyle = '#5BC0EB';
        ctx.beginPath();
        ctx.arc(hx + 16, hy - 9, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Cheeky determined smile
        ctx.beginPath();
        ctx.arc(hx + gazeX * 0.4, hy + 5.5, 4.2, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawDog(ctx, state, boilFrame) {
    const dog = state.dog;
    if (!dog.enabled) return;

    const isDead = state.status === 'dying' || state.status === 'gameover';
    const danger = dog.strict && state.status === 'playing' && state.dogClearance < 15;

    // Draw elastic Verlet leash first
    const nodes = dog.leashNodes;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y - 10);
    for (let i = 1; i < nodes.length; i++) {
      const lift = (1 - i / (nodes.length - 1)) * 10;
      ctx.lineTo(nodes[i].x, nodes[i].y - lift);
    }
    ctx.stroke();

    ctx.strokeStyle = danger ? COLORS.red : COLORS.pink;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y - 10);
    for (let i = 1; i < nodes.length; i++) {
      const lift = (1 - i / (nodes.length - 1)) * 10;
      ctx.lineTo(nodes[i].x, nodes[i].y - lift);
    }
    ctx.stroke();

    // Draw little cartoon dog
    ctx.save();
    ctx.translate(dog.pos.x, dog.pos.y);

    // Shadow
    ctx.fillStyle = 'rgba(26, 23, 21, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(dog.facing);

    // Scrambling little paws
    const pawA = Math.sin(dog.stepPhase) * 4;
    const pawB = Math.cos(dog.stepPhase) * 4;
    ctx.fillStyle = COLORS.dogEar;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.4;
    [
      { x: 6 + pawA, y: -8 },
      { x: 6 - pawA, y: 8 },
      { x: -7 + pawB, y: -8 },
      { x: -7 - pawB, y: 8 }
    ].forEach(function (pw) {
      ctx.beginPath();
      ctx.ellipse(pw.x, pw.y, 3.6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Wagging tail
    const wag = Math.sin(dog.tailPhase) * 6;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3.6;
    drawBoilLine(ctx, -11, 0, -20, wag, 301, boilFrame, 0.8);

    // Dachshund / terrier oval body
    ctx.fillStyle = COLORS.dogFur;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(-1, 0, 12.5, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red collar
    ctx.strokeStyle = COLORS.red;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(6, -6.5);
    ctx.lineTo(6, 6.5);
    ctx.stroke();

    // Head
    drawBoilCircle(ctx, 10, 0, 8.5, COLORS.dogFur, COLORS.ink, 3.2, 310, boilFrame, 0.8);

    // Floppy ears
    ctx.fillStyle = COLORS.dogEar;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(7, -8.5, 4.2, 5.5, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(7, 8.5, 4.2, 5.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Pink tongue
    ctx.fillStyle = COLORS.pink;
    ctx.beginPath();
    ctx.ellipse(17.5, 2.5, 3.8, 2.4, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute black nose
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.arc(17.5, 0, 2.7, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    if (isDead) {
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(11, -5);
      ctx.lineTo(14, -2);
      ctx.moveTo(14, -5);
      ctx.lineTo(11, -2);
      ctx.stroke();
    } else {
      ctx.fillStyle = COLORS.white;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2;
      [-3.5, 3.5].forEach(function (ey) {
        ctx.beginPath();
        ctx.arc(12.2, ey, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = COLORS.ink;
        ctx.beginPath();
        ctx.arc(13.1, ey, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = COLORS.white;
      });
    }

    ctx.restore();

    if (danger) {
      ctx.fillStyle = COLORS.red;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2;
      ctx.font = '900 18px "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', dog.pos.x, dog.pos.y - 22);
    }
  }

  function drawParticles(ctx, particles) {
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const t = pt.life / pt.maxLife;
      const alpha = clamp(1 - t * t, 0, 1);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pt.x, pt.y);

      if (pt.kind === 'dust' || pt.kind === 'splat') {
        const r = pt.r * (1 - t * 0.4);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = pt.kind === 'dust' ? 2 : 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (pt.kind === 'confetti') {
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = 2;
        ctx.fillRect(-pt.r, -pt.r * 0.5, pt.r * 2, pt.r);
        ctx.strokeRect(-pt.r, -pt.r * 0.5, pt.r * 2, pt.r);
      } else if (pt.kind === 'star') {
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const rr = k % 2 === 0 ? pt.r * 1.3 : pt.r * 0.55;
          const a = (Math.PI * k) / 5;
          if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function renderScene(ctx, viewW, viewH, state, camera, timeMs) {
    const boilFrame = Math.floor(timeMs / 150) % 4;

    // 1. Vibrant flat cartoon meadow background
    ctx.fillStyle = COLORS.grass;
    ctx.fillRect(0, 0, viewW, viewH);

    if (!state) return;

    ctx.save();
    ctx.translate(viewW * 0.5, viewH * 0.5);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x, -camera.y);

    const bounds = getViewBounds(camera, viewW, viewH);

    // 2. Unified cream path with thick boiling ink border
    drawPath(ctx, state.level, bounds, boilFrame);

    // 3. Meadow tufts, flowers & path pebbles
    drawDecor(ctx, state.level.decor, bounds, boilFrame);

    // 3b. "KEEP OFF THE GRASS" signs
    drawSigns(ctx, state.level.signs, bounds, boilFrame);

    // 4. Start pad & Erdbeermarmeladebrot Goal
    drawStartAndGoal(ctx, state.level, bounds, boilFrame, state.elapsed);

    // 4b. Soccer goals (on pitch)
    drawSoccerGoals(ctx, state.soccerGoals, bounds, boilFrame);

    // 5. Footprints
    drawFootprints(ctx, state.footprints);

    // 6. Obstacles (stones, jam puddles, berry bushes)
    drawObstacles(ctx, state.level.obstacles, bounds, boilFrame);

    // 6b. Soccer balls
    drawSoccerBalls(ctx, state.balls, state.soccerGoals, bounds, boilFrame, state.elapsed);

    // 7. Bonus Dog + Leash (drawn before character so hand overlaps cleanly)
    drawDog(ctx, state, boilFrame);

    // 8. Expressive Stick-Cartoon Character
    drawCharacter(ctx, state, boilFrame);

    // 8b. The single policeman (stands near start, sprints super fast to you when touching grass)
    drawPoliceman(ctx, state.policeman, bounds, state.player.bodyPos, boilFrame);

    // 9. Particles & floating popups
    drawParticles(ctx, state.particles);
    drawPopups(ctx, state.popups);

    ctx.restore();
  }

  DrehGame.Renderer = {
    renderScene
  };
})(window);
