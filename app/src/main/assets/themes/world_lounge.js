// THEME #3: 70s ANALOG LOUNGE — Mid-Century Hi-Fi Listening Room
// Follows threejs-procedural-architecture and threejs-lighting-and-gi.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  // Procedural vertical walnut acoustic slat wall texture
  function createWalnutSlatTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#120A06";
    ctx.fillRect(0, 0, 256, 256);

    const slats = 16;
    const w = 256 / slats;
    for (let i = 0; i < slats; i++) {
      const x = i * w;
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0.0, "#100805");
      g.addColorStop(0.14, "#4A2A17");
      g.addColorStop(0.55, "#683C21");
      g.addColorStop(0.84, "#3A2011");
      g.addColorStop(1.0, "#0E0704");
      ctx.fillStyle = g;
      ctx.fillRect(x + 1.5, 0, w - 3, 256);

      // Fine vertical wood grain
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = k % 2 === 0 ? "rgba(25,12,5,0.22)" : "rgba(155,95,52,0.14)";
        ctx.fillRect(x + 3 + Math.random() * (w - 6), 0, 1.2, 256);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.5, 1.8);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Procedural warm walnut hardwood plank floor texture
  function createFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#24140B";
    ctx.fillRect(0, 0, 256, 256);
    const planks = 8;
    const h = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 36 + (i % 3) * 10;
      ctx.fillStyle = `rgb(${shade + 20}, ${Math.floor(shade * 0.7)}, ${Math.floor(shade * 0.42)})`;
      ctx.fillRect(0, i * h + 1, 256, h - 2);
      ctx.fillStyle = "rgba(10,5,2,0.45)";
      ctx.fillRect(0, i * h, 256, 1.5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Procedural 1970s silver-face analog stereo receiver faceplate (Marantz/Pioneer warm amber dial + VU meters)
  function createReceiverFaceTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext("2d");

    // Brushed satin aluminum faceplate
    const metal = ctx.createLinearGradient(0, 0, 0, 192);
    metal.addColorStop(0, "#D9D5CE");
    metal.addColorStop(0.5, "#B8B2A8");
    metal.addColorStop(1, "#8D877E");
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, 512, 192);

    // Subtle horizontal brushed lines
    for (let y = 0; y < 192; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)";
      ctx.fillRect(0, y, 512, 1);
    }

    // Recessed blackout glass tuning window (top half)
    ctx.fillStyle = "#120D08";
    ctx.fillRect(22, 18, 468, 86);
    ctx.strokeStyle = "#3E3832";
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 18, 468, 86);

    // Twin warm amber backlit VU meters on left of dial glass
    [40, 114].forEach((mx) => {
      const vg = ctx.createLinearGradient(mx, 30, mx, 88);
      vg.addColorStop(0, "#FFDF8E");
      vg.addColorStop(0.5, "#F2A538");
      vg.addColorStop(1, "#A85614");
      ctx.fillStyle = vg;
      ctx.fillRect(mx, 30, 62, 54);
      ctx.strokeStyle = "#2A1508";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx + 31, 86, 36, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      // VU needle
      ctx.strokeStyle = "#1A0D05";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mx + 31, 84);
      ctx.lineTo(mx + 44, 42);
      ctx.stroke();
    });

    // Glowing warm-gold FM frequency scale
    const dialG = ctx.createLinearGradient(196, 36, 474, 36);
    dialG.addColorStop(0, "rgba(255,184,72,0.18)");
    dialG.addColorStop(0.5, "rgba(255,204,102,0.34)");
    dialG.addColorStop(1, "rgba(255,184,72,0.18)");
    ctx.fillStyle = dialG;
    ctx.fillRect(194, 32, 282, 52);

    ctx.fillStyle = "#FFD882";
    ctx.font = "bold 14px monospace";
    ["88", "92", "96", "100", "104", "108"].forEach((freq, idx) => {
      const fx = 204 + idx * 48;
      ctx.fillText(freq, fx, 54);
      ctx.fillRect(fx + 6, 62, 2, 14);
    });
    // Glowing orange tuning pointer needle
    ctx.fillStyle = "#FF5A24";
    ctx.fillRect(326, 26, 4, 68);

    // Red STEREO tally lamp
    ctx.fillStyle = "#FF3B30";
    ctx.beginPath();
    ctx.arc(458, 36, 5, 0, Math.PI * 2);
    ctx.fill();

    // Machined brushed aluminum knobs along bottom strip
    [58, 124, 190, 256, 322, 434].forEach((kx, idx) => {
      const r = idx === 5 ? 24 : 16;
      const kg = ctx.createRadialGradient(kx - 4, 146 - 4, 2, kx, 146, r);
      kg.addColorStop(0, "#F5F2EC");
      kg.addColorStop(0.65, "#A8A298");
      kg.addColorStop(1, "#4E4942");
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(kx, 146, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2E2A25";
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Procedural grooved black vinyl LP record texture with warm 70s label
  function createVinylTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    const cx = 128, cy = 128;

    ctx.fillStyle = "#121214";
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    // Microgrooves with subtle anisotropic sheen
    for (let r = 46; r < 120; r += 3) {
      ctx.strokeStyle = r % 6 === 0 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center vintage 70s terracotta & cream record label
    ctx.fillStyle = "#D4652A";
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#F5E6C8";
    ctx.fillRect(cx - 38, cy - 8, 76, 16);
    ctx.fillStyle = "#161210";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Soft warm tungsten glow halo texture
  function createGlowTexture(inner, mid) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, inner);
    g.addColorStop(0.38, mid);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // Vintage walnut floorstanding hi-fi speaker cabinet with real woofer + tweeter
  function buildVintageSpeaker(walnutMat) {
    const spk = new THREE.Group();
    const darkBaffle = new THREE.MeshLambertMaterial({ color: 0x171412 });
    const rimMat = new THREE.MeshLambertMaterial({ color: 0x8C8276 });
    const coneMat = new THREE.MeshLambertMaterial({ color: 0x26221E });
    const dustCapMat = new THREE.MeshLambertMaterial({ color: 0xC49454 });

    // Walnut wood enclosure
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.72, 0.72), walnutMat);
    box.position.y = 0.86;
    spk.add(box);

    // Recessed matte-black front baffle
    const baffle = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.58, 0.04), darkBaffle);
    baffle.position.set(0, 0.86, 0.355);
    spk.add(baffle);

    // Large 12" vintage paper-cone woofer (bottom)
    const wooferGroup = new THREE.Group();
    wooferGroup.position.set(0, 0.56, 0.38);
    const wRing = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.032, 10, 24), rimMat);
    const wCone = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.29, 0.08, 22), coneMat);
    wCone.rotation.x = Math.PI * 0.5;
    wCone.position.z = -0.02;
    const wCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), dustCapMat);
    wCap.scale.set(1, 1, 0.45);
    wCap.position.z = 0.02;
    wooferGroup.add(wRing, wCone, wCap);
    spk.add(wooferGroup);

    // Midrange + soft-dome tweeter (upper half)
    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 8, 20), rimMat);
    midRing.position.set(0, 1.14, 0.38);
    const midCone = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 0.05, 16), coneMat);
    midCone.rotation.x = Math.PI * 0.5;
    midCone.position.set(0, 1.14, 0.37);
    const tweeter = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), dustCapMat);
    tweeter.scale.set(1, 1, 0.4);
    tweeter.position.set(0, 1.44, 0.38);
    spk.add(midRing, midCone, tweeter);

    // Splayed mid-century wooden speaker stand plinth
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 0.64), darkBaffle);
    stand.position.y = 0.04;
    spk.add(stand);

    return { spk, wooferGroup };
  }

  window.KuntWorlds.lounge = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Calibrated moody tungsten lighting (balanced against xmb_bg.html's global scene lights so zero overexposure!)
    const lampLight = new THREE.PointLight(0xFF9E44, 0.95, 9.0);
    lampLight.position.set(-1.55, 0.65, -2.0);
    group.add(lampLight);

    const receiverLight = new THREE.PointLight(0xFF8C28, 0.45, 4.5);
    receiverLight.position.set(-0.52, -0.78, -2.1);
    group.add(receiverLight);

    const walnutTex = createWalnutSlatTexture();
    const floorTex = createFloorTexture();
    const receiverTex = createReceiverFaceTexture();
    const vinylTex = createVinylTexture();
    const warmGlowTex = createGlowTexture("rgba(255,220,150,0.88)", "rgba(255,136,36,0.30)");

    const walnutWallMat = new THREE.MeshLambertMaterial({ map: walnutTex, color: 0x6E4E3A });
    const walnutWoodMat = new THREE.MeshLambertMaterial({ color: 0x26140B });
    const darkWalnutMat = new THREE.MeshLambertMaterial({ color: 0x160B06 });
    const brassMat = new THREE.MeshLambertMaterial({ color: 0x8F6B2E });

    // 1. Mid-Century Listening Room Architecture with Open Evening Picture Window (shows real sky/stars/clouds!)
    // Left walnut slat wall
    const wallLeft = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 9.0), walnutWallMat);
    wallLeft.position.set(-4.0, 1.4, -3.55);
    group.add(wallLeft);

    // Right walnut slat wall
    const wallRight = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 9.0), walnutWallMat);
    wallRight.position.set(4.0, 1.4, -3.55);
    group.add(wallRight);

    // Lower wainscot wall below the tall picture window
    const wallBottom = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), walnutWallMat);
    wallBottom.position.set(0, -1.45, -3.55);
    group.add(wallBottom);

    // Upper header wall above window
    const wallTop = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2), walnutWallMat);
    wallTop.position.set(0, 4.35, -3.55);
    group.add(wallTop);

    // Dark mid-century picture window frame & vertical/horizontal mullions
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x1E120B });
    const winFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.25, 0.18), frameMat);
    winFrameL.position.set(-1.45, 1.72, -3.52);
    const winFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.25, 0.18), frameMat);
    winFrameR.position.set(1.45, 1.72, -3.52);
    const winFrameB = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.14, 0.24), frameMat);
    winFrameB.position.set(0, 0.14, -3.48);
    const winFrameT = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.14, 0.18), frameMat);
    winFrameT.position.set(0, 3.30, -3.52);
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.16, 0.08), frameMat);
    mullionV.position.set(0, 1.72, -3.52);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(2.90, 0.06, 0.08), frameMat);
    mullionH.position.set(0, 1.95, -3.52);
    group.add(winFrameL, winFrameR, winFrameB, winFrameT, mullionV, mullionH);

    // Subtle rain-glinted glass pane over the window
    const glassMat = new THREE.MeshBasicMaterial({
      color: 0xA8C4E0,
      transparent: true,
      opacity: 0.09,
      depthWrite: false
    });
    const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 3.12), glassMat);
    winGlass.position.set(0, 1.72, -3.50);
    group.add(winGlass);

    // 2. Warm Hardwood Floor + Deep Terracotta Woven Mid-Century Rug
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.MeshLambertMaterial({ map: floorTex, color: 0x563926 })
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.set(0, -2.18, -0.5);
    group.add(floor);

    // Procedural woven mid-century terracotta rug texture
    const rugCanvas = document.createElement("canvas");
    rugCanvas.width = 256;
    rugCanvas.height = 256;
    const rCtx = rugCanvas.getContext("2d");
    rCtx.fillStyle = "#5B2616";
    rCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) {
      rCtx.fillStyle = y % 8 === 0 ? "rgba(255,198,136,0.08)" : "rgba(18,7,4,0.16)";
      rCtx.fillRect(0, y, 256, 2);
    }
    rCtx.strokeStyle = "rgba(232, 168, 92, 0.26)";
    rCtx.lineWidth = 6;
    rCtx.strokeRect(14, 14, 228, 228);
    const rugTex = new THREE.CanvasTexture(rugCanvas);
    rugTex.encoding = THREE.sRGBEncoding;

    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 2.7),
      new THREE.MeshLambertMaterial({ map: rugTex, color: 0x62301E })
    );
    rug.rotation.x = -Math.PI * 0.5;
    rug.position.set(0, -2.165, -1.55);
    group.add(rug);

    // 3. Hero Mid-Century Walnut Hi-Fi Credenza (grounded cleanly on floor)
    const credenza = new THREE.Group();
    credenza.position.set(0, -2.18, -2.75);

    const credBody = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.72, 0.90), walnutWoodMat);
    credBody.position.y = 0.74;
    credenza.add(credBody);

    // Recessed louvered door panels + brass pulls
    [-0.60, 0.60].forEach((dx) => {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.56, 0.04), darkWalnutMat);
      door.position.set(dx, 0.74, 0.445);
      credenza.add(door);
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.04), brassMat);
      pull.position.set(dx * 0.22, 0.74, 0.475);
      credenza.add(pull);
    });

    // Splayed tapered mid-century legs
    [[-1.08, -0.32], [1.08, -0.32], [-1.08, 0.32], [1.08, 0.32]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.025, 0.44, 8), darkWalnutMat);
      leg.position.set(lx, 0.20, lz);
      leg.rotation.z = lx < 0 ? -0.14 : 0.14;
      credenza.add(leg);
    });
    group.add(credenza);

    // 4. 1970s Silver-Face Analog Stereo Receiver (sitting on left half of credenza)
    const receiver = new THREE.Group();
    receiver.position.set(-0.56, -1.08, -2.68);

    const recWoodCase = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.42, 0.72), darkWalnutMat);
    recWoodCase.position.y = 0.21;
    receiver.add(recWoodCase);

    const recFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.37),
      new THREE.MeshBasicMaterial({ map: receiverTex })
    );
    recFace.position.set(0, 0.21, 0.365);
    receiver.add(recFace);

    // Soft warm amber dial glow halo
    const dialGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xFFB44C,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    dialGlow.position.set(0, 0.25, 0.46);
    dialGlow.scale.set(1.38, 0.56, 1);
    receiver.add(dialGlow);
    group.add(receiver);

    // 5. Walnut Plinth Vinyl Turntable (sitting on right half of credenza)
    const turntable = new THREE.Group();
    turntable.position.set(0.60, -1.08, -2.66);

    const ttPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.14, 0.74), walnutWoodMat);
    ttPlinth.position.y = 0.07;
    turntable.add(ttPlinth);

    const ttPlatter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.33, 0.045, 28),
      new THREE.MeshLambertMaterial({ color: 0x7A7670 })
    );
    ttPlatter.position.set(-0.08, 0.16, 0.0);
    turntable.add(ttPlatter);

    // Spinning grooved LP vinyl record!
    const vinylMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.31, 0.012, 28),
      new THREE.MeshBasicMaterial({ map: vinylTex })
    );
    vinylMesh.position.set(-0.08, 0.19, 0.0);
    turntable.add(vinylMesh);

    // Brushed aluminum tonearm
    const toneBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.08, 12), brassMat);
    toneBase.position.set(0.34, 0.17, -0.18);
    turntable.add(toneBase);
    const toneArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.44, 8), new THREE.MeshLambertMaterial({ color: 0x9C9892 }));
    toneArm.rotation.z = Math.PI * 0.5;
    toneArm.rotation.y = -0.52;
    toneArm.position.set(0.18, 0.22, -0.02);
    turntable.add(toneArm);
    group.add(turntable);

    // 6. Twin Vintage Floorstanding Walnut Hi-Fi Speakers flanking the credenza symmetrically
    const leftSpk = buildVintageSpeaker(walnutWoodMat);
    leftSpk.spk.position.set(-1.78, -2.18, -2.68);
    leftSpk.spk.rotation.y = 0.20;
    group.add(leftSpk.spk);

    const rightSpk = buildVintageSpeaker(walnutWoodMat);
    rightSpk.spk.position.set(1.78, -2.18, -2.68);
    rightSpk.spk.rotation.y = -0.20;
    group.add(rightSpk.spk);

    // 7. Mid-Century Brass Mushroom Floor Lamp on left casting real tungsten warmth
    const lampGroup = new THREE.Group();
    lampGroup.position.set(-1.62, -2.18, -2.02);
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.07, 16), brassMat);
    lampBase.position.y = 0.035;
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 2.75, 10), brassMat);
    lampStem.position.y = 1.42;
    const lampShade = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: 0xF5C272, side: THREE.DoubleSide })
    );
    lampShade.position.y = 2.68;
    const lampHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xFFA84C,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    lampHalo.position.set(0, 2.62, 0.1);
    lampHalo.scale.set(2.2, 2.2, 1);
    lampGroup.add(lampBase, lampStem, lampShade, lampHalo);
    group.add(lampGroup);

    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        // Sky visible through the tall mid-century evening window!
        tmpZenith.setHex(0x091124)
          .lerp(new THREE.Color(0x2F5885), solar.dayFactor)
          .lerp(new THREE.Color(0x261B38), solar.twilightFactor * 0.65);
        tmpHorizon.setHex(0x1E2A42)
          .lerp(new THREE.Color(0xE2A56B), solar.twilightFactor * 0.85)
          .lerp(new THREE.Color(0xA4C2D8), solar.dayFactor * 0.75);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFD9A6).lerp(new THREE.Color(0x4C607E), solar.nightFactor * 0.75);
        skyMat.uniforms.uCloudShadow.value.setHex(0x1B2230);
        skyMat.uniforms.uCloudCover.value = 0.45;
        skyMat.uniforms.uRain.value = rain * 0.5;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.15 * solar.twilightFactor;
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;
        sceneFog.color.setHex(0x140C08);
        sceneFog.density = 0.022;

        // Spinning 33⅓ RPM vinyl LP record
        vinylMesh.rotation.y -= dt * (1.8 + energy * 1.1);

        // Subtle woofer excursion & warm analog receiver glow reacting to music
        const pulse = Math.sin(simTime * (5.5 + energy * 7.5)) * 0.018 * (0.25 + energy * 0.85);
        leftSpk.wooferGroup.position.z = 0.38 + pulse;
        rightSpk.wooferGroup.position.z = 0.38 + pulse;

        const tubeFlicker = 0.94 + 0.06 * Math.sin(simTime * 4.5);
        lampLight.intensity = (0.75 + 0.55 * solar.nightFactor) * tubeFlicker;
        lampHalo.material.opacity = (0.45 + 0.28 * solar.nightFactor) * tubeFlicker;
        dialGlow.material.opacity = (0.34 + 0.22 * energy) * tubeFlicker;

        // Warm golden floating dust motes in the lamp beam
        weather.mat.uniforms.uMode.value = 0.0;
        weather.mat.uniforms.uIntensity.value = 0.36 + energy * 0.18;
        weather.mat.uniforms.uWind.value = 0.12;
        weather.mat.uniforms.uColor.value.setHex(0xFFCF82);
        birds.update(dt, simTime, false, 0x111111, 0.0);
      }
    };
  };
})();
