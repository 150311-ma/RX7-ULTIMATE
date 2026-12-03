/* ============================================================
 * RX7 ULTIMATE - 渲染增强
 * 后处理 Bloom + 雨 + 车灯 + 轮胎痕迹 + 阴影强化
 * 全部用 Three.js r147 核心 API，无外部依赖，可离线。
 * ============================================================ */

var RX7Render = (function () {
  var rt = null, postScene = null, postCam = null, postMat = null;
  var rain = null, rainVel = null, skid = null, skidData = null, skidIdx = 0;
  var headlamps = [], tailLamps = [];
  var w = innerWidth, h = innerHeight;
  var dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  function makePost() {
    var scale = matchMedia('(pointer:coarse)').matches ? 0.75 : 1;
    w = Math.max(2, Math.floor(innerWidth * dpr * scale));
    h = Math.max(2, Math.floor(innerHeight * dpr * scale));
    rt = new T.WebGLRenderTarget(w, h, {
      minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat
    });
    postScene = new T.Scene();
    postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postMat = new T.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: rt.texture },
        uRes: { value: new T.Vector2(w, h) },
        uBloom: { value: RX7_CFG.bloom ? 0.62 : 0.0 }
      },
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader: [
        'uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uBloom;',
        'varying vec2 vUv;',
        'float wt(float i){ float a=abs(i);',
        ' if(a<0.5) return 0.227; if(a<1.5) return 0.194;',
        ' if(a<2.5) return 0.121; if(a<3.5) return 0.054; return 0.016; }',
        'void main(){',
        ' vec3 c = texture2D(tDiffuse, vUv).rgb;',
        ' vec2 px = 1.0/uRes; vec3 b = vec3(0.0);',
        ' for(int i=-4;i<=4;i++){',
        '   float fi=float(i);',
        '   vec3 s1=texture2D(tDiffuse, vUv+vec2(fi*px.x*1.7,0.0)).rgb;',
        '   vec3 s2=texture2D(tDiffuse, vUv+vec2(0.0,fi*px.y*1.7)).rgb;',
        '   b += max(s1-vec3(0.78),vec3(0.0))*wt(fi);',
        '   b += max(s2-vec3(0.78),vec3(0.0))*wt(fi);',
        ' }',
        ' b *= 0.5;',
        ' gl_FragColor = vec4(c + b*uBloom, 1.0);',
        '}'
      ].join('\n')
    });
    postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), postMat));
  }

  function makeRain() {
    var COUNT = 1400;
    var pos = new Float32Array(COUNT * 3);
    rainVel = new Float32Array(COUNT);
    for (var i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 40;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      rainVel[i] = 28 + Math.random() * 18;
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    var m = new T.PointsMaterial({
      color: 0xbfe6ff, size: 0.16, transparent: true, opacity: 0.55,
      depthWrite: false, sizeAttenuation: true
    });
    rain = new T.Points(g, m);
    rain.frustumCulled = false;
    rain.visible = false;
    scene.add(rain);
  }

  function makeLamps() {
    // 车头 +Z 为前进方向
    [-0.62, 0.62].forEach(function (x) {
      var sp = new T.SpotLight(0xfff4dd, 0, 90, Math.PI / 7, 0.45, 1.2);
      sp.position.set(x, 0.62, 2.45);
      sp.target.position.set(x, 0.18, 42);
      carRoot.add(sp);
      carRoot.add(sp.target);
      headlamps.push(sp);
      var bulb = new T.Mesh(
        new T.SphereGeometry(0.11, 8, 6),
        new T.MeshBasicMaterial({ color: 0xfff4cc })
      );
      bulb.position.set(x, 0.62, 2.5);
      carRoot.add(bulb);
    });
    [-0.68, 0.68].forEach(function (x) {
      var tl = new T.Mesh(
        new T.BoxGeometry(0.30, 0.11, 0.05),
        new T.MeshBasicMaterial({ color: 0xff2020 })
      );
      tl.position.set(x, 0.62, -2.6);
      carRoot.add(tl);
      tailLamps.push(tl);
    });
  }

  function makeSkid() {
    var MAX = 180;
    var geo = new T.BoxGeometry(0.24, 0.02, 0.9);
    var mat = new T.MeshBasicMaterial({ color: 0x16191c, transparent: true, opacity: 0.42 });
    skid = new T.InstancedMesh(geo, mat, MAX);
    skid.frustumCulled = false;
    skid.count = MAX;
    var d = new T.Object3D();
    d.position.set(0, -9999, 0); d.updateMatrix();
    for (var i = 0; i < MAX; i++) skid.setMatrixAt(i, d.matrix);
    skidData = new Array(MAX).fill(null);
    scene.add(skid);
  }

  function dropSkid(x, y, z, yaw) {
    var d = new T.Object3D();
    d.position.set(x, y + 0.03, z);
    d.rotation.set(0, yaw, 0);
    d.updateMatrix();
    skid.setMatrixAt(skidIdx, d.matrix);
    skid.instanceMatrix.needsUpdate = true;
    skidIdx = (skidIdx + 1) % skid.count;
  }

  return {
    init: function () {
      if (RX7_CFG.shadows) {
        sunLight.shadow.mapSize.set(2048, 2048);
        sunLight.shadow.camera.left = -60;
        sunLight.shadow.camera.right = 60;
        sunLight.shadow.camera.top = 60;
        sunLight.shadow.camera.bottom = -60;
        sunLight.shadow.bias = -0.00020;
        sunLight.shadow.normalBias = 0.020;
      }
      makePost();
      makeRain();
      makeLamps();
      makeSkid();
      addEventListener('keydown', function (e) {
        if (e.code === 'KeyY') {
          RX7_CFG.rain = !RX7_CFG.rain;
          rain.visible = RX7_CFG.rain;
          toast('雨效 · ' + (RX7_CFG.rain ? 'ON' : 'OFF'));
        }
        if (e.code === 'KeyB') {
          RX7_CFG.bloom = !RX7_CFG.bloom;
          postMat.uniforms.uBloom.value = RX7_CFG.bloom ? 0.62 : 0.0;
          toast('泛光 · ' + (RX7_CFG.bloom ? 'ON' : 'OFF'));
        }
      });
    },
    update: function (dt, slip) {
      // 车灯亮度：清晨/黄昏自动点亮
      var on = (timeIdx === 0 || timeIdx === 2) ? 2.2 : 0;
      for (var i = 0; i < headlamps.length; i++) headlamps[i].intensity = on;
      for (var t = 0; t < tailLamps.length; t++) {
        tailLamps[t].material.color.setHex(ctrl.brk > 0.2 ? 0xff4040 : 0x991111);
      }
      if (rain && rain.visible) {
        var pa = rain.geometry.getAttribute('position');
        for (var j = 0; j < pa.count; j++) {
          var y = pa.getY(j) - rainVel[j] * dt;
          var x = pa.getX(j), z = pa.getZ(j);
          if (y < camera.position.y - 6) {
            y = camera.position.y + 32;
            x = camera.position.x + (Math.random() - 0.5) * 90;
            z = camera.position.z + (Math.random() - 0.5) * 90;
          }
          pa.setY(j, y); pa.setX(j, x); pa.setZ(j, z);
        }
        pa.needsUpdate = true;
        rain.position.set(0, 0, 0);
      }
      if (slip > 2.6 && car.speed > 5) {
        var side = Math.cos(car.yaw), sideZ = -Math.sin(car.yaw);
        [-0.75, 0.75].forEach(function (o) {
          dropSkid(car.x + side * o, carRoot.position.y, car.z + sideZ * o, car.yaw);
        });
      }
    },
    render: function () {
      if (!rt) { renderer.render(scene, camera); return; }
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
    resize: function () {
      if (!rt) return;
      var scale = matchMedia('(pointer:coarse)').matches ? 0.75 : 1;
      w = Math.max(2, Math.floor(innerWidth * dpr * scale));
      h = Math.max(2, Math.floor(innerHeight * dpr * scale));
      rt.setSize(w, h);
      postMat.uniforms.uRes.value.set(w, h);
    }
  };
})();
