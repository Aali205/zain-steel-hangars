/* Scroll-driven hangar scenes: [data-build="exterior"] and the per-type keys in TYPES build a hangar
   from the outside, [data-build="interior"] fits one out from the inside. Every animated SVG part carries a
   scroll range (data-r="start end", 0–1 of the section); its local progress lands in --k. */
(function () {
  'use strict';

  var scenes = document.querySelectorAll('[data-build]');
  if (!scenes.length) return;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';

  /* ---------- tiny SVG helpers ---------- */
  function f(n) { return Math.round(n * 10) / 10; }
  function pts(list) { return list.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' '); }
  function attrs(o) {
    var s = '';
    for (var k in o) if (o[k] !== undefined && o[k] !== null) s += ' ' + k + '="' + o[k] + '"';
    return s;
  }
  function range(a, b) { return f(a * 1000) / 1000 + ' ' + f(b * 1000) / 1000; }
  function line(a, b, o) { return '<line' + attrs(Object.assign({ x1: f(a[0]), y1: f(a[1]), x2: f(b[0]), y2: f(b[1]) }, o)) + '/>'; }
  function poly(list, o) { return '<polygon' + attrs(Object.assign({ points: pts(list) }, o)) + '/>'; }
  function pline(list, o) { return '<polyline' + attrs(Object.assign({ points: pts(list), fill: 'none' }, o)) + '/>'; }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function mix(c1, c2, t) {
    var a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    var r = Math.round(((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * t));
    var g = Math.round(((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t));
    var bl = Math.round((a & 255) + (((b & 255) - (a & 255)) * t));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  }

  /* =========================================================
     Exterior: foundations → frames → purlins → cladding → finish (and, per type, a cutaway of what's inside)
     ========================================================= */
  function shade(c, amt) { return amt > 0 ? mix(c, '#ffffff', amt) : mix(c, '#000000', -amt); }

  // Scroll timings (0–1) for each phase
  var T_HOME = { found: [0.01, 0.16], cols: [0.12, 0.3], raft: [0.29, 0.45], lon: [0.45, 0.58], brace: [0.55, 0.63], roof: [0.6, 0.76], side: [0.7, 0.85], front: [0.78, 0.9], fin: [0.86, 1] };
  var T_TYPE = { found: [0, 0.08], cols: [0.07, 0.19], raft: [0.16, 0.28], lon: [0.28, 0.37], brace: [0.34, 0.41], roof: [0.41, 0.52], side: [0.48, 0.59], front: [0.54, 0.65], fin: [0.65, 1] };

  var TYPES = {
    exterior: { T: T_HOME, x0: 150, W: 540, H: 220, rise: 130, D: [360, -120], frames: 5, front: 'door', sign: true, windows: true, dims: ['24.00 m', '7.50 m', '40.00 m'] },
    industrial: { T: T_TYPE, x0: 150, W: 520, H: 250, rise: 100, D: [380, -126], frames: 6, front: 'door', sign: true, windows: true, vents: true, cut: true, contents: industrialContents, dims: ['30.00 m', '9.00 m', '48.00 m'] },
    storage: { T: T_TYPE, x0: 100, W: 460, H: 180, rise: 60, D: [560, -180], frames: 8, sideSheets: 12, front: 'door', sign: true, docks: true, cut: true, contents: storageContents, dims: ['28.00 m', '7.00 m', '72.00 m'],
      pal: { roof: ['#e3e8ee', '#b3bdc9'], side: ['#9aa7b8', '#6c798c'], front: ['#f2f4f6', '#c9d0d9'] } },
    agricultural: { T: T_TYPE, x0: 140, W: 520, H: 170, rise: 150, D: [360, -120], frames: 6, sideH: 0.42, front: 'open', silo: true, cut: true, contents: agriContents, dims: ['24.00 m', '5.50 m', '42.00 m'],
      pal: { roof: ['#d9e2d5', '#9fb09a'], side: ['#7f9180', '#566657'], front: ['#e8eee6', '#b9c6b6'] } },
    aviation: { T: T_TYPE, x0: 90, W: 720, H: 230, rise: 70, D: [300, -100], frames: 5, front: 'hangar', contents: planeContents, dims: ['45.00 m', '12.00 m', '40.00 m'] },
    sports: { T: T_TYPE, x0: 130, W: 580, H: 150, rise: 190, roof: 'arch', D: [340, -114], frames: 7, front: 'glass', sign: true, cut: true, contents: sportsContents, dims: ['32.00 m', '6.00 m', '44.00 m'],
      pal: { roof: ['#e6ebf1', '#a7b3c2'], side: ['#8793a4', '#5d697b'], front: ['#eef1f5', '#c3cbd6'] } },
    temporary: { T: T_TYPE, x0: 170, W: 480, H: 170, rise: 150, D: [340, -114], frames: 5, fabric: true, front: 'fabric', ropes: true, cut: true, contents: expoContents, dims: ['20.00 m', '4.50 m', '30.00 m'],
      pal: { roof: ['#ffffff', '#dfe4ea'], side: ['#e9edf2', '#c6ced8'], front: ['#ffffff', '#e2e7ed'] } }
  };

  function building(c, uid) {
    var T = c.T, yG = 620, x0 = c.x0, W = c.W, H = c.H, Dv = c.D, cx = x0 + W / 2;
    var pal = c.pal || { roof: ['#dfe5ec', '#a9b4c2'], side: ['#8793a4', '#5d697b'], front: ['#eef1f5', '#bfc8d3'] };
    var D = function (t) { return [Dv[0] * t, Dv[1] * t]; };
    var at = function (p, t) { return add(p, D(t)); };
    // point x across the front, t along the depth (0 front → 1 back), h above the ground
    var F = function (x, t, h) { return [x + Dv[0] * t, yG - (h || 0) + Dv[1] * t]; };
    var BL = [x0, yG], BR = [x0 + W, yG], EL = [x0, yG - H], ER = [x0 + W, yG - H];
    var prof = [];
    if (c.roof === 'arch') {
      for (var a = 0; a <= 12; a++) {
        var th = Math.PI * (1 - a / 12);
        prof.push([cx + W / 2 * Math.cos(th), yG - H - c.rise * Math.sin(th)]);
      }
    } else prof = [EL, [cx, yG - H - c.rise], ER];
    var top = prof.reduce(function (m, p) { return p[1] < m[1] ? p : m; });
    var frames = [];
    for (var i = 0; i < c.frames; i++) frames.push(i / (c.frames - 1));
    var fabric = !!c.fabric;
    var gid = function (n) { return uid + n; };
    var o = [];

    function stag(ph, i, n, len) {
      len = len || 0.45;
      var s = ph[0] + (ph[1] - ph[0]) * (1 - len) * (n > 1 ? i / (n - 1) : 0);
      return range(s, s + (ph[1] - ph[0]) * len);
    }
    function sub(ph, a, b) { return [ph[0] + (ph[1] - ph[0]) * a, ph[0] + (ph[1] - ph[0]) * b]; }
    function R(ph) { return range(ph[0], ph[1]); }
    function topY(x) {
      for (var k = 0; k < prof.length - 1; k++) {
        var p = prof[k], q = prof[k + 1];
        if (x >= p[0] - 0.01 && x <= q[0] + 0.01) return p[1] + (q[1] - p[1]) * ((x - p[0]) / ((q[0] - p[0]) || 1));
      }
      return yG - H;
    }
    function facing(p, q) { return (q[0] - p[0]) * Dv[1] - (q[1] - p[1]) * Dv[0] < 0; }
    function grad(name, c1, c2, vertical) {
      return '<linearGradient id="' + gid(name) + '" x1="0" y1="0" x2="' + (vertical ? 0 : 1) + '" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>';
    }

    o.push('<defs>' + grad('roof', pal.roof[0], pal.roof[1]) + grad('side', pal.side[0], pal.side[1], true) + grad('front', pal.front[0], pal.front[1], true) +
      grad('door', '#3a4659', '#1a212c', true) + grad('glass', '#9cc3ff', '#2f5fae', true) + grad('inner', '#d6dce3', '#b7c0cb', true) +
      '<radialGradient id="' + gid('shadow') + '"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
      '</defs>');

    var front = [BL].concat(prof, [BR]);
    var phEnd = c.cut ? sub(T.fin, 0.2, 0.45)[1] : T.front[1];

    // Blueprint ghost + dimensions
    o.push('<g class="b-ghost" data-r="' + range(T.roof[0], phEnd) + '">' + poly(front, {}) +
      pline(front.slice(1).map(function (p) { return at(p, 1); }), {}) +
      [EL, ER, top, BR].map(function (p) { return line(p, at(p, 1)); }).join('') + '</g>');
    var ang = Math.atan2(Dv[1], Dv[0]) * 180 / Math.PI, mid = add(at(BR, 0.5), [40, 34]);
    o.push('<g class="b-dims" data-r="' + range(T.found[0] + 0.03, T.found[1] + 0.06) + '">' +
      line([x0, yG + 48], [x0 + W, yG + 48]) + line([x0, yG + 38], [x0, yG + 58]) + line([x0 + W, yG + 38], [x0 + W, yG + 58]) +
      '<text x="' + f(cx) + '" y="' + (yG + 72) + '" text-anchor="middle">' + c.dims[0] + '</text>' +
      line([x0 - 48, yG - H], [x0 - 48, yG]) + line([x0 - 58, yG - H], [x0 - 38, yG - H]) + line([x0 - 58, yG], [x0 - 38, yG]) +
      '<text x="' + (x0 - 66) + '" y="' + f(yG - H / 2) + '" text-anchor="middle" transform="rotate(-90 ' + (x0 - 66) + ' ' + f(yG - H / 2) + ')">' + c.dims[1] + '</text>' +
      line(add(BR, [50, 32]), add(at(BR, 1), [50, 32])) +
      '<text x="' + f(mid[0]) + '" y="' + f(mid[1] + 24) + '" text-anchor="middle" transform="rotate(' + f(ang) + ' ' + f(mid[0]) + ' ' + f(mid[1] + 24) + ')">' + c.dims[2] + '</text>' +
      '</g>');

    // Shadow, slab, footings
    o.push('<ellipse class="fd" data-r="' + range(T.roof[0], 1) + '" cx="' + f(cx + Dv[0] / 2) + '" cy="' + f(yG + Dv[1] / 2 + 30) + '" rx="' + f((W + Dv[0]) / 2 + 110) + '" ry="90" fill="url(#' + gid('shadow') + ')"/>');
    if (!fabric) {
      var s0 = add(BL, [-20, 8]), s1 = add(BR, [20, 8]);
      o.push('<g class="rise" data-r="' + R(sub(T.found, 0, 0.6)) + '">' +
        poly([s0, s1, add(s1, [0, 12]), add(s0, [0, 12])], { fill: '#6d7888' }) +
        poly([s1, at(s1, 1), add(at(s1, 1), [0, 12]), add(s1, [0, 12])], { fill: '#56606f' }) +
        poly([s0, s1, at(s1, 1), at(s0, 1)], { fill: '#9ca6b3' }) + '</g>');
    }
    frames.forEach(function (t, i) {
      [BL, BR].forEach(function (b) {
        var p = at(b, t);
        o.push(poly([add(p, [-14, 4]), add(p, [14, 4]), add(p, [22, -2]), add(p, [-6, -2])],
          { class: 'fd', fill: fabric ? '#8792a2' : '#3a4659', 'data-r': stag(sub(T.found, fabric ? 0 : 0.4, 1), i, frames.length, 0.4) }));
      });
    });

    // Inner faces (only seen through the open front or the cutaway)
    var inner = [poly([at(BL, 1)].concat(prof.map(function (p) { return at(p, 1); }), [at(BR, 1)]), { fill: 'url(#' + gid('inner') + ')' }),
      poly([BL, EL, at(EL, 1), at(BL, 1)], { fill: fabric ? '#e4e8ed' : '#bcc4ce' })];
    for (var k = 0; k < prof.length - 1; k++) {
      if (!facing(prof[k], prof[k + 1])) inner.push(poly([prof[k], prof[k + 1], at(prof[k + 1], 1), at(prof[k], 1)], { fill: fabric ? '#eef1f4' : '#a9b2bd' }));
    }
    o.push('<g class="fd" data-r="' + range(T.roof[0], T.side[1]) + '">' + inner.join('') + '</g>');

    // Frames (the front frame is drawn after the contents so it sits in front of them)
    function frame(t, i) {
      var d = D(t), col = fabric ? mix('#e1e6ec', '#9aa6b6', t) : mix('#b8c3d1', '#6e7a8c', t);
      var cs = { class: 'dr member' + (fabric ? ' alu' : ''), stroke: col, pathLength: 1 };
      var cr = stag(T.cols, i, frames.length, 0.5).split(' ').map(Number);
      var s = '';
      s += line(add(BL, d), add(EL, d), Object.assign({ 'data-r': range(cr[0], cr[1]) }, cs));
      s += line(add(BR, d), add(ER, d), Object.assign({ 'data-r': range(cr[0] + 0.005, cr[1] + 0.005) }, cs));
      var rr = stag(T.raft, i, frames.length, 0.5);
      s += pline(prof.map(function (p) { return add(p, d); }), Object.assign({ 'data-r': rr }, cs));
      if (!c.roof && !fabric) {
        var re = Number(rr.split(' ')[1]);
        s += poly([add(EL, d), add(add(EL, d), [22, -11]), add(add(EL, d), [0, 22])], { class: 'fd', fill: col, 'data-r': range(re - 0.02, re + 0.01) });
        s += poly([add(ER, d), add(add(ER, d), [-22, -11]), add(add(ER, d), [0, 22])], { class: 'fd', fill: col, 'data-r': range(re - 0.02, re + 0.01) });
      }
      return s;
    }
    frames.slice(1).reverse().forEach(function (t) { o.push(frame(t, frames.indexOf(t))); });

    // Longitudinal members
    var lonPts = [EL, ER, top];
    if (c.roof === 'arch') lonPts.push(prof[2], prof[4], prof[8], prof[10]);
    else lonPts.push(lerp(top, EL, 1 / 3), lerp(top, EL, 2 / 3), lerp(top, ER, 1 / 3), lerp(top, ER, 2 / 3));
    lonPts.push(lerp(BL, EL, 1 / 3), lerp(BL, EL, 2 / 3), lerp(BR, ER, 1 / 3), lerp(BR, ER, 2 / 3));
    lonPts.forEach(function (p, j) {
      o.push(line(p, at(p, 1), { class: 'dr member thin', stroke: fabric ? '#c9d1db' : '#9aa6b6', pathLength: 1, 'data-r': stag(T.lon, j, lonPts.length) }));
    });
    var rb = c.roof === 'arch' ? prof[9] : top, braces = [];
    [[0, 1 / (c.frames - 1)], [1 - 1 / (c.frames - 1), 1]].forEach(function (bay) {
      braces.push([at(BR, bay[0]), at(ER, bay[1])], [at(ER, bay[0]), at(BR, bay[1])], [at(ER, bay[0]), at(rb, bay[1])], [at(rb, bay[0]), at(ER, bay[1])]);
    });
    braces.forEach(function (b, j) {
      o.push(line(b[0], b[1], { class: 'dr brace' + (fabric ? ' strap' : ''), pathLength: 1, 'data-r': stag(T.brace, j, braces.length, 0.5) }));
    });

    // What's inside
    var ctx = { F: F, x0: x0, W: W, H: H, cx: cx, D: Dv, yG: yG, ph: sub(T.fin, 0.3, 0.95), stag: stag, sub: sub, uid: uid };
    if (c.contents) o.push(c.contents(ctx));

    o.push(frame(0, 0));

    // Side wall sheets
    var nS = c.sideSheets || 8, sideTop = lerp(BR, ER, c.sideH || 1);
    for (var j = 0; j < nS; j++) {
      var t0 = j / nS, t1 = (j + 1) / nS, m = (t0 + t1) / 2;
      o.push('<g class="rise" data-r="' + stag(T.side, j, nS) + '">' +
        poly([at(BR, t0), at(BR, t1), at(sideTop, t1), at(sideTop, t0)], { fill: 'url(#' + gid('side') + ')', stroke: fabric ? '#c6ced8' : shade(pal.side[1], -0.15), 'stroke-width': 1, 'fill-opacity': fabric ? 0.92 : 1 }) +
        (fabric ? '' : line(at(BR, m), at(sideTop, m), { stroke: shade(pal.side[0], -0.1), 'stroke-width': 1.2 })) + '</g>');
    }
    if (c.sideH) {  // open upper side: a wind-break mesh
      o.push('<g class="fd" data-r="' + R(sub(T.fin, 0, 0.2)) + '">' +
        poly([sideTop, at(sideTop, 1), at(ER, 1), ER], { fill: '#2b3a2e', 'fill-opacity': 0.35 }) + '</g>');
    }

    // Roof sheets, ridge to eave
    var nR = c.sideSheets || 8, roofProf = prof.slice();
    if (!c.roof) roofProf[2] = lerp(top, ER, 1.05);
    for (j = 0; j < nR; j++) {
      t0 = j / nR; t1 = (j + 1) / nR; m = (t0 + t1) / 2;
      var sheet = '', rib = [];
      for (k = 0; k < roofProf.length - 1; k++) {
        if (!facing(prof[k], prof[k + 1])) continue;
        sheet += poly([at(roofProf[k], t0), at(roofProf[k + 1], t0), at(roofProf[k + 1], t1), at(roofProf[k], t1)],
          { fill: 'url(#' + gid('roof') + ')', stroke: fabric ? '#e3e7ec' : shade(pal.roof[1], -0.1), 'stroke-width': 1, 'fill-opacity': fabric ? 0.95 : 1 });
        if (!rib.length) rib.push(at(roofProf[k], m));
        rib.push(at(roofProf[k + 1], m));
      }
      if (!fabric) sheet += pline(rib, { stroke: shade(pal.roof[0], -0.08), 'stroke-width': 1.2 });
      o.push('<g class="dropin" data-r="' + stag(T.roof, j, nR) + '">' + sheet + '</g>');
    }

    // Front: panels (and door leaves for aviation), all inside a wrapper that fades for the cutaway
    var cutR = c.cut ? sub(T.fin, 0.2, 0.45) : null, fr = [];
    var ox0 = x0 + 40, ox1 = x0 + W - 40, oy = yG - H + 12;
    var nF = Math.round(W / 60), fw = W / nF;
    for (j = 0; j < nF; j++) {
      var x0s = x0 + j * fw, x1s = x0s + fw, bottom = c.front === 'hangar' ? oy : yG;
      var list = [[x0s, bottom], [x1s, bottom], [x1s, topY(x1s)]];
      prof.slice().reverse().forEach(function (p) { if (p[0] > x0s + 0.5 && p[0] < x1s - 0.5) list.push(p); });
      list.push([x0s, topY(x0s)]);
      fr.push('<g class="rise" data-r="' + stag(T.front, Math.abs(j - (nF - 1) / 2), nF / 2 + 1) + '">' +
        poly(list, { fill: 'url(#' + gid('front') + ')', stroke: fabric ? '#e2e7ed' : shade(pal.front[1], -0.1), 'stroke-width': 1, 'fill-opacity': fabric ? 0.95 : 1 }) +
        (fabric ? '' : line([x0s + fw / 2, bottom], [x0s + fw / 2, topY(x0s + fw / 2)], { stroke: shade(pal.front[0], -0.06), 'stroke-width': 1 })) + '</g>');
    }
    if (c.front === 'hangar') {
      fr.push('<g class="rise" data-r="' + R(T.front) + '">' + poly([[x0, yG], [ox0, yG], [ox0, oy], [x0, oy]], { fill: 'url(#' + gid('front') + ')' }) +
        poly([[ox1, yG], [x0 + W, yG], [x0 + W, oy], [ox1, oy]], { fill: 'url(#' + gid('front') + ')' }) + '</g>');
      // four leaves that fold back to the sides
      var lw = (ox1 - ox0) / 2;
      [[ox0, 'fold-l'], [ox0 + lw, 'fold-r']].forEach(function (d) {
        var ribs = '';
        for (var q = 1; q < 4; q++) ribs += line([d[0] + q * lw / 4, oy + 4], [d[0] + q * lw / 4, yG], { stroke: '#56627a', 'stroke-width': 2 });
        for (var y = oy + 30; y < yG; y += 30) ribs += line([d[0], y], [d[0] + lw, y], { stroke: '#4a5566', 'stroke-width': 1 });
        fr.push('<g class="rise" data-r="' + R(sub(T.front, 0.3, 1)) + '"><g class="' + d[1] + '" data-r="' + R(sub(T.fin, 0, 0.3)) + '">' +
          '<rect x="' + f(d[0]) + '" y="' + f(oy) + '" width="' + f(lw) + '" height="' + f(yG - oy) + '" fill="url(#' + gid('side') + ')" stroke="#3a4659"/>' + ribs + '</g></g>');
      });
      fr.push(line([ox0 - 6, oy - 4], [ox1 + 6, oy - 4], { class: 'dr trim', pathLength: 1, 'data-r': R(sub(T.front, 0.6, 1)) }));
    }
    if (!fabric) {
      fr.push(pline(prof.map(function (p, n) { return add(p, [n === 0 ? -6 : n === prof.length - 1 ? 6 : 0, -4]); }), { class: 'dr trim', pathLength: 1, 'data-r': R(sub(T.fin, 0.05, 0.3)) }));
    }
    // Doors and signs on the front
    var dw = Math.min(200, W * 0.36), dh = H * 0.68;
    if (c.front === 'door') {
      fr.push('<rect x="' + f(cx - dw / 2 - 6) + '" y="' + f(yG - dh - 4) + '" width="' + f(dw + 12) + '" height="' + f(dh + 4) + '" fill="#1a212c" class="fd" data-r="' + R(sub(T.fin, 0, 0.05)) + '"/>');
      var sl = '';
      for (var y = yG - dh + 12; y < yG; y += 14) sl += line([cx - dw / 2 + 2, y], [cx + dw / 2 - 2, y], { stroke: '#56627a', 'stroke-width': 1.4 });
      fr.push('<g class="rolldown" data-r="' + R(sub(T.fin, 0.03, c.cut ? 0.2 : 0.5)) + '"><rect x="' + f(cx - dw / 2) + '" y="' + f(yG - dh) + '" width="' + f(dw) + '" height="' + f(dh) + '" fill="url(#' + gid('door') + ')"/>' + sl + '</g>');
    }
    if (c.front === 'glass') {
      var gy = yG - H * 0.78, gl = '';
      for (var gx = x0 + 40; gx <= x0 + W - 40 + 0.1; gx += (W - 80) / 10) gl += line([gx, gy], [gx, yG], { stroke: '#1a212c', 'stroke-width': 3 });
      gl += line([x0 + 40, gy + (yG - gy) * 0.45], [x0 + W - 40, gy + (yG - gy) * 0.45], { stroke: '#1a212c', 'stroke-width': 3 });
      fr.push('<g class="rise" data-r="' + R(sub(T.fin, 0, 0.12)) + '"><rect x="' + (x0 + 40) + '" y="' + f(gy) + '" width="' + (W - 80) + '" height="' + f(yG - gy) + '" fill="url(#' + gid('glass') + ')" opacity=".92"/>' + gl +
        '<rect x="' + f(cx - 40) + '" y="' + f(yG - 70) + '" width="80" height="70" fill="#0f141b" opacity=".75"/></g>');
    }
    if (c.front === 'fabric') {
      var fl = '';
      for (y = yG - dh + 16; y < yG; y += 16) fl += line([cx - dw / 2, y], [cx + dw / 2, y], { stroke: '#c6ced8', 'stroke-width': 1 });
      fr.push('<rect x="' + f(cx - dw / 2) + '" y="' + f(yG - dh) + '" width="' + f(dw) + '" height="' + f(dh) + '" fill="#2a3342" class="fd" data-r="' + R(sub(T.fin, 0, 0.05)) + '"/>');
      fr.push('<g class="rise" data-r="' + R(sub(T.front, 0.4, 1)) + '"><g class="rollup" data-r="' + R(sub(T.fin, 0.05, 0.25)) + '"><rect x="' + f(cx - dw / 2) + '" y="' + f(yG - dh) + '" width="' + f(dw) + '" height="' + f(dh) + '" fill="#f4f6f8" stroke="#c6ced8"/>' + fl + '</g></g>');
    }
    if (c.sign) {
      var sy = c.front === 'glass' ? top[1] + (yG - H * 0.78 - top[1]) * 0.45 : yG - dh - 50;
      fr.push('<g class="sign" data-r="' + R(sub(T.fin, 0.05, 0.2)) + '"><rect x="' + f(cx - 80) + '" y="' + f(sy) + '" width="160" height="36" rx="2" fill="#0f141b"/>' +
        '<rect x="' + f(cx - 80) + '" y="' + f(sy + 33) + '" width="160" height="3" fill="#3b7bff"/>' +
        '<text x="' + f(cx) + '" y="' + f(sy + 24) + '" text-anchor="middle">ZAIN STEEL</text></g>');
    }
    o.push(cutR ? '<g class="cutwrap" data-r="' + R(cutR) + '">' + fr.join('') + '</g>' : fr.join(''));

    // Trims along the ridge and eave
    if (!fabric) {
      o.push(line(add(top, [0, -3]), add(at(top, 1), [0, -3]), { class: 'dr trim', pathLength: 1, 'data-r': R(sub(T.fin, 0.05, 0.3)) }));
      o.push(line(add(ER, [4, 3]), add(at(ER, 1), [4, 3]), { class: 'dr trim thin', pathLength: 1, 'data-r': R(sub(T.fin, 0.05, 0.3)) }));
    }

    // Per-type exterior extras
    if (c.windows) {
      var wy = lerp(BR, ER, 0.78);
      o.push('<g class="fd" data-r="' + R(sub(T.fin, 0.1, 0.3)) + '">' +
        poly([at(wy, 0.1), at(wy, 0.9), at(add(wy, [0, 16]), 0.9), at(add(wy, [0, 16]), 0.1)], { fill: '#7aa6ff', opacity: 0.55 }) + '</g>');
    }
    if (c.vents) {
      [0.2, 0.45, 0.7].forEach(function (t, n) {
        var p = at(top, t);
        o.push('<g class="dropin" data-r="' + stag(sub(T.fin, 0.1, 0.3), n, 3) + '">' +
          '<rect x="' + f(p[0] - 9) + '" y="' + f(p[1] - 16) + '" width="18" height="16" fill="#aeb7c3" stroke="#6e7a8c"/>' +
          '<ellipse cx="' + f(p[0]) + '" cy="' + f(p[1] - 17) + '" rx="13" ry="9" fill="#cfd5dc" stroke="#6e7a8c"/>' +
          line([p[0] - 10, p[1] - 17], [p[0] + 10, p[1] - 17], { stroke: '#6e7a8c', 'stroke-width': 1 }) + '</g>');
      });
    }
    if (c.docks) {
      var hc = H * 0.62, canopy = [at(add(BR, [0, -hc]), 0.1), at(add(BR, [0, -hc]), 0.82)];
      [0.16, 0.36, 0.56].forEach(function (t, n) {
        var t1 = t + 0.13, dt = lerp(BR, ER, 0.5), sl2 = '';
        for (var q = 1; q < 6; q++) sl2 += line(at(lerp(BR, dt, q / 6), t), at(lerp(BR, dt, q / 6), t1), { stroke: '#56627a', 'stroke-width': 1 });
        o.push('<g class="rise" data-r="' + stag(sub(T.fin, 0.05, 0.25), n, 3) + '">' +
          poly([at(BR, t), at(BR, t1), at(dt, t1), at(dt, t)], { fill: 'url(#' + gid('door') + ')' }) + sl2 +
          poly([at(add(BR, [0, 0]), t - 0.01), at(BR, t1 + 0.01), at(add(BR, [26, 6]), t1 + 0.01), at(add(BR, [26, 6]), t - 0.01)], { fill: '#1a212c' }) + '</g>');
      });
      o.push('<g class="fd" data-r="' + R(sub(T.fin, 0.2, 0.3)) + '">' +
        poly([canopy[0], canopy[1], add(canopy[1], [60, 10]), add(canopy[0], [60, 10])], { fill: '#cfd5dc', stroke: '#8792a2' }) +
        poly([add(canopy[0], [60, 10]), add(canopy[1], [60, 10]), add(canopy[1], [60, 14]), add(canopy[0], [60, 14])], { fill: '#1f55e6' }) + '</g>');
    }
    if (c.silo) {
      var sx = x0 + W + 150, sb = yG + 30, sr = 46, shh = 250, rings = '';
      for (var rg = 1; rg < 8; rg++) rings += '<path d="M' + (sx - sr) + ' ' + f(sb - rg * shh / 8) + ' A' + sr + ' 12 0 0 0 ' + (sx + sr) + ' ' + f(sb - rg * shh / 8) + '" fill="none" stroke="#8792a2" stroke-width="1.2"/>';
      o.push('<g class="rise" data-r="' + R(sub(T.fin, 0.08, 0.3)) + '">' +
        '<ellipse cx="' + sx + '" cy="' + (sb + 4) + '" rx="' + (sr + 30) + '" ry="16" fill="#000" opacity=".3"/>' +
        '<rect x="' + (sx - sr) + '" y="' + (sb - shh) + '" width="' + sr * 2 + '" height="' + shh + '" fill="url(#' + gid('side') + ')"/>' + rings +
        '<ellipse cx="' + sx + '" cy="' + sb + '" rx="' + sr + '" ry="12" fill="#566657"/>' +
        poly([[sx - sr - 4, sb - shh], [sx, sb - shh - 50], [sx + sr + 4, sb - shh]], { fill: '#d9e2d5', stroke: '#9fb09a' }) +
        line([sx + sr - 6, sb - shh], [sx + sr - 6, sb], { stroke: '#3a4659', 'stroke-width': 2, 'stroke-dasharray': '3 5' }) + '</g>');
    }
    if (c.ropes) {
      frames.forEach(function (t, n) {
        [[ER, BR, 1], [EL, BL, -1]].forEach(function (s) {
          if (s[2] < 0 && t > 0) return;
          var peg = at(add(s[1], [s[2] * 70, 12]), t);
          o.push(line(at(s[0], t), peg, { class: 'dr rope', pathLength: 1, 'data-r': stag(sub(T.fin, 0.05, 0.25), n, frames.length) }));
          o.push('<circle class="fd" data-r="' + R(sub(T.fin, 0.05, 0.25)) + '" cx="' + f(peg[0]) + '" cy="' + f(peg[1]) + '" r="3" fill="#3a4659"/>');
        });
      });
    }

    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  /* ---------- contents helpers (x across, t depth, h height) ---------- */
  function box(F, x, t, w, dt, h, col, attrsIn) {
    return '<g' + attrs(attrsIn || {}) + '>' +
      poly([F(x + w, t, 0), F(x + w, t + dt, 0), F(x + w, t + dt, h), F(x + w, t, h)], { fill: shade(col, -0.22) }) +
      poly([F(x, t, h), F(x + w, t, h), F(x + w, t + dt, h), F(x, t + dt, h)], { fill: shade(col, 0.22) }) +
      poly([F(x, t, 0), F(x + w, t, 0), F(x + w, t, h), F(x, t, h)], { fill: col }) + '</g>';
  }
  function boxFaces(F, x, t, w, dt, h, col) { return box(F, x, t, w, dt, h, col).replace(/^<g>|<\/g>$/g, ''); }
  function person(F, x, t, vest) {
    var b = F(x, t, 0);
    return '<g>' + line([b[0] - 4, b[1]], [b[0] - 3, b[1] - 16], { stroke: '#1a212c', 'stroke-width': 4, 'stroke-linecap': 'round' }) +
      line([b[0] + 4, b[1]], [b[0] + 3, b[1] - 16], { stroke: '#1a212c', 'stroke-width': 4, 'stroke-linecap': 'round' }) +
      '<rect x="' + f(b[0] - 7) + '" y="' + f(b[1] - 34) + '" width="14" height="20" rx="4" fill="' + (vest || '#ff8a1f') + '"/>' +
      '<circle cx="' + f(b[0]) + '" cy="' + f(b[1] - 40) + '" r="5.5" fill="#e0b48c"/>' +
      '<path d="M' + f(b[0] - 7) + ' ' + f(b[1] - 41) + ' a7 7 0 0 1 14 0 z" fill="#f5b400"/></g>';
  }
  function sortItems(items) {
    return items.sort(function (a, b) { return b.t - a.t || a.x - b.x; }).map(function (it) { return it.s; }).join('');
  }
  function aisle(ctx, xs, color) {
    var F = ctx.F, r = ctx.sub(ctx.ph, 0, 0.3);
    return xs.map(function (x) {
      return line(F(x, 0.02, 0), F(x, 0.95, 0), { class: 'dr', pathLength: 1, stroke: color || '#f5b400', 'stroke-width': 3, 'data-r': range(r[0], r[1]) });
    }).join('');
  }

  function industrialContents(ctx) {
    var F = ctx.F, x0 = ctx.x0, W = ctx.W, H = ctx.H, items = [], n = 0;
    var machines = [
      [x0 + 26, 0.66, 130, 0.14, 78, '#5d6f86'], [x0 + W - 160, 0.66, 126, 0.14, 64, '#4f6a8f'],
      [x0 + 26, 0.4, 110, 0.16, 92, '#56708f'], [x0 + W - 150, 0.4, 118, 0.12, 70, '#5d6f86'],
      [x0 + 26, 0.12, 140, 0.13, 62, '#4f6a8f'], [x0 + W - 170, 0.12, 132, 0.15, 84, '#56708f']
    ];
    machines.forEach(function (m) {
      var r = ctx.stag(ctx.sub(ctx.ph, 0.1, 0.7), n++, machines.length, 0.35);
      var scr = F(m[0] + 14, m[1], m[4] - 16), led = F(m[0] + m[2] - 20, m[1], m[4] - 14);
      items.push({ t: m[1], x: m[0], s: '<g class="rise" data-r="' + r + '">' + boxFaces(F, m[0], m[1], m[2], m[3], m[4], m[5]) +
        poly([F(m[0], m[1], m[4]), F(m[0] + m[2], m[1], m[4]), F(m[0] + m[2], m[1], m[4] - 6), F(m[0], m[1], m[4] - 6)], { fill: '#f5b400' }) +
        '<rect x="' + f(scr[0]) + '" y="' + f(scr[1]) + '" width="30" height="20" fill="#0f141b"/><rect x="' + f(scr[0] + 3) + '" y="' + f(scr[1] + 3) + '" width="24" height="14" fill="#3b7bff" opacity=".85"/>' +
        '<circle cx="' + f(led[0]) + '" cy="' + f(led[1]) + '" r="4" fill="#1fa855"/>' +
        poly([F(m[0] + m[2] * 0.45, m[1], 10), F(m[0] + m[2] * 0.85, m[1], 10), F(m[0] + m[2] * 0.85, m[1], m[4] - 26), F(m[0] + m[2] * 0.45, m[1], m[4] - 26)], { fill: '#1a212c', opacity: 0.55 }) +
        '</g>' });
    });
    items.push({ t: 0.3, x: ctx.cx - 20, s: '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.6, 0.8)) + '">' + person(F, ctx.cx - 20, 0.3) + '</g>' });
    items.push({ t: 0.58, x: ctx.cx + 40, s: '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.65, 0.85)) + '">' + person(F, ctx.cx + 40, 0.58, '#3b7bff') + '</g>' });
    // overhead crane on runway beams, travelling toward the front
    var hr = H - 34, cr = ctx.sub(ctx.ph, 0.5, 1), ap = ctx.sub(ctx.ph, 0.3, 0.5), tc = ctx.cx + 30, bridgeT = 0.8;
    var runway = line(F(x0 + 8, 0, hr), F(x0 + 8, 1, hr), { stroke: '#8792a2', 'stroke-width': 5 }) + line(F(x0 + W - 8, 0, hr), F(x0 + W - 8, 1, hr), { stroke: '#8792a2', 'stroke-width': 5 });
    var hook = F(tc, bridgeT, hr - 90), trolley = F(tc - 16, bridgeT, hr + 6);
    var crane = '<g class="fd" data-r="' + range(ap[0], ap[1]) + '"><g class="slide" data-r="' + range(cr[0], cr[1]) + '" style="--tx:' + f(-ctx.D[0] * 0.5) + ';--ty:' + f(-ctx.D[1] * 0.5) + '">' +
      line(F(x0 + 8, bridgeT, hr), F(x0 + W - 8, bridgeT, hr), { stroke: '#f5b400', 'stroke-width': 11 }) +
      line(F(x0 + 8, bridgeT, hr + 5), F(x0 + W - 8, bridgeT, hr + 5), { stroke: '#c98f00', 'stroke-width': 2 }) +
      '<rect x="' + f(trolley[0]) + '" y="' + f(trolley[1]) + '" width="32" height="16" fill="#1a212c"/>' +
      line(F(tc, bridgeT, hr - 8), hook, { stroke: '#1a212c', 'stroke-width': 2 }) +
      '<path d="M' + f(hook[0]) + ' ' + f(hook[1]) + ' v8 a6 6 0 1 1 -8 -2" fill="none" stroke="#1a212c" stroke-width="3"/>' + '</g></g>';
    return '<g class="fd" data-r="' + range(ap[0], ap[1]) + '">' + runway + '</g>' + aisle(ctx, [ctx.cx - 60, ctx.cx + 50]) + sortItems(items) + crane;
  }

  function storageContents(ctx) {
    var F = ctx.F, x0 = ctx.x0, W = ctx.W, items = [], n = 0;
    var rows = [x0 + 18, x0 + W - 118], bays = [0.08, 0.28, 0.48, 0.68];
    var cartons = ['#c89a5b', '#b98a4f', '#d2a767'];
    rows.forEach(function (rx, ri) {
      bays.forEach(function (bt, bi) {
        var s = '', dt = 0.17, lv = [0, 44, 88], rw = 100;
        lv.forEach(function (h, li) {
          s += boxFaces(F, rx + 6, bt + 0.015, rw - 12, dt - 0.03, 32, cartons[(bi + li + ri) % 3]).replace(/<polygon points="([^"]+)"/g, function (all, p) {
            return '<polygon points="' + p.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - h - 6); }).join(' ') + '"';
          });
          s += line(F(rx, bt, h + 6), F(rx + rw, bt, h + 6), { stroke: '#ff8a1f', 'stroke-width': 4 });
        });
        s += line(F(rx, bt, 0), F(rx, bt, 136), { stroke: '#1f55e6', 'stroke-width': 4 }) + line(F(rx + rw, bt, 0), F(rx + rw, bt, 136), { stroke: '#1f55e6', 'stroke-width': 4 }) +
          line(F(rx + rw, bt + dt, 0), F(rx + rw, bt + dt, 136), { stroke: '#1740c0', 'stroke-width': 3 });
        items.push({ t: bt, x: rx, s: '<g class="rise" data-r="' + ctx.stag(ctx.sub(ctx.ph, 0.1, 0.7), n++, 8, 0.3) + '">' + s + '</g>' });
      });
    });
    items.push({ t: 0.2, x: ctx.cx + 60, s: '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.7, 0.85)) + '">' + person(F, ctx.cx + 60, 0.2) + '</g>' });
    // forklift driving down the aisle
    var fx = ctx.cx - 30, ft = 0.7, r = ctx.sub(ctx.ph, 0.55, 1);
    var fork = boxFaces(F, fx, ft, 44, 0.06, 30, '#f5b400') + boxFaces(F, fx + 6, ft + 0.02, 30, 0.03, 18, '#1a212c').replace(/<polygon points="([^"]+)"/g, function (all, p) {
      return '<polygon points="' + p.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - 30); }).join(' ') + '"';
    }) + line(F(fx + 4, ft - 0.005, 0), F(fx + 4, ft - 0.005, 70), { stroke: '#2a3342', 'stroke-width': 4 }) + line(F(fx + 40, ft - 0.005, 0), F(fx + 40, ft - 0.005, 70), { stroke: '#2a3342', 'stroke-width': 4 }) +
      boxFaces(F, fx + 2, ft - 0.045, 40, 0.04, 26, '#c89a5b').replace(/<polygon points="([^"]+)"/g, function (all, p) {
        return '<polygon points="' + p.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - 14); }).join(' ') + '"';
      });
    var forklift = '<g class="fd" data-r="' + range(r[0], r[0] + 0.02) + '"><g class="slide" data-r="' + range(r[0], r[1]) + '" style="--tx:' + f(-ctx.D[0] * 0.5) + ';--ty:' + f(-ctx.D[1] * 0.5) + '">' + fork + '</g></g>';
    return aisle(ctx, [ctx.cx - 60, ctx.cx + 50]) + sortItems(items) + forklift;
  }

  function agriContents(ctx) {
    var F = ctx.F, x0 = ctx.x0, W = ctx.W, out = '', n = 0;
    var bedW = 70, gap = (W - 60 - bedW * 4) / 3, beds = [];
    for (var b = 0; b < 4; b++) beds.push(x0 + 30 + b * (bedW + gap));
    var rowsT = [];
    for (var t = 0.86; t >= 0.04; t -= 0.075) rowsT.push(t);
    // soil beds
    beds.forEach(function (bx) { out += '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0, 0.15)) + '">' + boxFaces(F, bx, 0.03, bedW, 0.88, 8, '#5b4632') + '</g>'; });
    // hay bales at the back left
    [[0, 0], [1, 0], [0, 1]].forEach(function (p, i) {
      out += '<g class="dropin" data-r="' + ctx.stag(ctx.sub(ctx.ph, 0.05, 0.3), i, 3) + '">' + boxFaces(F, x0 + 10 + p[0] * 52, 0.93, 48, 0.05, 26, '#d9b45a').replace(/<polygon points="([^"]+)"/g, function (all, q) {
        return '<polygon points="' + q.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - p[1] * 26); }).join(' ') + '"';
      }) + '</g>';
    });
    // plants grow in a wave from the back to the front
    rowsT.forEach(function (t, ri) {
      beds.forEach(function (bx) {
        [0.3, 0.7].forEach(function (u, ui) {
          var p = F(bx + bedW * u, t + 0.03, 8), s = 1 + ((ri + ui) % 3) * 0.12;
          out += '<g class="grow" data-r="' + ctx.stag(ctx.sub(ctx.ph, 0.15, 0.9), ri, rowsT.length, 0.3) + '">' +
            '<ellipse cx="' + f(p[0] - 6 * s) + '" cy="' + f(p[1] - 8 * s) + '" rx="' + f(8 * s) + '" ry="' + f(5 * s) + '" fill="#3f8f46" transform="rotate(-25 ' + f(p[0] - 6 * s) + ' ' + f(p[1] - 8 * s) + ')"/>' +
            '<ellipse cx="' + f(p[0] + 6 * s) + '" cy="' + f(p[1] - 9 * s) + '" rx="' + f(8 * s) + '" ry="' + f(5 * s) + '" fill="#58a85c" transform="rotate(25 ' + f(p[0] + 6 * s) + ' ' + f(p[1] - 9 * s) + ')"/>' +
            '<ellipse cx="' + f(p[0]) + '" cy="' + f(p[1] - 15 * s) + '" rx="' + f(6 * s) + '" ry="' + f(8 * s) + '" fill="#6cc070"/>' +
            line(p, [p[0], p[1] - 10 * s], { stroke: '#2f6b34', 'stroke-width': 2 }) + '</g>';
          n++;
        });
      });
    });
    out += '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.75, 0.9)) + '">' + person(F, beds[1] + bedW + gap / 2, 0.22, '#1fa855') + '</g>';
    return out;
  }

  function planeContents(ctx) {
    var F = ctx.F, cx = ctx.cx, r = ctx.sub(ctx.ph, 0, 0.1), roll = ctx.sub(ctx.ph, 0.45, 1);
    var wing = function (sgn) {
      return poly([F(cx + sgn * 18, 0.34, 40), F(cx + sgn * 18, 0.5, 40), F(cx + sgn * 250, 0.6, 46), F(cx + sgn * 250, 0.54, 46)], { fill: '#c9d0d9', stroke: '#9aa6b6' });
    };
    var eng = function (sgn) {
      var a = F(cx + sgn * 100, 0.34, 26), b = F(cx + sgn * 100, 0.46, 26);
      return line(a, b, { stroke: '#aeb7c3', 'stroke-width': 18, 'stroke-linecap': 'round' }) + '<ellipse cx="' + f(a[0]) + '" cy="' + f(a[1]) + '" rx="8" ry="9" fill="#2a3342"/>';
    };
    var stab = function (sgn) {
      return poly([F(cx + sgn * 10, 0.72, 52), F(cx + sgn * 10, 0.8, 52), F(cx + sgn * 95, 0.83, 56), F(cx + sgn * 95, 0.78, 56)], { fill: '#c9d0d9', stroke: '#9aa6b6' });
    };
    var nose = F(cx, 0.05, 44), tail = F(cx, 0.8, 50);
    // the left engine sits behind the fuselage from this viewpoint, so it is drawn first
    var plane = wing(-1) + wing(1) + stab(-1) + stab(1) + eng(-1) +
      line(F(cx, 0.1, 24), F(cx, 0.1, 0), { stroke: '#1a212c', 'stroke-width': 3 }) +
      line(F(cx - 30, 0.46, 24), F(cx - 30, 0.46, 0), { stroke: '#1a212c', 'stroke-width': 4 }) + line(F(cx + 30, 0.46, 24), F(cx + 30, 0.46, 0), { stroke: '#1a212c', 'stroke-width': 4 }) +
      line(nose, tail, { stroke: '#dfe4ea', 'stroke-width': 44, 'stroke-linecap': 'round' }) +
      line(add(nose, [0, -12]), add(tail, [0, -12]), { stroke: '#f7f9fb', 'stroke-width': 10, 'stroke-linecap': 'round' }) +
      line(add(nose, [0, 8]), add(tail, [0, 8]), { stroke: '#1f55e6', 'stroke-width': 4 }) +
      line(F(cx, 0.14, 50), F(cx, 0.72, 54), { stroke: '#3a4659', 'stroke-width': 3, 'stroke-dasharray': '4 6' }) +
      poly([add(nose, [-12, -12]), add(nose, [12, -12]), add(nose, [9, -4]), add(nose, [-9, -4])], { fill: '#1a212c' }) +
      eng(1) +
      poly([F(cx, 0.64, 64), F(cx, 0.8, 64), F(cx, 0.84, 132), F(cx, 0.77, 132)], { fill: '#1f55e6', stroke: '#1740c0' });
    return aisle(ctx, [ctx.cx], '#f5b400') +
      '<g class="fd" data-r="' + range(r[0], r[1]) + '"><g class="slide" data-r="' + range(roll[0], roll[1]) + '" style="--tx:' + f(-ctx.D[0] * 0.22) + ';--ty:' + f(-ctx.D[1] * 0.22) + '">' + plane + '</g></g>' +
      '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.6, 0.8)) + '">' + person(F, cx - 180, 0.12) + person(F, cx + 170, 0.08, '#3b7bff') + '</g>';
  }

  function sportsContents(ctx) {
    var F = ctx.F, x0 = ctx.x0, W = ctx.W, cx = ctx.cx, out = '';
    var c0 = x0 + 90, c1 = x0 + W - 30, ccx = (c0 + c1) / 2, depthLen = Math.hypot(ctx.D[0], ctx.D[1]);
    var court = ctx.sub(ctx.ph, 0, 0.2), lines = ctx.sub(ctx.ph, 0.15, 0.45);
    out += '<g class="fd" data-r="' + range(court[0], court[1]) + '">' + poly([F(c0, 0.04, 0), F(c1, 0.04, 0), F(c1, 0.96, 0), F(c0, 0.96, 0)], { fill: '#c9844a' }) +
      poly([F(c0 + 14, 0.08, 0), F(c1 - 14, 0.08, 0), F(c1 - 14, 0.92, 0), F(c0 + 14, 0.92, 0)], { fill: '#d6955a' }) + '</g>';
    var circ = [];
    for (var a = 0; a <= 24; a++) circ.push(F(ccx + 44 * Math.cos(a / 24 * Math.PI * 2), 0.5 + 44 * Math.sin(a / 24 * Math.PI * 2) / depthLen, 0));
    out += '<g class="fd" data-r="' + range(lines[0], lines[1]) + '" fill="none" stroke="#fff" stroke-width="2.5">' +
      poly([F(c0 + 14, 0.08, 0), F(c1 - 14, 0.08, 0), F(c1 - 14, 0.92, 0), F(c0 + 14, 0.92, 0)], {}) +
      line(F(c0 + 14, 0.5, 0), F(c1 - 14, 0.5, 0)) + poly(circ, {}) +
      poly([F(ccx - 50, 0.92, 0), F(ccx + 50, 0.92, 0), F(ccx + 50, 0.76, 0), F(ccx - 50, 0.76, 0)], {}) +
      poly([F(ccx - 50, 0.08, 0), F(ccx + 50, 0.08, 0), F(ccx + 50, 0.24, 0), F(ccx - 50, 0.24, 0)], {}) + '</g>';
    // stands along the left wall
    var st = '';
    [[x0 + 6, 42, '#1740c0'], [x0 + 32, 28, '#1f55e6'], [x0 + 58, 14, '#3b7bff']].forEach(function (s) { st += boxFaces(F, s[0], 0.06, 26, 0.88, s[1], s[2]); });
    out += '<g class="rise" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.1, 0.35)) + '">' + st + '</g>';
    // hoops at both ends
    [[0.93, 1], [0.07, -1]].forEach(function (h, i) {
      var base = F(ccx, h[0], 0), bb = F(ccx - 28, h[0] - h[1] * 0.02, 128), rim = F(ccx, h[0] - h[1] * 0.045, 104);
      out += '<g class="dropin" data-r="' + ctx.stag(ctx.sub(ctx.ph, 0.35, 0.65), i, 2) + '">' +
        line(base, F(ccx, h[0], 128), { stroke: '#1a212c', 'stroke-width': 5 }) +
        '<rect x="' + f(bb[0]) + '" y="' + f(bb[1]) + '" width="56" height="34" fill="#f2f4f6" stroke="#1a212c" stroke-width="2"/>' +
        '<rect x="' + f(bb[0] + 18) + '" y="' + f(bb[1] + 14) + '" width="20" height="14" fill="none" stroke="#ff8a1f" stroke-width="2"/>' +
        '<ellipse cx="' + f(rim[0]) + '" cy="' + f(rim[1]) + '" rx="13" ry="4" fill="none" stroke="#ff5a1f" stroke-width="3"/>' +
        line(add(rim, [-10, 2]), add(rim, [-6, 16]), { stroke: '#fff', 'stroke-width': 1 }) + line(add(rim, [10, 2]), add(rim, [6, 16]), { stroke: '#fff', 'stroke-width': 1 }) + '</g>';
    });
    out += '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.7, 0.9)) + '">' + person(F, ccx - 60, 0.3, '#ff5a1f') + person(F, ccx + 40, 0.62, '#3b7bff') +
      '<circle cx="' + f(F(ccx - 44, 0.3, 30)[0]) + '" cy="' + f(F(ccx - 44, 0.3, 30)[1]) + '" r="6" fill="#e0701f"/></g>';
    return out;
  }

  function expoContents(ctx) {
    var F = ctx.F, x0 = ctx.x0, W = ctx.W, items = [], n = 0;
    var carpet = ctx.sub(ctx.ph, 0, 0.15);
    var out = '<g class="fd" data-r="' + range(carpet[0], carpet[1]) + '">' + poly([F(x0 + 6, 0.02, 0), F(x0 + W - 6, 0.02, 0), F(x0 + W - 6, 0.98, 0), F(x0 + 6, 0.98, 0)], { fill: '#2d3a55' }) +
      poly([F(ctx.cx - 40, 0.02, 0), F(ctx.cx + 40, 0.02, 0), F(ctx.cx + 40, 0.98, 0), F(ctx.cx - 40, 0.98, 0)], { fill: '#a33a3a' }) + '</g>';
    var brand = ['#1f55e6', '#ff8a1f', '#1fa855', '#e0b400'];
    [[x0 + 16, 0.62], [x0 + W - 176, 0.62], [x0 + 16, 0.2], [x0 + W - 176, 0.2]].forEach(function (b, i) {
      var bw = 160, bd = 0.24, col = brand[i];
      var s = boxFaces(F, b[0], b[1] + bd - 0.02, bw, 0.02, 90, '#eef1f5') + boxFaces(F, b[0], b[1], 6, bd - 0.02, 90, '#e2e7ed') +
        boxFaces(F, b[0], b[1] + bd - 0.02, bw, 0.02, 20, col).replace(/<polygon points="([^"]+)"/g, function (all, p) {
          return '<polygon points="' + p.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - 90); }).join(' ') + '"';
        }) +
        boxFaces(F, b[0] + 50, b[1] + 0.02, 60, 0.05, 34, col) + boxFaces(F, b[0] + 50, b[1] + 0.02, 60, 0.05, 4, '#f2f4f6').replace(/<polygon points="([^"]+)"/g, function (all, p) {
          return '<polygon points="' + p.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - 34); }).join(' ') + '"';
        });
      var scr = F(b[0] + 30, b[1] + bd - 0.02, 70);
      s += '<rect x="' + f(scr[0]) + '" y="' + f(scr[1]) + '" width="60" height="34" fill="#0f141b"/><rect x="' + f(scr[0] + 3) + '" y="' + f(scr[1] + 3) + '" width="54" height="28" fill="' + col + '" opacity=".7"/>';
      items.push({ t: b[1], x: b[0], s: '<g class="rise" data-r="' + ctx.stag(ctx.sub(ctx.ph, 0.1, 0.65), n++, 4, 0.35) + '">' + s + '</g>' });
    });
    items.push({ t: 0.12, x: ctx.cx, s: '<g class="fd" data-r="' + range.apply(null, ctx.sub(ctx.ph, 0.7, 0.9)) + '">' + person(F, ctx.cx - 12, 0.12, '#3b7bff') + person(F, ctx.cx + 14, 0.5, '#1fa855') + '</g>' });
    // hanging banner
    var bn = ctx.sub(ctx.ph, 0.6, 0.85), bp = F(ctx.cx - 60, 0.08, ctx.H + 24);
    return out + sortItems(items) + '<g class="dropin" data-r="' + range(bn[0], bn[1]) + '">' + line(F(ctx.cx, 0.08, ctx.H + 110), add(bp, [60, 0]), { stroke: '#8792a2', 'stroke-width': 1.5 }) +
      '<rect x="' + f(bp[0]) + '" y="' + f(bp[1]) + '" width="120" height="30" fill="#1f55e6"/><text x="' + f(bp[0] + 60) + '" y="' + f(bp[1] + 20) + '" text-anchor="middle" class="banner">EXPO</text></g>';
  }

  /* =========================================================
     Service scenes: cold rooms, solar, laser cutting, smart gates, prefab buildings
     ========================================================= */
  function obl(Dv, yG) { return function (x, t, h) { return [x + Dv[0] * t, yG - (h || 0) + Dv[1] * t]; }; }
  function lift(s, dy) {
    return s.replace(/points="([^"]+)"/g, function (all, p) {
      return 'points="' + p.split(' ').map(function (pt) { var xy = pt.split(','); return xy[0] + ',' + f(Number(xy[1]) - dy); }).join(' ') + '"';
    });
  }
  function G(cls, r, inner, extra) { return '<g class="' + cls + '" data-r="' + r + '"' + (extra || '') + '>' + inner + '</g>'; }
  function slideAttr(tx, ty) { return ' style="--tx:' + f(tx) + ';--ty:' + f(ty) + '"'; }
  function spread(a, b, i, n, len) {
    len = len || 0.4;
    var s = a + (b - a) * (1 - len) * (n > 1 ? i / (n - 1) : 0);
    return range(s, s + (b - a) * len);
  }
  function lbl(x, y, key, en, a) { return '<text' + attrs(Object.assign({ x: f(x), y: f(y), 'data-i18n': key }, a || {})) + '>' + en + '</text>'; }
  // a box with explicit face colours: front (t plane), top, side (x + w plane)
  function box3(F, x, t, w, dt, h, cf, ct, cs, stroke) {
    var st = stroke ? { stroke: stroke, 'stroke-width': 1 } : {};
    return poly([F(x + w, t, 0), F(x + w, t + dt, 0), F(x + w, t + dt, h), F(x + w, t, h)], Object.assign({ fill: cs }, st)) +
      poly([F(x, t, h), F(x + w, t, h), F(x + w, t + dt, h), F(x, t + dt, h)], Object.assign({ fill: ct }, st)) +
      poly([F(x, t, 0), F(x + w, t, 0), F(x + w, t, h), F(x, t, h)], Object.assign({ fill: cf }, st));
  }
  function flake(p, r) {
    var s = '';
    for (var a = 0; a < 3; a++) {
      var an = a * Math.PI / 3, dx = Math.cos(an) * r, dy = Math.sin(an) * r;
      s += line([p[0] - dx, p[1] - dy], [p[0] + dx, p[1] + dy], { stroke: '#e6f4ff', 'stroke-width': 1.6, 'stroke-linecap': 'round' });
    }
    return s;
  }
  function hud(x, y, key, en, count, suffix, r, start) {
    return G('fd', r, '<rect x="' + x + '" y="' + y + '" width="250" height="104" rx="4" fill="#0b0f15" fill-opacity=".85" stroke="#3b7bff" stroke-opacity=".6"/>' +
      '<rect x="' + x + '" y="' + y + '" width="4" height="104" fill="#3b7bff"/>' +
      lbl(x + 22, y + 32, key, en, { class: 'svg-label' }) +
      '<text class="hud-num" x="' + (x + 22) + '" y="' + (y + 82) + '" data-r="' + count + '" data-count="' + start + '" data-suffix="' + suffix + '">' + start.split(' ')[0] + suffix + '</text>');
  }
  function shadowEl(id, cx, cy, rx, ry, r) {
    return '<ellipse class="fd" data-r="' + r + '" cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(rx) + '" ry="' + f(ry) + '" fill="url(#' + id + ')"/>';
  }
  function shadowDef(id) {
    return '<radialGradient id="' + id + '"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>';
  }

  /* ---------- Cold room: floor → panel walls → roof & door → refrigeration → cooling ---------- */
  function coldScene(uid) {
    var F = obl([300, -100], 600), x0 = 270, W = 420, H = 230, th = 14, dth = 0.045, h0 = 16, o = [];
    var pw = W / 6, dtl = (1 - dth) / 5;
    function sp(x, t, w, dt, h, base) { return lift(box3(F, x, t, w, dt, h, '#eef1f4', '#f2c230', '#b9c2cd', '#c3cbd5'), base); }
    o.push('<defs>' + shadowDef(uid + 'sh') +
      '<linearGradient id="' + uid + 'mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe6ff" stop-opacity=".55"/><stop offset="1" stop-color="#bfe6ff" stop-opacity=".1"/></linearGradient></defs>');
    o.push(shadowEl(uid + 'sh', x0 + W / 2 + 150, 590, 420, 80, range(0.3, 0.6)));
    o.push(G('rise', range(0, 0.1), box3(F, x0 - 12, -0.04, W + 24, 1.08, h0, '#9aa6b6', '#c9d0d9', '#7d899b')));

    // Sandwich panel cross-section callout
    var F2 = obl([60, -40], 190), call = '';
    call += lift(box3(F2, 840, 0, 130, 1, 6, '#aeb7c3', '#dfe4ea', '#8792a2'), 0) +
      lift(box3(F2, 840, 0, 130, 1, 30, '#f2c230', '#f7d25a', '#d8a91c'), 14) +
      lift(box3(F2, 840, 0, 130, 1, 6, '#aeb7c3', '#e8ecf0', '#8792a2'), 52);
    call += line([1034, 128], [1062, 128], { stroke: '#7aa6ff', 'stroke-width': 1 }) + lbl(1068, 133, 'sa2.skin', 'Steel skin', { class: 'svg-label sm' });
    call += line([1034, 162], [1062, 168], { stroke: '#7aa6ff', 'stroke-width': 1 }) + lbl(1068, 173, 'sa2.core', 'PU foam core', { class: 'svg-label sm' });
    o.push(G('fd', range(0.13, 0.19), G('fo', range(0.55, 0.6), call)));

    // back wall, left wall
    for (var i = 0; i < 6; i++) o.push(G('rise', spread(0.12, 0.2, i, 6), sp(x0 + i * pw, 1 - dth, pw, dth, H, h0)));
    for (var j = 4; j >= 0; j--) o.push(G('rise', spread(0.18, 0.26, 4 - j, 5), sp(x0, j * dtl, th, dtl, H, h0)));

    // evaporator on the back wall (seen once the front is cut away)
    var ev = lift(box3(F, x0 + W / 2 - 80, 1 - dth - 0.1, 160, 0.1, 44, '#e9edf1', '#f7f9fb', '#c9d0d9', '#aeb7c3'), h0 + H - 70);
    [-40, 40].forEach(function (d) {
      var c = F(x0 + W / 2 + d, 1 - dth - 0.1, h0 + H - 48);
      ev += '<circle cx="' + f(c[0]) + '" cy="' + f(c[1]) + '" r="14" fill="#2a3342"/><circle cx="' + f(c[0]) + '" cy="' + f(c[1]) + '" r="4" fill="#8792a2"/>';
    });
    o.push(G('fd', range(0.6, 0.66), ev));

    // shelving and crates along the left wall, pallets in the middle
    var crates = ['#ff8a1f', '#d9463b', '#4f9a4a', '#e0b400'], shelves = [];
    for (var s = 3; s >= 0; s--) {
      var t = 0.12 + s * 0.2, sh = '';
      [0, 58, 116].forEach(function (lv, li) {
        sh += lift(box3(F, x0 + th + 4, t, 80, 0.17, 4, '#8792a2', '#aeb7c3', '#6e7a8c'), h0 + lv + 26);
        sh += lift(box3(F, x0 + th + 12, t + 0.02, 30, 0.12, 24, crates[(s + li) % 4], mix(crates[(s + li) % 4], '#ffffff', 0.25), mix(crates[(s + li) % 4], '#000000', 0.25)), h0 + lv + 30);
        sh += lift(box3(F, x0 + th + 48, t + 0.02, 30, 0.12, 24, crates[(s + li + 1) % 4], mix(crates[(s + li + 1) % 4], '#ffffff', 0.25), mix(crates[(s + li + 1) % 4], '#000000', 0.25)), h0 + lv + 30);
      });
      sh += line(F(x0 + th + 4, t, h0), F(x0 + th + 4, t, h0 + 150), { stroke: '#56627a', 'stroke-width': 3 }) + line(F(x0 + th + 84, t, h0), F(x0 + th + 84, t, h0 + 150), { stroke: '#56627a', 'stroke-width': 3 });
      shelves.push(G('rise', spread(0.76, 0.88, 3 - s, 4), sh));
    }
    o.push(shelves.join(''));
    [[x0 + 200, 0.55], [x0 + 290, 0.55], [x0 + 200, 0.3]].forEach(function (p, n) {
      var st = lift(box3(F, p[0], p[1], 70, 0.16, 8, '#b98a4f', '#d2a767', '#8f6a3c'), h0);
      for (var k = 0; k < 3; k++) st += lift(box3(F, p[0] + 4, p[1] + 0.01, 62, 0.14, 26, crates[(n + k) % 4], mix(crates[(n + k) % 4], '#ffffff', 0.25), mix(crates[(n + k) % 4], '#000000', 0.25), 'rgba(0,0,0,.25)'), h0 + 8 + k * 28);
      o.push(G('rise', spread(0.8, 0.9, n, 3), st));
    });

    // right wall, roof
    for (j = 4; j >= 0; j--) o.push(G('rise', spread(0.24, 0.34, 4 - j, 5), sp(x0 + W - th, j * dtl, th, dtl, H, h0)));
    for (i = 0; i < 6; i++) o.push(G('dropin', spread(0.36, 0.46, i, 6), lift(box3(F, x0 + i * pw, 0, pw, 1, th, '#f2c230', '#eef1f4', '#d8a91c', '#c3cbd5'), h0 + H)));

    // condensing unit outside, copper pipes into the wall
    var cu = box3(F, x0 + W + 50, 0.28, 110, 0.26, 100, '#e5e8ec', '#f2f4f6', '#b3bcc7', '#aeb7c3');
    var fc = F(x0 + W + 105, 0.28, 52), blades = '';
    for (var b = 0; b < 3; b++) blades += '<ellipse cx="' + f(fc[0]) + '" cy="' + f(fc[1] - 15) + '" rx="7" ry="15" fill="#8792a2" transform="rotate(' + b * 120 + ' ' + f(fc[0]) + ' ' + f(fc[1]) + ')"/>';
    cu += '<circle cx="' + f(fc[0]) + '" cy="' + f(fc[1]) + '" r="36" fill="#1a212c"/>' +
      '<g class="spin" data-r="' + range(0.64, 1) + '">' + blades + '<circle cx="' + f(fc[0]) + '" cy="' + f(fc[1]) + '" r="6" fill="#cfd5dc"/></g>' +
      '<circle cx="' + f(fc[0]) + '" cy="' + f(fc[1]) + '" r="36" fill="none" stroke="#56627a" stroke-width="2"/>' +
      '<circle cx="' + f(fc[0]) + '" cy="' + f(fc[1]) + '" r="24" fill="none" stroke="#3a4659" stroke-width="1.5"/>';
    o.push(G('rise', range(0.58, 0.64), cu));
    [0.4, 0.47].forEach(function (t, n) {
      o.push(pline([F(x0 + W + 70 + n * 12, t - 0.12, 100), F(x0 + W + 70 + n * 12, t - 0.12, h0 + H - 40 - n * 10), F(x0 + W, t - 0.12, h0 + H - 40 - n * 10)],
        { class: 'dr', pathLength: 1, stroke: '#c87533', 'stroke-width': 4, 'data-r': spread(0.62, 0.7, n, 2) }));
    });

    // cold mist and frost inside
    o.push(poly([F(x0, 0, h0), F(x0 + W, 0, h0), F(x0 + W, 0, h0 + H), F(x0, 0, h0 + H)], { class: 'fd', fill: 'url(#' + uid + 'mist)', 'data-r': range(0.8, 0.95) }));
    for (var q = 0; q < 16; q++) {
      var px = x0 + 30 + ((q * 97) % (W - 90)), ph = 40 + ((q * 53) % (H - 60));
      o.push(G('fd', spread(0.82, 1, q, 16, 0.3), flake(F(px, 0.05, ph), 6 + (q % 3) * 2)));
    }

    // front wall with door, which fades for the cutaway
    var front = '';
    for (i = 0; i < 6; i++) front += G('rise', spread(0.44, 0.52, i, 6), sp(x0 + i * pw, 0, pw, dth, H, h0));
    var dx0 = x0 + 150, dy1 = 600 - h0, dy0 = dy1 - 190;
    front += G('rise', range(0.5, 0.56),
      '<rect x="' + (dx0 - 8) + '" y="' + (dy0 - 8) + '" width="136" height="198" fill="#8792a2"/>' +
      '<rect x="' + dx0 + '" y="' + dy0 + '" width="120" height="190" fill="#e5e8ec" stroke="#aeb7c3"/>' +
      '<rect x="' + (dx0 + 96) + '" y="' + (dy0 + 80) + '" width="10" height="44" rx="3" fill="#3a4659"/>' +
      '<rect x="' + (dx0 + 30) + '" y="' + (dy0 + 30) + '" width="60" height="60" rx="30" fill="#1f55e6"/>' + flake([dx0 + 60, dy0 + 60], 18));
    o.push(G('cutwrap', range(0.72, 0.8), front));

    o.push(hud(40, 70, 'sa2.temp', 'Room temperature', range(0.72, 1), ' °C', range(0.7, 0.74), '25 -18'));
    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  /* ---------- Solar: mounting → panels → inverter & batteries → wiring → power on ---------- */
  function solarScene(uid) {
    var F = obl([380, -126], 610), x0 = 180, W = 560, H = 150, o = [];
    o.push('<defs>' + shadowDef(uid + 'sh') +
      '<radialGradient id="' + uid + 'sun"><stop offset="0" stop-color="#ffe7a3" stop-opacity=".9"/><stop offset=".4" stop-color="#ffc861" stop-opacity=".35"/><stop offset="1" stop-color="#ffc861" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + uid + 'pv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#23467f"/><stop offset="1" stop-color="#132a52"/></linearGradient></defs>');

    // the sun rises behind the building
    var rays = '';
    for (var a = 0; a < 12; a++) {
      var an = a * Math.PI / 6;
      rays += line([130 + Math.cos(an) * 56, 130 + Math.sin(an) * 56], [130 + Math.cos(an) * 80, 130 + Math.sin(an) * 80], { stroke: '#ffd36b', 'stroke-width': 4, 'stroke-linecap': 'round' });
    }
    o.push(G('fd', range(0.72, 0.76), G('slidein', range(0.72, 0.9),
      '<circle cx="130" cy="130" r="150" fill="url(#' + uid + 'sun)"/><g class="rays">' + rays + '</g><circle cx="130" cy="130" r="42" fill="#ffd36b"/>', slideAttr(0, 200))));

    o.push(shadowEl(uid + 'sh', x0 + W / 2 + 190, 600, 470, 80, range(0, 0.05)));
    // factory building
    var bld = box3(F, x0, 0, W, 1, H, '#c9d0d9', '#7d899b', '#9aa6b6', '#aeb7c3') +
      poly([F(x0, 0, H), F(x0 + W, 0, H), F(x0 + W, 0, H + 8), F(x0, 0, H + 8)], { fill: '#aeb7c3' }) +
      poly([F(x0 + W, 0, H), F(x0 + W, 1, H), F(x0 + W, 1, H + 8), F(x0 + W, 0, H + 8)], { fill: '#8792a2' });
    var lights = '';
    for (var i = 0; i < 5; i++) {
      var wx = x0 + 30 + i * 100;
      bld += '<rect x="' + wx + '" y="' + (610 - 110) + '" width="64" height="34" fill="#2a3342" stroke="#8792a2"/>';
      lights += '<rect x="' + (wx + 2) + '" y="' + (610 - 108) + '" width="60" height="30" fill="#ffd98a" opacity=".85"/>';
    }
    bld += '<rect x="' + (x0 + W - 120) + '" y="' + (610 - 70) + '" width="90" height="70" fill="#56627a"/>';
    o.push(G('fd', range(0, 0.04), bld));
    o.push(G('fd', range(0.82, 0.92), lights));

    // rows of racks and panels, back row first
    var rows = [3, 2, 1, 0], pw = (W - 52 - 30) / 6;
    rows.forEach(function (r) {
      var tr = 0.1 + r * 0.21, rails = '';
      for (var x = x0 + 30; x <= x0 + W - 30; x += 88) {
        rails += line(F(x, tr, H), F(x, tr, H + 10), { stroke: '#8792a2', 'stroke-width': 2 }) +
          line(F(x, tr + 0.13, H), F(x, tr + 0.13, H + 48), { stroke: '#8792a2', 'stroke-width': 2 }) +
          line(F(x, tr, H), F(x, tr + 0.13, H + 48), { stroke: '#6e7a8c', 'stroke-width': 1.2 });
      }
      rails += line(F(x0 + 22, tr, H + 10), F(x0 + W - 22, tr, H + 10), { stroke: '#aeb7c3', 'stroke-width': 2.5 }) +
        line(F(x0 + 22, tr + 0.13, H + 48), F(x0 + W - 22, tr + 0.13, H + 48), { stroke: '#aeb7c3', 'stroke-width': 2.5 });
      o.push(G('fd', spread(0.02, 0.2, 3 - r, 4), rails));
      for (var k = 0; k < 6; k++) {
        var px = x0 + 26 + k * (pw + 6), A = F(px, tr, H + 12), B = F(px + pw, tr, H + 12), C = F(px + pw, tr + 0.13, H + 50), D = F(px, tr + 0.13, H + 50);
        var cells = '';
        for (var c = 1; c < 4; c++) cells += line(lerp(A, B, c / 4), lerp(D, C, c / 4), { stroke: '#5d86c7', 'stroke-width': 0.8 });
        cells += line(lerp(A, D, 0.5), lerp(B, C, 0.5), { stroke: '#5d86c7', 'stroke-width': 0.8 });
        o.push(G('dropin', spread(0.2, 0.5, (3 - r) * 6 + k, 24, 0.12),
          poly([A, B, C, D], { fill: 'url(#' + uid + 'pv)', stroke: '#dfe4ea', 'stroke-width': 1.5 }) + cells +
          poly([lerp(A, D, 0.1), lerp(A, B, 0.45), lerp(A, B, 0.7), lerp(A, D, 0.9)], { class: 'fd', fill: '#ffffff', opacity: 0.22, 'data-r': range(0.8, 0.9) })));
      }
    });

    // inverters on the side wall, battery cabinet on the ground
    var inv = '';
    [0.16, 0.3].forEach(function (t) {
      inv += lift(box3(F, x0 + W, t, 14, 0.09, 60, '#f2f4f6', '#ffffff', '#cfd5dc', '#aeb7c3'), 44);
      var sc = F(x0 + W + 14, t + 0.02, 90);
      inv += poly([sc, F(x0 + W + 14, t + 0.07, 90), F(x0 + W + 14, t + 0.07, 76), F(x0 + W + 14, t + 0.02, 76)], { fill: '#1f55e6' });
    });
    var bat = box3(F, x0 + W + 60, 0.44, 70, 0.2, 100, '#e5e8ec', '#f2f4f6', '#b3bcc7', '#aeb7c3'), leds = '';
    for (var l = 0; l < 4; l++) leds += '<rect x="' + f(F(x0 + W + 72, 0.44, 0)[0]) + '" y="' + f(F(x0 + W + 72, 0.44, 80 - l * 16)[1]) + '" width="46" height="8" rx="2" fill="#1fa855"/>';
    o.push(G('rise', range(0.5, 0.56), inv));
    o.push(G('rise', range(0.54, 0.62), bat + G('fd', range(0.84, 0.94), leds)));

    // cabling, then current flowing through it
    var cables = [
      [F(x0 + W - 12, 0.2, H + 12), F(x0 + W + 8, 0.2, H + 4), F(x0 + W + 8, 0.2, 104)],
      [F(x0 + W + 8, 0.33, 44), F(x0 + W + 8, 0.33, 20), F(x0 + W + 60, 0.5, 20)],
      [F(x0 + W + 8, 0.2, 44), F(x0 + W + 8, 0.2, 28), F(x0 + W, 0.25, 28)]
    ];
    cables.forEach(function (c, n) {
      o.push(pline(c, { class: 'dr', pathLength: 1, stroke: '#1a212c', 'stroke-width': 4, 'data-r': spread(0.62, 0.72, n, 3) }));
      o.push(pline(c, { class: 'flow', stroke: '#ffd36b', 'stroke-width': 3, 'data-r': range(0.78, 0.86) }));
    });

    o.push(hud(900, 60, 'sa3.out', 'Solar output', range(0.75, 1), ' kW', range(0.72, 0.76), '0 250'));
    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  /* ---------- Laser cutting: load sheet → CAD → cut → parts released → stacked ---------- */
  function laserScene(uid) {
    var Dv = [300, -110], F = obl(Dv, 600), x0 = 200, W = 640, bedH = 110, o = [];
    var su = x0 + 70, PX = 500, PY = 0.8 * Math.hypot(Dv[0], Dv[1]);
    var S = function (X, Y) { return F(su + X, 0.1 + (Y / PY) * 0.8, bedH + 6); };
    var tOf = function (Y) { return 0.1 + (Y / PY) * 0.8; };

    // contours in sheet millimetres-ish (X across, Y depth)
    function circle(cx, cy, r, n) { var p = []; for (var i = 0; i <= n; i++) { var a = i / n * Math.PI * 2; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; }
    function gear(cx, cy) {
      var p = [];
      for (var i = 0; i < 12; i++) {
        [[0, 76], [7, 92], [16, 92], [23, 76]].forEach(function (k) {
          var a = (i * 30 + k[0]) * Math.PI / 180;
          p.push([cx + k[1] * Math.cos(a), cy + k[1] * Math.sin(a)]);
        });
      }
      p.push(p[0]);
      return p;
    }
    function rrect(x0r, y0r, x1r, y1r, r) {
      var p = [], cs = [[x1r - r, y0r + r, -90], [x1r - r, y1r - r, 0], [x0r + r, y1r - r, 90], [x0r + r, y0r + r, 180]];
      cs.forEach(function (c) { for (var i = 0; i <= 6; i++) { var a = (c[2] + i * 15) * Math.PI / 180; p.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } });
      p.push(p[0]);
      return p;
    }
    var contours = [circle(150, 128, 26, 24), gear(150, 128), circle(370, 70, 15, 20), circle(370, 186, 15, 20), rrect(295, 28, 445, 228, 22)];

    // head path with rapids between contours, resampled evenly
    var raw = [], home = [20, 10];
    raw.push({ p: home, w: 0 });
    contours.forEach(function (c) { raw.push({ p: c[0], w: 0.35 }); c.slice(1).forEach(function (q) { raw.push({ p: q, w: 1 }); }); });
    raw.push({ p: home, w: 0.35 });
    var cum = [0];
    for (var i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].p[0] - raw[i - 1].p[0], raw[i].p[1] - raw[i - 1].p[1]) * raw[i].w);
    var total = cum[cum.length - 1], N = 320, samples = [], seg = 1;
    for (i = 0; i < N; i++) {
      var s = total * i / (N - 1);
      while (seg < cum.length - 1 && cum[seg] < s) seg++;
      var a0 = cum[seg - 1], a1 = cum[seg], fr = a1 > a0 ? (s - a0) / (a1 - a0) : 0;
      samples.push(lerp(raw[seg - 1].p, raw[seg].p, Math.min(1, Math.max(0, fr))));
    }
    var CUT = [0.28, 0.76];
    var idx = 1, cRanges = contours.map(function (c) {
      var start = cum[idx]; idx += c.length - 1; var end = cum[idx]; idx += 1;
      return [CUT[0] + (CUT[1] - CUT[0]) * start / total, CUT[0] + (CUT[1] - CUT[0]) * end / total];
    });

    o.push('<defs>' + shadowDef(uid + 'sh') + '</defs>');
    o.push(shadowEl(uid + 'sh', x0 + W / 2 + 150, 600, 470, 70, range(0, 0.03)));
    // machine bed
    var base = box3(F, x0, 0, W, 1, bedH, '#2a3342', '#3a4659', '#1f2733', '#1a212c') +
      line(F(x0, 0, bedH - 10), F(x0 + W, 0, bedH - 10), { stroke: '#1f55e6', 'stroke-width': 4 }) +
      '<text x="' + (x0 + 30) + '" y="' + (600 - 42) + '" class="svg-label mach">ZAIN STEEL · FIBER LASER</text>';
    for (var x = x0 + 40; x <= x0 + W - 40; x += 24) base += line(F(x, 0.05, bedH + 1), F(x, 0.95, bedH + 1), { stroke: '#56627a', 'stroke-width': 2 });
    base += lift(box3(F, x0 + 6, 0, 22, 1, 16, '#56627a', '#6e7a8c', '#3a4659'), bedH) + lift(box3(F, x0 + W - 28, 0, 22, 1, 16, '#56627a', '#6e7a8c', '#3a4659'), bedH);
    o.push(G('fd', range(0, 0.03), base));

    // steel sheet slides in
    o.push(G('slidein', range(0, 0.12), lift(box3(F, su, 0.1, PX, 0.8, 4, '#aab4c0', '#cdd4dc', '#8792a2', '#8792a2'), bedH + 2), slideAttr(-760, 0)));
    // CAD program shown on the sheet
    var cad = contours.map(function (c) { return pline(c.map(function (p) { return S(p[0], p[1]); }), { class: 'cad' }); }).join('');
    o.push(G('fd', range(0.14, 0.24), G('fo', range(0.76, 0.82), cad)));
    // the cut: glowing trail that cools to a dark kerf
    contours.forEach(function (c, j) {
      var pts = c.map(function (p) { return S(p[0], p[1]); }), r = cRanges[j];
      o.push(pline(pts, { class: 'dr cutglow', pathLength: 1, 'data-r': range(r[0], r[1]) }));
      o.push(pline(pts, { class: 'dr kerf', pathLength: 1, 'data-r': range(r[0] + 0.012, r[1] + 0.012) }));
    });
    // openings left in the sheet once parts lift out
    function pathOf(list) { return list.map(function (c) { return 'M' + c.map(function (p) { var q = S(p[0], p[1]); return f(q[0]) + ' ' + f(q[1]); }).join(' L') + ' Z'; }).join(' '); }
    o.push('<path class="fd" data-r="' + range(0.8, 0.84) + '" d="' + pathOf([contours[1]]) + ' ' + pathOf([contours[4]]) + '" fill="#141a23" opacity=".85"/>');

    // control panel and operator
    var cp = box3(F, x0 + W + 40, -0.1, 60, 0.08, 160, '#3a4659', '#56627a', '#2a3342', '#1a212c');
    var scr = F(x0 + W + 48, -0.1, 150);
    cp += '<rect x="' + f(scr[0]) + '" y="' + f(scr[1]) + '" width="44" height="34" fill="#0f141b"/>' +
      G('fd', range(0.14, 0.2), '<rect x="' + f(scr[0] + 3) + '" y="' + f(scr[1] + 3) + '" width="38" height="28" fill="#1f55e6"/>' +
        '<circle cx="' + f(scr[0] + 14) + '" cy="' + f(scr[1] + 17) + '" r="7" fill="none" stroke="#bfe0ff" stroke-width="1.5"/><rect x="' + f(scr[0] + 25) + '" y="' + f(scr[1] + 8) + '" width="10" height="18" rx="2" fill="none" stroke="#bfe0ff" stroke-width="1.5"/>') +
      '<circle cx="' + f(scr[0] + 22) + '" cy="' + f(scr[1] + 60) + '" r="7" fill="#d9463b"/>';
    o.push(G('fd', range(0, 0.03), cp));
    o.push(G('fd', range(0.06, 0.12), person(F, x0 + W + 130, 0.12, '#ff8a1f')));
    // pallet in front of the machine
    o.push(G('fd', range(0.82, 0.86), box3(F, 500, -0.58, 210, 0.46, 16, '#b98a4f', '#d2a767', '#8f6a3c', '#7a5a33') + box3(F, 760, -0.58, 190, 0.46, 16, '#b98a4f', '#d2a767', '#8f6a3c', '#7a5a33')));

    // gantry + head follow the tool path
    var tv0 = tOf(samples[0][1]), P0 = S(samples[0][0], samples[0][1]);
    var gantryPts = samples.map(function (p) { return F(x0 - 18, tOf(p[1]), 0); });
    var headPts = samples.map(function (p) { return S(p[0], p[1]); });
    var gantry = lift(box3(F, x0 - 18, tv0, 18, 0.05, 90, '#1740c0', '#3b7bff', '#0f2f9a'), bedH) +
      lift(box3(F, x0 + W, tv0, 18, 0.05, 90, '#1740c0', '#3b7bff', '#0f2f9a'), bedH) +
      lift(box3(F, x0 - 18, tv0, W + 36, 0.05, 26, '#1f55e6', '#3b7bff', '#1740c0'), 190);
    o.push('<g data-r="' + range(CUT[0] - 0.02, CUT[1]) + '" data-follow="' + gantryPts.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ') + '">' + gantry + '</g>');
    var sparks = '';
    for (var k = 0; k < 8; k++) {
      var an = Math.PI * (0.1 + 0.8 * k / 7);
      sparks += line([P0[0] + Math.cos(an) * 4, P0[1] - Math.sin(an) * 2], [P0[0] + Math.cos(an) * (14 + (k % 3) * 6), P0[1] - Math.sin(an) * (6 + (k % 2) * 6)], { stroke: k % 2 ? '#ffd36b' : '#ff8a1f', 'stroke-width': 1.6, 'stroke-linecap': 'round' });
    }
    var head = '<rect x="' + f(P0[0] - 12) + '" y="' + f(P0[1] - 74) + '" width="24" height="50" rx="3" fill="#e5e8ec" stroke="#8792a2"/>' +
      '<rect x="' + f(P0[0] - 12) + '" y="' + f(P0[1] - 60) + '" width="24" height="6" fill="#1f55e6"/>' +
      poly([[P0[0] - 8, P0[1] - 24], [P0[0] + 8, P0[1] - 24], [P0[0] + 2, P0[1] - 7], [P0[0] - 2, P0[1] - 7]], { fill: '#8792a2' }) +
      G('fd', range(CUT[0], CUT[0] + 0.005), G('fo', range(CUT[1], CUT[1] + 0.005),
        line([P0[0], P0[1] - 7], P0, { stroke: '#bfe0ff', 'stroke-width': 3 }) + '<circle cx="' + f(P0[0]) + '" cy="' + f(P0[1]) + '" r="5" fill="#fff4d6"/>' + '<g class="sparks">' + sparks + '</g>'));
    o.push('<g data-r="' + range(CUT[0] - 0.02, CUT[1]) + '" data-follow="' + headPts.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ') + '">' + head + '</g>');

    // parts: lift, then move onto the pallet
    var gearPath = pathOf([contours[1], contours[0]]), brPath = pathOf([contours[4], contours[2], contours[3]]);
    [[gearPath, S(150, 128), F(605, -0.36, 18)], [brPath, S(370, 128), F(855, -0.36, 18)]].forEach(function (p, n) {
      o.push(G('fd', range(0.76, 0.78), G('slide', spread(0.86, 0.97, n, 2, 0.7),
        G('slide', range(0.78, 0.84), '<path d="' + p[0] + '" fill="#d5dbe2" fill-rule="evenodd" stroke="#8792a2" stroke-width="1.5"/>', slideAttr(0, -50)),
        slideAttr(p[2][0] - p[1][0], p[2][1] - p[1][1] + 50))));
    });

    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  /* ---------- Smart systems: fence → gate → motor & sensors → gate opens → roof opens ---------- */
  function smartScene(uid) {
    var o = [], gy = 610;
    o.push('<defs><radialGradient id="' + uid + 'lamp"><stop offset="0" stop-color="#fff3c9"/><stop offset=".4" stop-color="#ffd98a" stop-opacity=".5"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + uid + 'gnd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#141a23" stop-opacity="0"/><stop offset=".2" stop-color="#141a23"/><stop offset=".8" stop-color="#141a23"/><stop offset="1" stop-color="#141a23" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="' + uid + 'sunl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a3" stop-opacity=".5"/><stop offset="1" stop-color="#ffe7a3" stop-opacity="0"/></linearGradient></defs>');

    // ground, driveway, villa and pergola frame (already standing)
    var ctx = '<rect x="0" y="' + gy + '" width="1200" height="110" fill="url(#' + uid + 'gnd)"/>' +
      poly([[476, gy], [724, gy], [830, 720], [370, 720]], { fill: '#3a4659' });
    for (var p = 0; p < 5; p++) ctx += line([476 - p * 26, gy + p * 22], [724 + p * 26, gy + p * 22], { stroke: '#56627a', 'stroke-width': 1 });
    ctx += '<rect x="280" y="330" width="640" height="280" fill="#e8e2d6"/><rect x="280" y="330" width="130" height="280" fill="#b9ab93"/>' +
      '<rect x="360" y="235" width="440" height="95" fill="#f2eee6"/>' +
      '<rect x="330" y="222" width="510" height="16" fill="#2a3342"/><rect x="250" y="318" width="700" height="14" fill="#2a3342"/>';
    var glass = [[400, 252, 110, 60], [525, 252, 110, 60], [650, 252, 110, 60], [440, 352, 140, 90], [620, 352, 140, 90], [790, 352, 100, 90]], lit = '';
    glass.forEach(function (g) {
      ctx += '<rect x="' + g[0] + '" y="' + g[1] + '" width="' + g[2] + '" height="' + g[3] + '" fill="#2f4b6e" stroke="#1a212c" stroke-width="3"/>';
      lit += '<rect x="' + (g[0] + 2) + '" y="' + (g[1] + 2) + '" width="' + (g[2] - 4) + '" height="' + (g[3] - 4) + '" fill="#ffd98a" opacity=".8"/>';
    });
    ctx += '<circle cx="180" cy="400" r="70" fill="#2f5a3a"/><circle cx="235" cy="430" r="50" fill="#3f6b45"/>';
    ctx += '<rect x="950" y="362" width="12" height="248" fill="#2a3342"/><rect x="1090" y="362" width="12" height="248" fill="#2a3342"/>' +
      '<rect x="940" y="350" width="172" height="12" fill="#1a212c"/>' + poly([[940, 350], [1112, 350], [1162, 310], [990, 310]], { fill: 'none', stroke: '#1a212c', 'stroke-width': 4 });
    o.push(G('fd', range(0, 0.04), ctx));
    o.push(G('fd', range(0.84, 0.94), lit));

    // sunlight under the pergola once the roof opens
    o.push(poly([[945, 362], [1105, 362], [1150, 610], [960, 610]], { class: 'fd', fill: 'url(#' + uid + 'sunl)', 'data-r': range(0.88, 1) }));
    // retractable roof panels slide back and stack
    for (var i = 2; i >= 0; i--) {
      var d0 = i / 3, d1 = (i + 1) / 3, dx = 50, dy = -40;
      var pan = poly([[940 + dx * d0, 350 + dy * d0], [1112 + dx * d0, 350 + dy * d0], [1112 + dx * d1, 350 + dy * d1], [940 + dx * d1, 350 + dy * d1]], { fill: '#cfd5dc', stroke: '#8792a2' });
      for (var r = 1; r < 6; r++) pan += line([940 + r * 28.7 + dx * d0, 350 + dy * d0], [940 + r * 28.7 + dx * d1, 350 + dy * d1], { stroke: '#aeb7c3', 'stroke-width': 1 });
      var move = (2 - i) / 3;
      o.push(G('fd', range(0, 0.04), G('slide', spread(0.8, 0.96, 2 - i, 3, 0.6), pan, slideAttr(dx * move, dy * move))));
    }

    // fence posts and decorative panels
    var posts = [100, 170, 240, 310, 380, 820, 890, 960, 1030, 1100];
    posts.forEach(function (x, n) {
      o.push(G('growy', spread(0, 0.14, n, posts.length, 0.3),
        '<rect x="' + (x - 7) + '" y="440" width="14" height="' + (gy - 440) + '" fill="#1a212c"/><rect x="' + (x - 10) + '" y="434" width="20" height="6" fill="#c9a24a"/><circle cx="' + x + '" cy="428" r="5" fill="#c9a24a"/>'));
    });
    var spans = [[100, 170], [170, 240], [240, 310], [310, 380], [380, 444], [756, 820], [820, 890], [890, 960], [960, 1030], [1030, 1100]];
    spans.forEach(function (sp, n) {
      var s = '<rect x="' + (sp[0] + 7) + '" y="458" width="' + (sp[1] - sp[0] - 14) + '" height="6" fill="#2a3342"/><rect x="' + (sp[0] + 7) + '" y="592" width="' + (sp[1] - sp[0] - 14) + '" height="6" fill="#2a3342"/>';
      var bi = 0;
      for (var x = sp[0] + 14; x < sp[1] - 8; x += 11, bi++) {
        s += line([x, 452], [x, 596], { stroke: '#2a3342', 'stroke-width': 3 }) + poly([[x - 3, 454], [x + 3, 454], [x, 446]], { fill: '#c9a24a' });
        if (bi % 2) s += '<circle cx="' + (x + 5.5) + '" cy="530" r="5" fill="none" stroke="#c9a24a" stroke-width="2"/>';
      }
      o.push(G('rise', spread(0.1, 0.3, n, spans.length, 0.3), s));
    });

    // car drives in once the gate is open (drawn before the gate so the gate slides over it early on)
    var car = '<rect x="510" y="640" width="180" height="62" rx="16" fill="#0f141b"/>' +
      poly([[540, 642], [660, 642], [645, 600], [555, 600]], { fill: '#2a3342' }) + poly([[553, 636], [647, 636], [636, 608], [564, 608]], { fill: '#56627a' }) +
      '<rect x="518" y="656" width="34" height="10" rx="3" fill="#d9463b"/><rect x="648" y="656" width="34" height="10" rx="3" fill="#d9463b"/>' +
      '<rect x="575" y="672" width="50" height="14" fill="#f2f4f6"/><rect x="520" y="700" width="30" height="12" fill="#0b0f15"/><rect x="650" y="700" width="30" height="12" fill="#0b0f15"/>';
    o.push(G('fd', range(0.7, 0.72), G('slide', range(0.7, 0.9), G('shrink', range(0.7, 0.9), car), slideAttr(0, -98))));

    // gate pillars with lamps
    [[444, 476], [724, 756]].forEach(function (pl) {
      o.push(G('rise', range(0, 0.1), '<rect x="' + pl[0] + '" y="380" width="32" height="' + (gy - 380) + '" fill="#b9ab93" stroke="#8f846f"/><rect x="' + (pl[0] - 4) + '" y="372" width="40" height="10" fill="#8f846f"/>' +
        '<rect x="' + (pl[0] + 8) + '" y="348" width="16" height="24" fill="#1a212c"/>'));
      o.push('<circle class="fd" data-r="' + range(0.84, 0.94) + '" cx="' + (pl[0] + 16) + '" cy="356" r="40" fill="url(#' + uid + 'lamp)"/>');
    });

    // sensors, keypad, motor (appear before the gate opens)
    var dev = '<rect x="400" y="572" width="40" height="38" rx="3" fill="#3a4659" stroke="#1a212c"/><circle cx="430" cy="582" r="3" fill="#1fa855"/>' +
      '<rect x="476" y="578" width="8" height="12" fill="#1a212c"/><rect x="716" y="578" width="8" height="12" fill="#1a212c"/>' +
      '<rect x="732" y="468" width="16" height="26" rx="2" fill="#1a212c"/>';
    for (var kx = 0; kx < 2; kx++) for (var ky = 0; ky < 3; ky++) dev += '<rect x="' + (735 + kx * 6) + '" y="' + (472 + ky * 7) + '" width="4" height="4" fill="#7aa6ff"/>';
    o.push(G('rise', spread(0.45, 0.58, 0, 2), dev));
    o.push(G('fd', range(0.5, 0.56), G('fo', range(0.6, 0.62), line([484, 584], [716, 584], { stroke: '#ff3b3b', 'stroke-width': 2, 'stroke-dasharray': '5 5' }))));
    o.push(G('fd', range(0.58, 0.6), G('fo', range(0.78, 0.8), '<circle class="blink" cx="460" cy="342" r="7" fill="#ff8a1f"/>')));

    // the decorative gate: arched top, bars with gold spears, medallion; slides left to open
    var archY = function (x) { return 420 - 30 * Math.sin(Math.PI * (x - 476) / 248); };
    var gate = '<rect x="476" y="590" width="248" height="12" fill="#1a212c"/><rect x="476" y="516" width="248" height="6" fill="#1a212c"/>';
    for (var x = 482; x <= 718; x += 12) {
      gate += line([x, 596], [x, archY(x) + 4], { stroke: '#2a3342', 'stroke-width': 3 }) + poly([[x - 3.5, archY(x) + 2], [x + 3.5, archY(x) + 2], [x, archY(x) - 9]], { fill: '#c9a24a' });
    }
    var arch = [];
    for (x = 476; x <= 724; x += 8) arch.push([x, archY(x) + 4]);
    gate += pline(arch, { stroke: '#1a212c', 'stroke-width': 6 }) + line([476, 424], [476, 602], { stroke: '#1a212c', 'stroke-width': 6 }) + line([724, 424], [724, 602], { stroke: '#1a212c', 'stroke-width': 6 });
    for (x = 494; x < 710; x += 24) gate += '<circle cx="' + x + '" cy="556" r="7" fill="none" stroke="#c9a24a" stroke-width="2"/>';
    gate += '<circle cx="600" cy="470" r="30" fill="#1a212c" stroke="#c9a24a" stroke-width="4"/><circle cx="600" cy="470" r="18" fill="none" stroke="#c9a24a" stroke-width="2"/>' +
      line([583, 453], [617, 487], { stroke: '#c9a24a', 'stroke-width': 2 }) + line([617, 453], [583, 487], { stroke: '#c9a24a', 'stroke-width': 2 }) +
      '<circle cx="492" cy="606" r="5" fill="#56627a"/><circle cx="708" cy="606" r="5" fill="#56627a"/>';
    o.push(G('rise', range(0.3, 0.44), G('slide', range(0.6, 0.78), gate, slideAttr(-262, 0))));
    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  /* ---------- How we build a prefab: base → frame → insulated panels → roof → windows & finishing ---------- */
  function prefabBuildScene(uid) {
    var F = obl([300, -100], 600), x0 = 320, W = 440, H = 150, base = 22, T = base + H + 80, o = [];
    var hTop = function (t) { return base + H + 80 * (1 - Math.abs(t - 0.5) / 0.5); };
    o.push('<defs>' + shadowDef(uid + 'sh') + '</defs>');
    o.push(shadowEl(uid + 'sh', x0 + W / 2 + 150, 600, 380, 70, range(0.34, 0.6)));

    // piers and steel base frame
    var piers = [];
    [x0, x0 + W / 2 - 7, x0 + W - 14].forEach(function (x) { [0, 0.47, 0.95].forEach(function (t) { piers.push(box3(F, x, t, 14, 0.05, base, '#8792a2', '#aeb7c3', '#6e7a8c')); }); });
    piers.forEach(function (p, n) { o.push(G('fd', spread(0, 0.06, n, piers.length, 0.4), p)); });
    var bf = [pline([F(x0, 0, base), F(x0 + W, 0, base), F(x0 + W, 1, base), F(x0, 1, base), F(x0, 0, base)], { class: 'dr stud', pathLength: 1, 'data-r': range(0.03, 0.1) })];
    for (var x = x0 + 55; x < x0 + W; x += 55) bf.push(line(F(x, 0, base), F(x, 1, base), { class: 'dr stud thin', pathLength: 1, 'data-r': spread(0.06, 0.14, (x - x0) / 55, 8) }));
    o.push(bf.join(''));

    // steel frame: studs, ring beam, trusses, ridge
    var fr = [], n = 0;
    for (x = x0; x <= x0 + W + 0.1; x += W / 5) {
      fr.push([F(x, 1, base), F(x, 1, base + H)], [F(x, 0, base), F(x, 0, base + H)]);
    }
    for (var t = 0.25; t < 1; t += 0.25) fr.push([F(x0, t, base), F(x0, t, base + H)], [F(x0 + W, t, base), F(x0 + W, t, base + H)]);
    fr.forEach(function (m, j) { o.push(line(m[0], m[1], { class: 'dr stud', pathLength: 1, 'data-r': spread(0.14, 0.24, j, fr.length, 0.3) })); });
    o.push(pline([F(x0, 0, base + H), F(x0 + W, 0, base + H), F(x0 + W, 1, base + H), F(x0, 1, base + H), F(x0, 0, base + H)], { class: 'dr stud', pathLength: 1, 'data-r': range(0.22, 0.28) }));
    for (x = x0; x <= x0 + W + 0.1; x += W / 5) {
      o.push(pline([F(x, 0, base + H), F(x, 0.5, T), F(x, 1, base + H)], { class: 'dr stud', pathLength: 1, 'data-r': spread(0.26, 0.33, n++, 6, 0.4) }));
    }
    o.push(line(F(x0, 0.5, T), F(x0 + W, 0.5, T), { class: 'dr stud', pathLength: 1, 'data-r': range(0.31, 0.34) }));

    // insulated wall panels: front, then the gable side
    var nf = 8, fw = W / nf;
    for (var i = 0; i < nf; i++) {
      var a = x0 + i * fw;
      o.push(G('rise', spread(0.34, 0.46, i, nf, 0.3), poly([F(a, 0, base), F(a + fw, 0, base), F(a + fw, 0, base + H), F(a, 0, base + H)], { fill: '#f1eee7', stroke: '#d8d2c6' }) +
        line(F(a + fw / 2, 0, base), F(a + fw / 2, 0, base + H), { stroke: '#e2ddd2', 'stroke-width': 1 })));
    }
    for (i = 0; i < 6; i++) {
      var t0 = i / 6, t1 = (i + 1) / 6, xr = x0 + W, list = [F(xr, t0, base), F(xr, t1, base), F(xr, t1, hTop(t1))];
      if (t0 < 0.5 && t1 > 0.5) list.push(F(xr, 0.5, T));
      list.push(F(xr, t0, hTop(t0)));
      o.push(G('rise', spread(0.44, 0.55, i, 6, 0.3), poly(list, { fill: '#d9d4c9', stroke: '#c4beb1' })));
    }

    // roof: back slope, then front slope sheets, ridge cap and gutter
    o.push(G('dropin', range(0.55, 0.6), poly([F(x0 - 12, 0.5, T), F(x0 + W + 12, 0.5, T), F(x0 + W + 12, 1.05, base + H - 5), F(x0 - 12, 1.05, base + H - 5)], { fill: '#3a4659' })));
    var nr = 8, rw = (W + 24) / nr;
    for (i = 0; i < nr; i++) {
      var ra = x0 - 12 + i * rw;
      o.push(G('dropin', spread(0.57, 0.68, i, nr, 0.3), poly([F(ra, -0.05, base + H - 5), F(ra + rw, -0.05, base + H - 5), F(ra + rw, 0.5, T), F(ra, 0.5, T)], { fill: '#56627a', stroke: '#3a4659' }) +
        line(F(ra + rw / 2, -0.05, base + H - 5), F(ra + rw / 2, 0.5, T), { stroke: '#6e7a8c', 'stroke-width': 1.2 })));
    }
    o.push(G('fd', range(0.6, 0.66), poly([F(x0 + W + 12, 0.5, T), F(x0 + W + 12, -0.05, base + H - 5), F(x0 + W + 12, 0.5, T - 10)], { fill: '#3a4659' })));
    o.push(line(F(x0 - 12, 0.5, T + 2), F(x0 + W + 12, 0.5, T + 2), { class: 'dr trim', pathLength: 1, 'data-r': range(0.66, 0.7) }));
    o.push(line(F(x0 - 12, -0.05, base + H - 8), F(x0 + W + 12, -0.05, base + H - 8), { class: 'dr', pathLength: 1, stroke: '#aeb7c3', 'stroke-width': 5, 'data-r': range(0.66, 0.7) }));
    o.push(line(F(x0 + W + 8, -0.05, base + H - 8), F(x0 + W + 8, -0.05, 0), { class: 'dr', pathLength: 1, stroke: '#aeb7c3', 'stroke-width': 4, 'data-r': range(0.68, 0.72) }));

    // windows, door, steps, AC unit, lights, plants
    var fy = function (h) { return 600 - h; }, lit = '';
    [[x0 + 36, 110], [x0 + 300, 110]].forEach(function (w, k) {
      o.push(G('rise', spread(0.7, 0.8, k, 3), '<rect x="' + w[0] + '" y="' + fy(base + 118) + '" width="' + w[1] + '" height="72" fill="#f2f4f6"/>' +
        '<rect x="' + (w[0] + 6) + '" y="' + fy(base + 112) + '" width="' + (w[1] - 12) + '" height="60" fill="#6f98c8"/>' +
        line([w[0] + w[1] / 2, fy(base + 112)], [w[0] + w[1] / 2, fy(base + 52)], { stroke: '#f2f4f6', 'stroke-width': 4 })));
      lit += '<rect x="' + (w[0] + 6) + '" y="' + fy(base + 112) + '" width="' + (w[1] - 12) + '" height="60" fill="#ffd98a" opacity=".75"/>';
    });
    o.push(G('rise', range(0.74, 0.82), '<rect x="' + (x0 + 180) + '" y="' + fy(base + 124) + '" width="80" height="124" fill="#f2f4f6"/><rect x="' + (x0 + 186) + '" y="' + fy(base + 118) + '" width="68" height="118" fill="#8a5a3a"/>' +
      '<rect x="' + (x0 + 196) + '" y="' + fy(base + 104) + '" width="20" height="40" fill="#a06c46"/><rect x="' + (x0 + 224) + '" y="' + fy(base + 104) + '" width="20" height="40" fill="#a06c46"/>' +
      '<circle cx="' + (x0 + 244) + '" cy="' + fy(base + 58) + '" r="3.5" fill="#e0b400"/>'));
    var sw = [F(x0 + W, 0.2, base + 112), F(x0 + W, 0.46, base + 112), F(x0 + W, 0.46, base + 52), F(x0 + W, 0.2, base + 52)];
    o.push(G('rise', range(0.76, 0.84), poly(sw, { fill: '#6f98c8', stroke: '#f2f4f6', 'stroke-width': 5 }) + line(lerp(sw[0], sw[1], 0.5), lerp(sw[3], sw[2], 0.5), { stroke: '#f2f4f6', 'stroke-width': 3 })));
    lit += poly(sw, { fill: '#ffd98a', opacity: 0.7 });
    o.push(G('fd', range(0.8, 0.84), box3(F, x0 + 166, -0.16, 108, 0.16, base, '#8a5a3a', '#a87a52', '#6b4428') + lift(box3(F, x0 + 176, -0.24, 88, 0.08, base / 2, '#8a5a3a', '#a87a52', '#6b4428'), 0)));
    o.push(G('fd', range(0.82, 0.86), lift(box3(F, x0 + W, 0.66, 16, 0.14, 42, '#f2f4f6', '#ffffff', '#cfd5dc', '#aeb7c3'), base + 90)));
    o.push(G('fd', range(0.86, 0.94), lit));
    [[x0 + 140, -0.14], [x0 + 300, -0.14]].forEach(function (pp, k) {
      var c = F(pp[0], pp[1], 30);
      o.push(G('grow', spread(0.88, 0.97, k, 2), box3(F, pp[0] - 10, pp[1], 20, 0.05, 16, '#56627a', '#6e7a8c', '#3a4659') +
        '<circle cx="' + f(c[0] + 8) + '" cy="' + f(c[1]) + '" r="14" fill="#3f8f46"/><circle cx="' + f(c[0] + 2) + '" cy="' + f(c[1] - 8) + '" r="10" fill="#58a85c"/>'));
    });
    o.push(G('fd', range(0.9, 0.97), person(F, x0 + 90, -0.3, '#3b7bff')));
    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  /* ---------- Prefab buildings: stone blocks → two ready units arrive by truck → the crane sets each one on its blocks → ready ---------- */
  function prefabScene(uid) {
    var F = obl([200, -66], 640), D = 0.45, sb = 8, tTruck = -0.72, tSite = 0.26, zTruck = 50, zSite = 20, xTruck = 420, o = [];
    var frameS = { stroke: '#2f343b', 'stroke-width': 6, 'stroke-linecap': 'square' };
    function rect(p, w, h, a) { return '<rect' + attrs(Object.assign({ x: f(p[0]), y: f(p[1]), width: w, height: h }, a)) + '/>'; }

    // unit A: container office — steel frame, ribbed walls, flat roof, AC unit
    var A = { W: 240, H: 110 };
    A.draw = function (x0, base, t0) {
      var W = A.W, H = A.H, t1 = t0 + D, b = base + sb, top = b + H, xr = x0 + W, s = '';
      s += lift(box3(F, x0, t0, W, D, sb, '#2f343b', '#3a4048', '#23272d'), base);
      s += poly([F(xr, t0, b), F(xr, t1, b), F(xr, t1, top), F(xr, t0, top)], { fill: '#b4bbc4' });
      s += poly([F(x0, t0, top), F(xr, t0, top), F(xr, t1, top), F(x0, t1, top)], { fill: '#dfe3e8' });
      s += poly([F(x0, t0, b), F(xr, t0, b), F(xr, t0, top), F(x0, t0, top)], { fill: '#d3d8de' });
      for (var x = x0 + 8; x < xr - 3; x += 8) s += line(F(x, t0, b + 2), F(x, t0, top - 2), { stroke: (x - x0) % 16 ? '#bcc2ca' : '#eceef1', 'stroke-width': 2 });
      for (var t = t0 + 0.03; t < t1 - 0.01; t += 0.03) s += line(F(xr, t, b + 2), F(xr, t, top - 2), { stroke: '#9ea6b0', 'stroke-width': 1.6 });
      s += line(F(x0, t0, b), F(x0, t0, top), frameS) + line(F(xr, t0, b), F(xr, t0, top), frameS) + line(F(xr, t1, b), F(xr, t1, top), frameS);
      s += pline([F(x0, t0, top), F(xr, t0, top), F(xr, t1, top), F(x0, t1, top), F(x0, t0, top)], frameS) + pline([F(x0, t0, b), F(xr, t0, b), F(xr, t1, b)], frameS);
      var d = F(x0 + 36, t0, b + 90);
      s += rect([d[0] - 3, d[1] - 3], 42, 93, { fill: '#2f343b' }) + rect(d, 36, 90, { fill: '#454b54' }) + rect([d[0] + 12, d[1] + 12], 12, 9, { fill: '#e5484d' }) +
        '<circle cx="' + f(d[0] + 29) + '" cy="' + f(d[1] + 48) + '" r="2.5" fill="#cfd5dc"/>';
      var w = F(x0 + 120, t0, b + 86);
      s += rect([w[0] - 4, w[1] - 4], 84, 52, { fill: '#f2f4f6', stroke: '#aeb7c3' }) + rect(w, 76, 44, { fill: '#8fa9c4' }) + line([w[0] + 38, w[1]], [w[0] + 38, w[1] + 44], { stroke: '#f2f4f6', 'stroke-width': 3 });
      var ac = [F(xr, t0 + 0.24, top - 18), F(xr, t0 + 0.4, top - 18), F(xr, t0 + 0.4, top - 52), F(xr, t0 + 0.24, top - 52)], acc = lerp(ac[0], ac[2], 0.5);
      s += poly(ac, { fill: '#f2f4f6', stroke: '#aeb7c3' }) + '<ellipse cx="' + f(acc[0]) + '" cy="' + f(acc[1]) + '" rx="9" ry="12" fill="#cfd5dc" stroke="#8792a2"/>';
      return s;
    };
    A.lit = function (x0, base, t0) { return rect(F(x0 + 120, t0, base + sb + 86), 76, 44, { fill: '#ffd98a', opacity: 0.8 }); };
    A.top = function (base) { return base + sb + A.H; };

    // unit B: modular home — white panels with dark posts, black-framed windows, pitched white roof
    var B = { W: 260, H: 96, rise: 34 };
    B.draw = function (x0, base, t0) {
      var W = B.W, H = B.H, t1 = t0 + D, tm = t0 + D / 2, b = base + sb, eave = b + H, ridge = eave + B.rise, xr = x0 + W, s = '';
      s += lift(box3(F, x0, t0, W, D, sb, '#8792a2', '#aeb7c3', '#6e7a8c'), base);
      s += poly([F(x0 - 10, tm, ridge), F(xr + 10, tm, ridge), F(xr + 10, t1 + 0.05, eave - 3), F(x0 - 10, t1 + 0.05, eave - 3)], { fill: '#c9ced5' });
      s += poly([F(x0, t0, b), F(xr, t0, b), F(xr, t0, eave), F(x0, t0, eave)], { fill: '#eef0f2' });
      s += poly([F(xr, t0, b), F(xr, t1, b), F(xr, t1, eave), F(xr, tm, ridge), F(xr, t0, eave)], { fill: '#d6dade' });
      [0, 1, 2, 3, 4].forEach(function (i) { s += line(F(x0 + i * W / 4, t0, b), F(x0 + i * W / 4, t0, eave), { stroke: '#aeb7c3', 'stroke-width': i % 4 ? 2 : 5 }); });
      s += line(F(xr, t1, b), F(xr, t1, eave), { stroke: '#aeb7c3', 'stroke-width': 5 });
      var nr = 10, rw = (W + 20) / nr;
      for (var i = 0; i < nr; i++) {
        var ra = x0 - 10 + i * rw;
        s += poly([F(ra, t0 - 0.06, eave - 3), F(ra + rw, t0 - 0.06, eave - 3), F(ra + rw, tm, ridge), F(ra, tm, ridge)], { fill: '#f7f8f9', stroke: '#dfe3e8' });
        for (var r = 1; r < 4; r++) s += line(F(ra + r * rw / 4, t0 - 0.06, eave - 3), F(ra + r * rw / 4, tm, ridge), { stroke: '#e3e6ea', 'stroke-width': 1 });
      }
      s += pline([F(xr + 10, t0 - 0.06, eave - 3), F(xr + 10, tm, ridge), F(xr + 10, t1 + 0.05, eave - 3)], { stroke: '#aeb7c3', 'stroke-width': 4 });
      s += line(F(x0 - 10, t0 - 0.06, eave - 5), F(xr + 10, t0 - 0.06, eave - 5), { stroke: '#cfd5dc', 'stroke-width': 4 });
      [[x0 + 22, 50], [x0 + 186, 50]].forEach(function (wn) {
        var p = F(wn[0], t0, b + 76);
        s += rect([p[0] - 3, p[1] - 3], wn[1] + 6, 46, { fill: '#1a212c' }) + rect(p, wn[1], 40, { fill: '#3a4659' });
        for (var k = 1; k < 5; k++) s += line([p[0] + k * wn[1] / 5, p[1]], [p[0] + k * wn[1] / 5, p[1] + 40], { stroke: '#1a212c', 'stroke-width': 1.5 });
      });
      var d = F(x0 + 112, t0, b + 84);
      s += rect([d[0] - 3, d[1] - 3], 42, 87, { fill: '#1a212c' }) + rect(d, 36, 84, { fill: '#2f343b' }) + rect([d[0] + 6, d[1] + 8], 24, 34, { fill: '#56627a' });
      var sw = [F(xr, t0 + 0.12, b + 76), F(xr, t0 + 0.3, b + 76), F(xr, t0 + 0.3, b + 36), F(xr, t0 + 0.12, b + 36)];
      s += poly(sw, { fill: '#3a4659', stroke: '#1a212c', 'stroke-width': 3 });
      return s;
    };
    B.lit = function (x0, base, t0) {
      var s = '';
      [[x0 + 22, 50], [x0 + 186, 50]].forEach(function (wn) { s += rect(F(wn[0], t0, base + sb + 76), wn[1], 40, { fill: '#ffd98a', opacity: 0.8 }); });
      var xr = x0 + B.W, b = base + sb;
      return s + poly([F(xr, t0 + 0.12, b + 76), F(xr, t0 + 0.3, b + 76), F(xr, t0 + 0.3, b + 36), F(xr, t0 + 0.12, b + 36)], { fill: '#ffd98a', opacity: 0.75 });
    };
    B.top = function (base) { return base + sb + B.H + B.rise; };

    // where each unit ends up
    A.site = 720; B.site = 90;
    var hookAt = function (U, x0, base, t0) { return F(x0 + U.W / 2, t0 + D / 2, U.top(base) + 44); };
    var SA = hookAt(A, xTruck, zTruck, tTruck), EA = hookAt(A, A.site, zSite, tSite);
    var SB = hookAt(B, xTruck, zTruck, tTruck), EB = hookAt(B, B.site, zSite, tSite);
    var lifted = Math.min(SA[1], SB[1]) - 110, jibY = lifted - 40, park = [SA[0], jibY + 34];

    // one hook journey for both units; each unit rides the hook between its lift and set-down
    var P = [
      [0.06, park, SA], [0.02, SA, SA], [0.05, SA, [SA[0], lifted]], [0.08, [SA[0], lifted], [EA[0], lifted]], [0.05, [EA[0], lifted], EA], [0.02, EA, EA], [0.04, EA, [EA[0], jibY + 34]],
      [0.06, [EA[0], jibY + 34], [SB[0], jibY + 34]], [0.05, [SB[0], jibY + 34], SB], [0.02, SB, SB], [0.05, SB, [SB[0], lifted]], [0.08, [SB[0], lifted], [EB[0], lifted]], [0.05, [EB[0], lifted], EB], [0.02, EB, EB], [0.04, EB, [EB[0], jibY + 34]]
    ];
    var fr0 = 0.18, total = P.reduce(function (s, p) { return s + p[0]; }, 0), fr1 = fr0 + total, N = 150, hook = [], pathA = [], pathB = [];
    function ease(k) { return k * k * (3 - 2 * k); }
    for (var n = 0; n <= N; n++) {
      var tt = total * n / N, acc = 0;
      for (var ph = 0; ph < P.length; ph++) {
        if (tt <= acc + P[ph][0] + 1e-9 || ph === P.length - 1) {
          var q = lerp(P[ph][1], P[ph][2], ease(Math.min(1, (tt - acc) / P[ph][0])));
          hook.push(q);
          pathA.push(ph < 2 ? SA : ph <= 4 ? q : EA);
          pathB.push(ph < 9 ? SB : ph <= 11 ? q : EB);
          break;
        }
        acc += P[ph][0];
      }
    }
    var at = function (i) { return fr0 + P.slice(0, i).reduce(function (s, p) { return s + p[0]; }, 0); };  // start of phase i
    var follow = function (list) { return ' data-follow="' + list.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ') + '"'; };

    o.push('<defs>' + shadowDef(uid + 'sh') + '</defs>');

    // tower crane between the two plots
    var cb = F(380, 1.5, 0), tx = cb[0], cr = '';
    cr += box3(F, 360, 1.43, 60, 0.15, 16, '#8792a2', '#aeb7c3', '#6e7a8c');
    cr += line([tx - 13, cb[1] - 16], [tx - 13, jibY], { stroke: '#e0b400', 'stroke-width': 4 }) + line([tx + 13, cb[1] - 16], [tx + 13, jibY], { stroke: '#e0b400', 'stroke-width': 4 });
    var zz = [];
    for (var y = cb[1] - 16, side = -1; y > jibY; y -= 24, side = -side) zz.push([tx + side * 13, y]);
    cr += pline(zz, { stroke: '#e0b400', 'stroke-width': 2 });
    cr += pline([[tx - 13, jibY], [tx, jibY - 58], [tx + 13, jibY]], { stroke: '#e0b400', 'stroke-width': 4 });
    cr += line([tx, jibY - 58], [70, jibY - 14], { stroke: '#56627a', 'stroke-width': 1.5 }) + line([tx, jibY - 58], [1140, jibY - 14], { stroke: '#56627a', 'stroke-width': 1.5 });
    cr += line([60, jibY - 14], [1150, jibY - 14], { stroke: '#e0b400', 'stroke-width': 3 }) + line([60, jibY], [1150, jibY], { stroke: '#e0b400', 'stroke-width': 4 });
    var jz = [];
    for (var x = 60, up = 0; x <= 1150; x += 20, up = 1 - up) jz.push([x, up ? jibY - 14 : jibY]);
    cr += pline(jz, { stroke: '#e0b400', 'stroke-width': 1.5 });
    cr += '<rect x="' + (tx - 118) + '" y="' + (jibY + 2) + '" width="56" height="30" fill="#8792a2" stroke="#6e7a8c"/>' +
      '<rect x="' + (tx + 14) + '" y="' + (jibY + 2) + '" width="34" height="28" rx="3" fill="#1f55e6"/><rect x="' + (tx + 30) + '" y="' + (jibY + 7) + '" width="14" height="12" fill="#9cc3ee"/>';
    o.push(G('rise', range(0, 0.06), cr));

    // stone blocks on both plots
    function stones(U) {
      var list = [];
      [tSite + D - 0.09, tSite + D / 2 - 0.045, tSite].forEach(function (t) {
        [U.site, U.site + U.W / 2 - 16, U.site + U.W - 32].forEach(function (xs) {
          list.push(box3(F, xs, t, 32, 0.09, zSite, '#a39c8c', '#c2bbab', '#857e70', '#6f695e') + line(F(xs, t, zSite / 2), F(xs + 32, t, zSite / 2), { stroke: '#8a8375', 'stroke-width': 1 }));
        });
      });
      return list;
    }
    stones(B).concat(stones(A)).forEach(function (s, i) { o.push(G('rise', spread(0.02, 0.12, i, 18, 0.25), s)); });
    o.push(shadowEl(uid + 'sh', B.site + B.W / 2 + 60, 614, 200, 28, range(at(12), at(13))));
    o.push(shadowEl(uid + 'sh', A.site + A.W / 2 + 60, 614, 190, 28, range(at(4), at(5))));

    // a flatbed truck (cab facing right)
    function truck(color, dark) {
      var s = lift(box3(F, 380, tTruck + 0.02, 440, 0.5, 14, '#2a3342', '#3a4659', '#1a212c'), 26);
      s += lift(box3(F, 380, tTruck - 0.02, 350, 0.58, 10, '#56627a', '#8792a2', '#3a4659'), 40);
      s += lift(box3(F, 736, tTruck, 92, 0.54, 96, color, shade(color, 0.2), dark), 26);
      s += poly([F(828, tTruck + 0.06, 84), F(828, tTruck + 0.5, 84), F(828, tTruck + 0.5, 116), F(828, tTruck + 0.06, 116)], { fill: '#9cc3ee', stroke: dark, 'stroke-width': 2 });
      s += rect(F(752, tTruck, 116), 44, 30, { fill: '#9cc3ee' });
      s += line(F(828, tTruck + 0.06, 44), F(828, tTruck + 0.5, 44), { stroke: '#cfd5dc', 'stroke-width': 6 });
      s += poly([F(828, tTruck + 0.04, 54), F(828, tTruck + 0.12, 54), F(828, tTruck + 0.12, 64), F(828, tTruck + 0.04, 64)], { fill: '#ffd98a' });
      [430, 510, 690, 790].forEach(function (wx) {
        var c = F(wx, tTruck, 20);
        s += '<circle cx="' + f(c[0]) + '" cy="' + f(c[1]) + '" r="20" fill="#1a212c"/><circle cx="' + f(c[0]) + '" cy="' + f(c[1]) + '" r="8" fill="#8792a2"/>';
      });
      return s;
    }
    function slings(U, S) {
      var s = '', x0 = xTruck, top = U.top(zTruck) - (U === B ? B.rise : 0);
      [[x0 + 18, tTruck], [x0 + U.W - 18, tTruck], [x0 + 18, tTruck + D], [x0 + U.W - 18, tTruck + D]].forEach(function (c) {
        s += line(S, F(c[0], c[1], U === B ? top + B.rise / 2 : top), { stroke: '#cfd5dc', 'stroke-width': 1.5 });
      });
      return s;
    }
    function unit(U, S, path, ph) {
      var inner = U.draw(xTruck, zTruck, tTruck) + G('fd', range(at(ph + 1), at(ph + 1) + 0.01), G('fo', range(at(ph + 5), at(ph + 5) + 0.01), slings(U, S)));
      return '<g data-r="' + range(fr0, fr1) + '"' + follow(path) + '>' + inner + '</g>';
    }

    // delivery 1: container office — the truck backs out once it is unloaded
    o.push(G('slide', range(at(6), at(7)), G('slidein', range(0.05, 0.17), truck('#1f55e6', '#1740c0'), slideAttr(-1000, 0)), slideAttr(-1000, 0)));
    o.push(G('slidein', range(0.05, 0.17), unit(A, SA, pathA, 0), slideAttr(-1000, 0)));
    // delivery 2: modular home — this truck drives on, in front of the first unit
    o.push(G('slide', range(at(14), at(14) + 0.1), G('slidein', range(at(6) + 0.02, at(8)), truck('#3f4a5c', '#2a3342'), slideAttr(-1000, 0)), slideAttr(1000, 0)));
    o.push(G('slidein', range(at(6) + 0.02, at(8)), unit(B, SB, pathB, 8), slideAttr(-1000, 0)));

    // crane trolley, cable and hook
    o.push('<g data-r="' + range(fr0, fr1) + '"' + follow(hook.map(function (p) { return [p[0], jibY]; })) + '>' + rect([park[0] - 16, jibY + 1], 32, 10, { fill: '#3a4659' }) + '</g>');
    o.push('<line data-cable="' + (jibY + 10) + '" data-r="' + range(fr0, fr1) + '"' + follow(hook) + ' x1="' + f(park[0]) + '" y1="' + (jibY + 10) + '" x2="' + f(park[0]) + '" y2="' + f(park[1]) + '" stroke="#1a212c" stroke-width="2"/>');
    o.push('<g data-r="' + range(fr0, fr1) + '"' + follow(hook) + '>' + rect([park[0] - 7, park[1] - 12], 14, 12, { rx: 2, fill: '#e0b400' }) +
      '<path d="M' + f(park[0]) + ' ' + f(park[1]) + 'v6a5 5 0 1 1 -5 5" fill="none" stroke="#cfd5dc" stroke-width="2.5"/></g>');

    // finishing: steel stairs to the office, a small deck for the home, lights, plants, people
    var fin = range(0.88, 0.92), sx = A.site + 28, zt = zSite + sb, st = '';
    st += lift(box3(F, sx, tSite - 0.2, 56, 0.2, 4, '#3a4048', '#56627a', '#2f343b'), zt - 4);
    for (var k = 0; k < 3; k++) st += lift(box3(F, sx - 14 - k * 14, tSite - 0.18, 14, 0.16, 3, '#3a4048', '#6e7a8c', '#2f343b'), zt - 11 - k * 8);
    st += line(F(sx + 54, tSite - 0.2, 0), F(sx + 54, tSite - 0.2, zt), { stroke: '#2f343b', 'stroke-width': 3 });
    st += pline([F(sx - 44, tSite - 0.2, zt - 2), F(sx, tSite - 0.2, zt + 32), F(sx + 56, tSite - 0.2, zt + 32)], { stroke: '#2f343b', 'stroke-width': 3 }) +
      line(F(sx + 56, tSite - 0.2, zt - 4), F(sx + 56, tSite - 0.2, zt + 32), { stroke: '#2f343b', 'stroke-width': 3 }) + line(F(sx, tSite - 0.2, zt), F(sx, tSite - 0.2, zt + 32), { stroke: '#2f343b', 'stroke-width': 3 });
    o.push(G('rise', fin, st));
    o.push(G('rise', range(0.89, 0.93), box3(F, B.site + 100, tSite - 0.16, 60, 0.16, zt, '#a39c8c', '#c2bbab', '#857e70') + lift(box3(F, B.site + 100, tSite - 0.24, 60, 0.08, zt / 2, '#a39c8c', '#c2bbab', '#857e70'), 0)));
    o.push(G('fd', range(0.9, 0.95), A.lit(A.site, zSite, tSite) + B.lit(B.site, zSite, tSite)));
    [[B.site + 40, -0.02], [B.site + 200, -0.02], [A.site + 150, 0.0]].forEach(function (pp, i) {
      var c = F(pp[0], pp[1], 30);
      o.push(G('grow', spread(0.92, 0.98, i, 3), box3(F, pp[0] - 10, pp[1], 20, 0.05, 16, '#56627a', '#6e7a8c', '#3a4659') +
        '<circle cx="' + f(c[0] + 8) + '" cy="' + f(c[1]) + '" r="14" fill="#3f8f46"/><circle cx="' + f(c[0] + 2) + '" cy="' + f(c[1] - 8) + '" r="10" fill="#58a85c"/>'));
    });
    o.push(G('fd', range(0.95, 0.99), person(F, B.site + 250, -0.12, '#3b7bff') + person(F, A.site + 200, -0.1)));
    // clipped, so the trucks waiting off-stage stay hidden
    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet" style="overflow:hidden">' + o.join('') + '</svg>';
  }

  /* ---------- Metal structures: foundations & tower crane → floor-by-floor steel frame → glass façade ---------- */
  function resample(list, n) {
    var cum = [0], i;
    for (i = 1; i < list.length; i++) cum.push(cum[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
    var total = cum[cum.length - 1], out = [], seg = 1;
    for (i = 0; i < n; i++) {
      var s = total * i / (n - 1);
      while (seg < cum.length - 1 && cum[seg] < s) seg++;
      var a = cum[seg - 1], b = cum[seg];
      out.push(lerp(list[seg - 1], list[seg], b > a ? (s - a) / (b - a) : 0));
    }
    return out;
  }
  function steelFrameScene(uid) {
    var F = obl([260, -90], 620), x0 = 360, bay = 110, W = bay * 4, lv = 90, floors = 4, o = [];
    var xs = [0, 1, 2, 3, 4].map(function (i) { return x0 + i * bay; }), ts = [1, 0.5, 0];
    var fr0 = 0.12, fl = 0.17;  // storey s is built during [fr0 + s * fl, fr0 + (s + 1) * fl]
    o.push('<defs>' + shadowDef(uid + 'sh') +
      '<linearGradient id="' + uid + 'gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5d8fd6"/><stop offset=".55" stop-color="#2f5fae"/><stop offset="1" stop-color="#1c3f7a"/></linearGradient>' +
      '<linearGradient id="' + uid + 'gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#355f9f"/><stop offset="1" stop-color="#1a3566"/></linearGradient>' +
      '<clipPath id="' + uid + 'cab" clipPathUnits="userSpaceOnUse"><rect x="0" y="' + f(F(0, 0.5, 470)[1] + 4) + '" width="1200" height="720"/></clipPath></defs>');
    o.push(shadowEl(uid + 'sh', x0 + W / 2 + 130, 610, 420, 70, range(0.3, 0.9)));

    // ground slab and pad footings with anchor bolts
    o.push(G('rise', range(0, 0.06), box3(F, x0 - 24, -0.1, W + 48, 1.2, 10, '#6d7888', '#9ca6b3', '#56606f')));
    var pads = [];
    ts.forEach(function (t) { xs.forEach(function (x) { pads.push(lift(box3(F, x - 12, t - 0.04, 24, 0.08, 6, '#3a4659', '#56627a', '#2a3342'), 10)); }); });
    pads.forEach(function (p, n) { o.push(G('fd', spread(0.04, 0.1, n, pads.length, 0.3), p)); });

    // tower crane: mast rises, then the jib swings in
    var mx = 200, mt = 0.5, top = 470, mast = '';
    var m0 = F(mx, mt, 10), m1 = F(mx, mt, top);
    mast += '<rect x="' + f(m0[0] - 10) + '" y="' + f(m1[1]) + '" width="20" height="' + f(m0[1] - m1[1]) + '" fill="none" stroke="#f5b400" stroke-width="3"/>';
    for (var y = m1[1]; y < m0[1] - 18; y += 18) mast += line([m0[0] - 10, y], [m0[0] + 10, y + 18], { stroke: '#f5b400', 'stroke-width': 1.5 }) + line([m0[0] - 10, y + 18], [m0[0] + 10, y + 18], { stroke: '#f5b400', 'stroke-width': 1 });
    mast += lift(box3(F, mx - 26, mt - 0.06, 52, 0.12, 16, '#56627a', '#6e7a8c', '#3a4659'), 10);
    var jy = F(0, mt, top)[1], jib = '';
    jib += line([m0[0] - 150, jy], [m0[0] + 760, jy], { stroke: '#f5b400', 'stroke-width': 5 }) + line([m0[0] - 150, jy - 14], [m0[0] + 700, jy - 6], { stroke: '#f5b400', 'stroke-width': 2 });
    for (var x = m0[0] - 150; x < m0[0] + 700; x += 22) jib += line([x, jy], [x + 11, jy - 14 + (x - m0[0] + 150) / 850 * 8], { stroke: '#f5b400', 'stroke-width': 1.2 });
    jib += '<rect x="' + f(m0[0] - 150) + '" y="' + f(jy) + '" width="46" height="30" fill="#8792a2" stroke="#56627a"/>' +
      poly([[m0[0] - 8, jy - 14], [m0[0] + 8, jy - 14], [m0[0], jy - 60]], { fill: 'none', stroke: '#f5b400', 'stroke-width': 3 }) +
      line([m0[0], jy - 60], [m0[0] - 140, jy - 12], { stroke: '#1a212c', 'stroke-width': 1.2 }) + line([m0[0], jy - 60], [m0[0] + 420, jy - 8], { stroke: '#1a212c', 'stroke-width': 1.2 }) +
      '<rect x="' + f(m0[0] + 10) + '" y="' + f(jy + 2) + '" width="22" height="18" fill="#f5b400"/><rect x="' + f(m0[0] + 14) + '" y="' + f(jy + 5) + '" width="14" height="8" fill="#2f4b6e"/>';

    // hook route: pick a beam up by the crane, swing it over the building, lower it onto the storey, return
    var route = [];
    for (var s = 0; s < floors; s++) {
      var tx = x0 + 60 + (s % 2) * 220, lvl = lv * (s + 1);
      route.push(F(270, mt, 30), F(270, mt, lvl + 90), F(tx, mt, lvl + 90), F(tx, mt, lvl + 14), F(tx, mt, lvl + 90), F(270, mt, lvl + 90));
    }
    route.push(F(270, mt, 30));
    var hook = resample(route, 480), trolley = hook.map(function (p) { return [p[0], jy]; });
    var hp = hook[0];
    var load = '<g data-r="' + range(fr0, fr0 + floors * fl) + '" data-follow="' + hook.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ') + '">' +
      line([hp[0], hp[1] - 700], [hp[0], hp[1] - 10], { stroke: '#cfd5dc', 'stroke-width': 1.6 }) +
      '<rect x="' + f(hp[0] - 7) + '" y="' + f(hp[1] - 14) + '" width="14" height="10" fill="#1a212c"/>' +
      line([hp[0], hp[1] - 4], [hp[0] - 50, hp[1] + 8], { stroke: '#aeb7c3', 'stroke-width': 1.2 }) + line([hp[0], hp[1] - 4], [hp[0] + 50, hp[1] + 8], { stroke: '#aeb7c3', 'stroke-width': 1.2 }) +
      line([hp[0] - 58, hp[1] + 12], [hp[0] + 58, hp[1] + 12], { stroke: '#8792a2', 'stroke-width': 9 }) + line([hp[0] - 58, hp[1] + 8], [hp[0] + 58, hp[1] + 8], { stroke: '#b8c3d1', 'stroke-width': 2 }) + '</g>';
    var trol = '<g data-r="' + range(fr0, fr0 + floors * fl) + '" data-follow="' + trolley.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ') + '">' +
      '<rect x="' + f(hp[0] - 12) + '" y="' + f(jy - 2) + '" width="24" height="9" fill="#1a212c"/></g>';

    // the steel frame, storey by storey
    var colW = function (t) { return mix('#c9d2de', '#7d899b', t); };
    for (s = 0; s < floors; s++) {
      var a = fr0 + s * fl, h0 = lv * s + 10, h1 = lv * (s + 1) + 10, n = 0, cols = [], beams = [];
      ts.forEach(function (t) {
        xs.forEach(function (x) {
          cols.push(line(F(x, t, h0), F(x, t, h1), { class: 'dr col', stroke: colW(t), pathLength: 1, 'data-r': spread(a, a + 0.08, n++, 15, 0.35) }));
        });
      });
      o.push(cols.join(''));
      // floor deck, then the beams at its edges
      o.push(poly([F(x0, 0, h1), F(x0 + W, 0, h1), F(x0 + W, 1, h1), F(x0, 1, h1)], { class: 'fd', fill: '#9aa6b6', 'fill-opacity': 0.55, stroke: '#aeb7c3', 'data-r': range(a + 0.12, a + 0.16) }));
      n = 0;
      ts.forEach(function (t) { beams.push(line(F(x0, t, h1), F(x0 + W, t, h1), { class: 'dr beam', stroke: colW(t), pathLength: 1, 'data-r': spread(a + 0.07, a + 0.15, n++, 8, 0.3) })); });
      xs.forEach(function (x) { beams.push(line(F(x, 0, h1), F(x, 1, h1), { class: 'dr beam', stroke: colW(0.5), pathLength: 1, 'data-r': spread(a + 0.07, a + 0.15, n++, 8, 0.3) })); });
      o.push(beams.join(''));
      // cross-bracing in the side bay
      o.push(line(F(x0 + W, 0, h0), F(x0 + W, 0.5, h1), { class: 'dr brace', pathLength: 1, 'data-r': range(a + 0.12, a + 0.16) }) +
        line(F(x0 + W, 0.5, h0), F(x0 + W, 0, h1), { class: 'dr brace', pathLength: 1, 'data-r': range(a + 0.13, a + 0.17) }));
    }

    // glass façade: front, then the side; some offices light up
    var fin = fr0 + floors * fl, lit = '';
    for (s = 0; s < floors; s++) {
      for (var i = 0; i < 4; i++) {
        var gx = xs[i] + 4, gb = lv * s + 14, gt = lv * (s + 1) + 6, p0 = F(gx, 0, gb);
        var pane = '<rect x="' + f(p0[0]) + '" y="' + f(620 - gt) + '" width="' + (bay - 8) + '" height="' + (gt - gb) + '" fill="url(#' + uid + 'gl)" stroke="#1a212c" stroke-width="2"/>' +
          line([p0[0] + (bay - 8) / 2, 620 - gt], [p0[0] + (bay - 8) / 2, 620 - gb], { stroke: '#1a212c', 'stroke-width': 1.5 }) +
          poly([[p0[0] + 8, 620 - gt + 4], [p0[0] + 30, 620 - gt + 4], [p0[0] + 10, 620 - gb - 4]], { fill: '#fff', opacity: 0.12 });
        o.push(G('rise', spread(fin, fin + 0.12, s * 4 + i, 16, 0.2), pane));
        if ((s + i) % 3 !== 1) lit += '<rect x="' + f(p0[0] + 3) + '" y="' + f(620 - gt + 3) + '" width="' + (bay - 14) + '" height="' + (gt - gb - 6) + '" fill="#ffcf6b" opacity=".8"/>';
      }
      [0, 0.5].forEach(function (t0, k) {
        var q = [F(x0 + W, t0 + 0.02, lv * s + 14), F(x0 + W, t0 + 0.48, lv * s + 14), F(x0 + W, t0 + 0.48, lv * (s + 1) + 6), F(x0 + W, t0 + 0.02, lv * (s + 1) + 6)];
        o.push(G('rise', spread(fin + 0.02, fin + 0.14, s * 2 + k, 8, 0.25), poly(q, { fill: 'url(#' + uid + 'gs)', stroke: '#1a212c', 'stroke-width': 2 })));
      });
    }
    o.push(G('fd', range(0.94, 1), lit));
    // roof parapet and sign
    var hr = lv * floors + 10;
    o.push(G('dropin', range(0.9, 0.95), lift(box3(F, x0 - 4, -0.02, W + 8, 1.04, 12, '#56627a', '#8792a2', '#3a4659'), hr)));
    var sp = F(x0 + W / 2 - 80, 0, hr + 12);
    o.push(G('sign', range(0.93, 0.98), '<rect x="' + f(sp[0]) + '" y="' + f(sp[1] - 38) + '" width="160" height="34" rx="2" fill="#0f141b"/><rect x="' + f(sp[0]) + '" y="' + f(sp[1] - 7) + '" width="160" height="3" fill="#3b7bff"/>' +
      '<text x="' + f(sp[0] + 80) + '" y="' + f(sp[1] - 15) + '" text-anchor="middle">ZAIN STEEL</text>'));

    // crane on top of everything while it works, then it leaves
    o.push(G('fo', range(0.9, 0.96),
      G('growy', range(0.03, 0.1), mast) + G('fd', range(0.09, 0.12), jib + trol + '<g clip-path="url(#' + uid + 'cab)">' + load + '</g>')));
    o.push(G('fd', range(0.05, 0.1), person(F, x0 - 60, -0.2) + person(F, 300, 0.3, '#3b7bff')));
    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid meet">' + o.join('') + '</svg>';
  }

  var SERVICES = { structures: steelFrameScene, cold: coldScene, solar: solarScene, laser: laserScene, smart: smartScene, prefabBuild: prefabBuildScene, prefab: prefabScene };

  /* =========================================================
     Interior: structure → wall panels → roof panels → floor → lights → markings → doors open
     ========================================================= */
  function interior() {
    var VP = [600, 370];
    var P = function (p, s) { return [VP[0] + (p[0] - VP[0]) * s, VP[1] + (p[1] - VP[1]) * s]; };
    var FL = [40, 720], FR = [1160, 720], EL = [40, 240], ER = [1160, 240], R = [600, 90];
    // the first depth sits behind the camera so the nearest bay fills the corners of the view
    var S = [2.2, 1, 0.74, 0.55, 0.41, 0.31, 0.235], B = S[S.length - 1];
    var bays = S.length - 1;
    var o = [];

    o.push('<defs>' +
      '<linearGradient id="iSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#27466f"/><stop offset=".75" stop-color="#e7a15a"/><stop offset="1" stop-color="#f6c98a"/></linearGradient>' +
      '<linearGradient id="iWallL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9d0d9"/><stop offset="1" stop-color="#e8ecf0"/></linearGradient>' +
      '<linearGradient id="iWallR" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#c9d0d9"/><stop offset="1" stop-color="#e8ecf0"/></linearGradient>' +
      '<linearGradient id="iRoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8c1cc"/><stop offset="1" stop-color="#dfe4ea"/></linearGradient>' +
      '<linearGradient id="iFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b929b"/><stop offset="1" stop-color="#4f5660"/></linearGradient>' +
      '<linearGradient id="iSheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="iDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0ff"/><stop offset="1" stop-color="#fff6de"/></linearGradient>' +
      '<linearGradient id="iSpill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4d6" stop-opacity=".75"/><stop offset="1" stop-color="#fff4d6" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="iCone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c9" stop-opacity=".45"/><stop offset="1" stop-color="#fff3c9" stop-opacity="0"/></linearGradient>' +
      '<radialGradient id="iGlow"><stop offset="0" stop-color="#fffbe8"/><stop offset=".35" stop-color="#ffe7a3" stop-opacity=".6"/><stop offset="1" stop-color="#ffe7a3" stop-opacity="0"/></radialGradient>' +
      '</defs>');

    // Outside: dusk sky and open ground seen through the bare frame
    o.push('<rect width="1200" height="720" fill="url(#iSky)"/>');
    o.push('<rect y="370" width="1200" height="350" fill="#4a3f36"/>');
    o.push(poly([P(FL, S[0]), P(FR, S[0]), P(FR, B), P(FL, B)], { fill: '#5b5047' }));

    // Back wall with its door opening, then daylight behind the door
    var dx0 = 522, dx1 = 678, dy0 = 362, dy1 = P(FL, B)[1];
    o.push('<rect class="fd" data-r="' + range(0.9, 0.98) + '" x="' + dx0 + '" y="' + dy0 + '" width="' + (dx1 - dx0) + '" height="' + f(dy1 - dy0) + '" fill="url(#iDay)"/>');
    var back = [P(FL, B), P(EL, B), P(R, B), P(ER, B), P(FR, B), [dx1, dy1], [dx1, dy0], [dx0, dy0], [dx0, dy1]];
    o.push(poly(back, { class: 'fd', fill: '#dce1e7', stroke: '#b3bcc7', 'data-r': range(0.14, 0.2) }));

    // Wall panels, bay by bay from the back
    function wall(side, grad, cls, r0) {
      var foot = side === 'L' ? FL : FR, eave = side === 'L' ? EL : ER, g = '';
      for (var b = bays - 1; b >= 0; b--) {
        var sa = S[b], sb = S[b + 1], st = r0 + (bays - 1 - b) * 0.022;
        var seams = '';
        for (var h = 1; h < 6; h++) {
          var q = lerp(foot, eave, h / 6);
          seams += line(P(q, sa), P(q, sb), { stroke: '#aab3bf', 'stroke-width': 1 });
        }
        g += '<g class="' + cls + '" data-r="' + range(st, st + 0.06) + '">' +
          poly([P(foot, sa), P(eave, sa), P(eave, sb), P(foot, sb)], { fill: 'url(#' + grad + ')', stroke: '#9fa9b6' }) + seams + '</g>';
      }
      return g;
    }
    o.push(wall('L', 'iWallL', 'from-l', 0.12));
    o.push(wall('R', 'iWallR', 'from-r', 0.13));

    // Roof panels with skylights in alternate bays
    function roof(eave, r0) {
      var g = '';
      for (var b = bays - 1; b >= 0; b--) {
        var sa = S[b], sb = S[b + 1], st = r0 + (bays - 1 - b) * 0.024;
        var sky = b % 2 === 1
          ? poly([P(lerp(R, eave, 0.3), sa), P(lerp(R, eave, 0.55), sa), P(lerp(R, eave, 0.55), sb), P(lerp(R, eave, 0.3), sb)], { fill: '#bfe0ff', class: 'skylight' })
          : '';
        g += '<g class="from-t" data-r="' + range(st, st + 0.06) + '">' +
          poly([P(R, sa), P(eave, sa), P(eave, sb), P(R, sb)], { fill: 'url(#iRoof)', stroke: '#9fa9b6' }) + sky + '</g>';
      }
      return g;
    }
    o.push(roof(EL, 0.34));
    o.push(roof(ER, 0.35));

    // Steel frames and secondary members on top of the cladding
    S.forEach(function (s, i) {
      var w = f(16 * s + 2), col = mix('#2f3a4a', '#56627a', i / bays);
      var st = 0.01 + (bays - i) * 0.018;
      o.push(pline([P(FL, s), P(EL, s), P(R, s), P(ER, s), P(FR, s)],
        { class: 'dr', pathLength: 1, stroke: col, 'stroke-width': w, 'stroke-linejoin': 'miter', 'data-r': range(st, st + 0.06) }));
    });
    [lerp(R, EL, 0.5), lerp(R, ER, 0.5), R, lerp(FL, EL, 0.5), lerp(FR, ER, 0.5), EL, ER].forEach(function (p, j) {
      o.push(line(P(p, S[0]), P(p, B), { class: 'dr', pathLength: 1, stroke: '#4a5566', 'stroke-width': 3, 'data-r': range(0.08 + j * 0.006, 0.12 + j * 0.006) }));
    });

    // Concrete floor poured bay by bay, back to front, then polished
    for (var b = bays - 1; b >= 0; b--) {
      var st = 0.5 + (bays - 1 - b) * 0.022;
      o.push(poly([P(FL, S[b]), P(FR, S[b]), P(FR, S[b + 1]), P(FL, S[b + 1])],
        { class: 'fd', fill: 'url(#iFloor)', 'data-r': range(st, st + 0.04) }));
    }
    o.push(poly([P(FL, S[0]), P(FR, S[0]), P(FR, B), P(FL, B)], { class: 'fd', fill: 'url(#iSheen)', opacity: 0.2, 'data-r': range(0.6, 0.64) }));
    for (b = 1; b < bays; b++) {
      o.push(line(P(FL, S[b]), P(FR, S[b]), { class: 'fd', stroke: '#5f666f', 'stroke-width': 1, 'data-r': range(0.6, 0.64) }));
    }

    // Dusk dims the interior once it is enclosed, until the lights come on
    o.push('<rect class="dim" data-r="' + range(0.3, 0.48) + '" data-r2="' + range(0.64, 0.72) + '" width="1200" height="720" fill="#0b1220"/>');

    // Floor markings: aisle lines and a hatched zone at the door
    [[470, 0], [730, 0.02]].forEach(function (a) {
      o.push(line(P([a[0] < 600 ? 330 : 870, 720], S[0]), P([a[0] < 600 ? 330 : 870, 720], B),
        { class: 'dr mark', pathLength: 1, 'data-r': range(0.78 + a[1], 0.86 + a[1]) }));
    });
    for (b = 1; b < bays; b++) {
      o.push(line(P([60, 720], S[b]), P([330, 720], S[b]), { class: 'dr mark thin', pathLength: 1, 'data-r': range(0.8 + b * 0.012, 0.84 + b * 0.012) }));
      o.push(line(P([870, 720], S[b]), P([1140, 720], S[b]), { class: 'dr mark thin', pathLength: 1, 'data-r': range(0.8 + b * 0.012, 0.84 + b * 0.012) }));
    }
    var hz = '';
    for (var k = 0; k < 7; k++) {
      var hx = dx0 + k * ((dx1 - dx0) / 7);
      hz += line([hx, dy1 + 2], [hx + 12, dy1 + 14], { stroke: '#f5b400', 'stroke-width': 3 });
    }
    o.push('<g class="fd" data-r="' + range(0.84, 0.88) + '">' + hz + '</g>');

    // Light spill through the open door
    o.push(poly([[dx0, dy1], [dx1, dy1], [dx1 + 170, 720], [dx0 - 170, 720]], { class: 'fd', fill: 'url(#iSpill)', 'data-r': range(0.92, 1) }));

    // High-bay lights: drop in, then switch on (front rows last so they sit on top)
    for (var i = S.length - 2; i >= 2; i--) {
      [330, 870].forEach(function (x) {
        var s = S[i], top = P([x, x < 600 ? 164 : 164], s), lamp = P([x, 270], s);
        var w = 44 * s, h = 26 * s, sd = 0.64 + (bays - i) * 0.014;
        o.push('<g class="dropin" data-r="' + range(sd, sd + 0.04) + '">' +
          line(top, lamp, { stroke: '#2a3240', 'stroke-width': f(2 * s + 0.6) }) +
          poly([[lamp[0] - w * 0.25, lamp[1]], [lamp[0] + w * 0.25, lamp[1]], [lamp[0] + w / 2, lamp[1] + h], [lamp[0] - w / 2, lamp[1] + h]], { fill: '#1f2733' }) +
          '</g>');
        var on = 0.7 + (bays - i) * 0.012;
        o.push('<g class="fd" data-r="' + range(on, on + 0.03) + '">' +
          poly([[lamp[0] - w / 2, lamp[1] + h], [lamp[0] + w / 2, lamp[1] + h], [lamp[0] + w * 2.6, P([0, 720], s)[1]], [lamp[0] - w * 2.6, P([0, 720], s)[1]]], { fill: 'url(#iCone)' }) +
          '<ellipse cx="' + f(lamp[0]) + '" cy="' + f(lamp[1] + h) + '" rx="' + f(w * 1.3) + '" ry="' + f(h * 1.1) + '" fill="url(#iGlow)"/></g>');
      });
    }

    // Sectional door at the back rises last
    var slats = '';
    for (var y = dy0 + 8; y < dy1; y += 9) slats += line([dx0, y], [dx1, y], { stroke: '#8792a2', 'stroke-width': 1 });
    o.push('<g class="fd" data-r="' + range(0.14, 0.2) + '"><g class="rollup" data-r="' + range(0.9, 0.98) + '"><rect x="' + dx0 + '" y="' + dy0 + '" width="' + (dx1 - dx0) + '" height="' + f(dy1 - dy0) + '" fill="#aeb7c3"/>' + slats + '</g></g>');
    o.push('<rect class="fd" data-r="' + range(0.14, 0.2) + '" x="' + (dx0 - 6) + '" y="' + (dy0 - 6) + '" width="' + (dx1 - dx0 + 12) + '" height="6" fill="#f5b400"/>');

    return '<svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice">' + o.join('') + '</svg>';
  }

  /* =========================================================
     Scroll engine
     ========================================================= */
  function clamp(n) { return n < 0 ? 0 : n > 1 ? 1 : n; }

  Array.prototype.forEach.call(scenes, function (scene, idx) {
    var art = scene.querySelector('[data-build-art]'), kind = scene.dataset.build;
    var uid = 'b' + idx + '-';
    art.innerHTML = kind === 'interior' ? interior() : SERVICES[kind] ? SERVICES[kind](uid) : building(TYPES[kind] || TYPES.exterior, uid);
    // SVG labels carry data-i18n keys; show them in the current language
    if (window.ZS_I18N) Array.prototype.forEach.call(art.querySelectorAll('[data-i18n]'), function (el) {
      el.dataset.en = el.innerHTML;
      el.innerHTML = window.ZS_I18N.t(el.dataset.i18n, el.dataset.en);
    });

    var parts = Array.prototype.map.call(art.querySelectorAll('[data-r]'), function (el) {
      var r = el.getAttribute('data-r').split(' ').map(Number);
      var r2 = el.hasAttribute('data-r2') ? el.getAttribute('data-r2').split(' ').map(Number) : null;
      var follow = el.hasAttribute('data-follow') ? el.getAttribute('data-follow').split(' ').map(function (p) { return p.split(',').map(Number); }) : null;
      var count = el.hasAttribute('data-count') ? el.getAttribute('data-count').split(' ').map(Number) : null;
      return { el: el, a: r[0], b: r[1], r2: r2, k: -1, k2: -1, follow: follow, cable: el.hasAttribute('data-cable') ? Number(el.getAttribute('data-cable')) : null, count: count, suffix: el.getAttribute('data-suffix') || '' };
    });
    var steps = Array.prototype.slice.call(scene.querySelectorAll('[data-at]')).map(function (li) {
      return { el: li, at: Number(li.dataset.at) };
    });
    var bar = scene.querySelector('[data-build-bar]');
    var num = scene.querySelector('[data-build-num]');

    function render(p) {
      scene.style.setProperty('--p', p.toFixed(3));
      parts.forEach(function (pt) {
        var k = Math.round(clamp((p - pt.a) / (pt.b - pt.a)) * 1000) / 1000;
        if (k !== pt.k) {
          pt.k = k;
          pt.el.style.setProperty('--k', k);
          if (pt.follow) {  // move along a point list, e.g. the laser head over its tool path
            var fi = k * (pt.follow.length - 1), i0 = Math.floor(fi), q = lerp(pt.follow[i0], pt.follow[Math.min(i0 + 1, pt.follow.length - 1)], fi - i0);
            if (pt.cable != null) {  // a crane cable: hangs from a fixed height down to the moving hook
              pt.el.setAttribute('x1', f(q[0])); pt.el.setAttribute('x2', f(q[0])); pt.el.setAttribute('y1', pt.cable); pt.el.setAttribute('y2', f(q[1]));
            } else pt.el.setAttribute('transform', 'translate(' + f(q[0] - pt.follow[0][0]) + ' ' + f(q[1] - pt.follow[0][1]) + ')');
          }
          if (pt.count) pt.el.textContent = Math.round(pt.count[0] + (pt.count[1] - pt.count[0]) * k) + pt.suffix;
        }
        if (pt.r2) {
          var k2 = Math.round(clamp((p - pt.r2[0]) / (pt.r2[1] - pt.r2[0])) * 1000) / 1000;
          if (k2 !== pt.k2) { pt.k2 = k2; pt.el.style.setProperty('--k2', k2); }
        }
      });
      var active = 0;
      steps.forEach(function (s, i) { if (p >= s.at) active = i; });
      steps.forEach(function (s, i) {
        s.el.classList.toggle('is-active', i === active);
        s.el.classList.toggle('is-done', i < active || p >= 0.995);
      });
      if (bar) bar.style.transform = 'scaleX(' + p.toFixed(3) + ')';
      if (num) num.textContent = String(active + 1).padStart(2, '0');
    }

    if (reduceMotion) {
      scene.classList.add('is-static');
      render(1);
      return;
    }

    var track = scene.querySelector('[data-build-track]'), stage = scene.querySelector('.build-stage');
    var queued = false, visible = false;
    function update() {
      queued = false;
      var rect = track.getBoundingClientRect();
      var stickTop = parseFloat(getComputedStyle(stage).top) || 0;
      var span = rect.height - stage.offsetHeight;
      render(clamp(span > 0 ? (stickTop - rect.top) / span : 1));
    }
    function onScroll() { if (visible && !queued) { queued = true; requestAnimationFrame(update); } }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) onScroll(); }, { rootMargin: '100px 0px' }).observe(track);
    } else visible = true;
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  });
})();
