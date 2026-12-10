(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function distSq(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
  }

  function dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  function normalizeAngle(a) {
    const twoPi = Math.PI * 2;
    let res = a % twoPi;
    if (res > Math.PI) res -= twoPi;
    if (res <= -Math.PI) res += twoPi;
    return res;
  }

  function pointToSegmentInfo(px, py, x1, y1, x2, y2) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < 1e-6) {
      return { dist: Math.hypot(px - x1, py - y1), t: 0, closestX: x1, closestY: y1 };
    }
    const t = clamp(((px - x1) * vx + (py - y1) * vy) / lenSq, 0, 1);
    const closestX = x1 + vx * t;
    const closestY = y1 + vy * t;
    return {
      dist: Math.hypot(px - closestX, py - closestY),
      t,
      closestX,
      closestY
    };
  }

  // Fast deterministic hash returning [-1, 1]
  function hashSigned(seed, boilFrame) {
    let h = ((seed | 0) * 374761393 + (boilFrame | 0) * 668265263) | 0;
    h = ((h ^ (h >> 13)) * 1274126177) | 0;
    h = h ^ (h >> 16);
    return ((h & 0xffff) / 32767.5) - 1;
  }

  // Unsigned hash returning [0, 1)
  function hashUnit(seed) {
    let h = ((seed | 0) * 1597334677) | 0;
    h = ((h ^ (h >> 15)) * 2246822519) | 0;
    h = h ^ (h >> 13);
    return (h >>> 0) / 4294967296;
  }

  function boilOffset(seed, boilFrame, amplitude) {
    return {
      x: hashSigned(seed * 2 + 17, boilFrame) * amplitude,
      y: hashSigned(seed * 3 + 53, boilFrame) * amplitude
    };
  }

  function storageGet(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // Ignore storage quota or private-mode failures
    }
  }

  DrehGame.Utils = {
    clamp,
    lerp,
    distSq,
    dist,
    normalizeAngle,
    pointToSegmentInfo,
    hashSigned,
    hashUnit,
    boilOffset,
    storageGet,
    storageSet
  };
})(window);
