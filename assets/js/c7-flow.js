/* R24 full-car pressure and steady velocity paths. All positions use the CFD axes. */
(() => {
  const path = "assets/img/motorsport/aero/";
  const groups = {
    combined: {title: "Combined", keys: ["W0", "HIGH", "A40"],
      labels: ["Straight", "Corner", "Braking"], note: "Adjusting both ends adds up to 2.56 kN over the straight setting."},
    front: {title: "Splitter only", keys: ["W0", "F1", "ZERO"],
      labels: ["Low", "Mid", "High"], note: "With the rear flap at 0°, switching from Low to High shifts front share from 41.9% to 71.2%."},
    rear: {title: "Rear flap only", keys: ["ZERO", "CLO", "HIGH", "A40"],
      labels: ["0°", "7.5°", "35°", "40°"], note: "With front aero set to High, raising the rear flap increases rear share from 28.8% to 65.7%."},
    balance: {title: "Balance limits", keys: ["REF", "ZERO"],
      labels: ["Rear bias", "Front bias"], note: "Front / rear split spans 34.2 / 65.8% to 71.2 / 28.8% across the seven cases."}
  };
  const views = {
    "Full car": [.93, .26, -2.76, .64, 3.58],
    "Splitter": [.63, .10, -.70, .34, 1.65],
    "Rear wing": [2.22, .33, -5.10, 1.16, 1.49],
    "Underbody": [1.56, -1.48, -2.56, .36, 3.12],
    "Wake": [2.83, .19, -5.12, .84, 1.93]
  };
  const force = n => Math.round(n).toLocaleString("en-US") + " N";
  const signed = n => (Math.abs(n) < .5 ? "" : n < 0 ? "−" : "+") + force(Math.abs(n));
  const share = v => 100 * v.front / (v.front + v.rear);
  const btn = (attr, name, title) => '<button type="button" ' + attr + '="' + name + '">' + title + '</button>';
  const commands = (items, attr) => items.map(x => btn(attr, x, x)).join("");

  // Each case is an inert, compressed array carried by a local script, including on file://.
  async function readField(key) {
    const script = document.createElement("script");
    script.src = path + "flow-view-" + key + ".js";
    try {
      await new Promise((ok, fail) => {
        script.onload = ok;
        script.onerror = () => fail(new Error("Field unavailable"));
        document.head.append(script);
      });
      const bytes = Uint8Array.from(atob(script.packed), c => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
      const data = await new Response(stream).arrayBuffer();
      const [n, faces, count] = new Uint32Array(data, 0, 3);
      if (12 + 8*n + 4*faces + 8*count !== data.byteLength) throw Error("Invalid field length");
      const vertices = new Int16Array(data, 12, 4*n);
      for (let i = 1; i < vertices.length; i++) if (i % n) vertices[i] += vertices[i-1];
      const indices = new Uint32Array(data, 12 + 8*n, faces);
      for (let i = 1; i < faces; i++) indices[i] += indices[i-1];
      const points = new Int16Array(data, 12 + 8*n + 4*faces);
      const rows = [], lines = [];
      let phase = 0, next = true, num = 0;
      for (let i = 0; i < points.length; i += 4) {
        if (!points[i+3]) { next = true; num++; continue; }
        if (num % 2) continue;
        const x = points[i]/2000, y = points[i+1]/2000, z = points[i+2]/2000, speed = points[i+3]/100;
        const j = rows.length;
        if (next) {
          phase = (num * .618034) % 1;
          next = false;
        } else {
          lines.push(j/5 - 1, j/5);
          phase += Math.hypot(x-rows[j-5], y-rows[j-4], z-rows[j-3]) / speed * 12.5;
        }
        rows.push(x, y, z, speed, phase);
      }
      return {vertices, indices, rows: new Float32Array(rows), lines: new Uint32Array(lines)};
    } finally {
      script.remove();
    }
  }

  function renderer(canvas, signal) {
    const gl = canvas.getContext("webgl2", {alpha:true, antialias:true});
    if (!gl || !window.DecompressionStream) return null;
    const source = "#version 300 es\nprecision highp float;\n";
    function program(vs, fs) {
      const p = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source + code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(p, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return p;
    }
    const camera = `
      layout(location=0) in vec3 xyz;
      uniform vec3 center, across, up, depth;
      uniform vec2 pan;
      vec4 project(vec3 pos) {
        vec3 q=pos-center;
        return vec4(vec2(dot(across,q),dot(up,q))+pan, dot(depth,q),1.);
      }`;
    const skin = program(camera + `
      layout(location=1) in float pressure;
      out vec3 world; out float pa;
      void main(){world=xyz/2000.;pa=pressure;gl_Position=project(world);}`, `
      in vec3 world; in float pa;
      uniform bool metal, sampleMode;
      out vec4 color;
      void main() {
        if(sampleMode){
          if(pa < -32767.) { color=vec4(0.); return; }
          float v=floor(pa+32768.5);
          color=vec4(floor(v/256.),mod(v,256.),0.,255.)/255.;
          return;
        }
        vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
        float a=clamp(pa/750.+2.,0.,4.);
        vec3 c=mix(vec3(.14,.24,.88),vec3(.02,.78,.98),min(a,1.));
        c=mix(c,vec3(.19,.86,.62),clamp(a-1.,0.,1.));
        c=mix(c,vec3(1.,.80,.22),clamp(a-2.,0.,1.));
        c=mix(c,vec3(1.,.19,.12),clamp(a-3.,0.,1.));
        float light=abs(dot(normal,normalize(vec3(.45,.83,.45))));
        if(metal) {
          c=vec3(.82,.82,.80);
          if(world.z< -4.9 && world.y>1.02)
            c=vec3(1.,.32,.28);
        }
        if(pa < -32767.) { color=vec4(vec3(.34,.36,.39)*(.61+.39*light),1.); return; }
        color=vec4(c*(metal?.38+.62*light:.69+.31*light),1.);
      }`);
    const air = program(camera + `
      layout(location=1) in float velocity; layout(location=2) in float phase;
      out float speed; out float tick; uniform float clock;
      void main(){speed=velocity;tick=phase-clock;gl_Position=project(xyz);gl_PointSize=2.5;}`, `
      in float speed; in float tick; uniform bool dots; out vec4 color;
      void main(){
        float k=pow(fract(tick),9.);
        if(dots && k<.69)discard;
        vec3 c=mix(vec3(.29,.51,1.),vec3(.17,.99,1.),smoothstep(0.,48.,speed));
        c=mix(c,vec3(1.,.91,.47),smoothstep(48.,80.,speed));
        color=vec4(c,.13+.64*k);
      }`);
    const body = gl.createVertexArray(), paths = gl.createVertexArray();
    const buffers = Array.from({length:4}, () => gl.createBuffer());
    const state = {metal:false, flow:true, play:!matchMedia("(prefers-reduced-motion: reduce)").matches,
      camera:"Full car", view:[...views["Full car"]], pan:[0,0], visible:false};
    const loc = (p, k) => gl.getUniformLocation(p, k);
    let size = null, timer = 0, frame = 0, prev = 0;
    function upload({vertices,indices,rows,lines}) {
      function buffer(i, data, target=gl.ARRAY_BUFFER) {
        gl.bindBuffer(target,buffers[i]);
        gl.bufferData(target,data,gl.STATIC_DRAW);
      }
      function attr(i, dim, type, stride, offset) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, dim, type, false, stride, offset);
      }
      gl.bindVertexArray(body);
      // Interleave the four decoded columns for the position and pressure attributes.
      const n=vertices.length/4, packed=new Int16Array(vertices.length);
      for (let i=0;i<n;i++) {
        packed[i*4]=vertices[i]; packed[i*4+1]=vertices[n+i];
        packed[i*4+2]=vertices[2*n+i]; packed[i*4+3]=vertices[3*n+i];
      }
      buffer(0, packed);
      attr(0,3,gl.SHORT,8,0);attr(1,1,gl.SHORT,8,6);
      buffer(1, indices, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(paths);
      buffer(2,rows);
      attr(0,3,gl.FLOAT,20,0);attr(1,1,gl.FLOAT,20,12);attr(2,1,gl.FLOAT,20,16);
      buffer(3,lines, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      size = [indices.length,lines.length,rows.length/5];
      draw();
      schedule();
    }
    function draw(probe=false) {
      if (!size || !canvas.clientWidth || !canvas.clientHeight) return;
      const dpr=Math.min(devicePixelRatio,1.65);
      const w=Math.round(canvas.clientWidth*dpr), h=Math.round(canvas.clientHeight*dpr);
      if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
      const [theta, tilt, z, y, radius]=state.view, r=radius*Math.max(1, w/h*(["Full car","Underbody"].includes(state.camera)?.41:.62));
      const cs=Math.cos(theta),sn=Math.sin(theta),co=Math.cos(tilt),si=Math.sin(tilt);
      function bind(p, va) {
        gl.useProgram(p);
        gl.bindVertexArray(va);
        gl.uniform3f(loc(p,"center"),0,y,z);
        gl.uniform3f(loc(p,"across"),cs/r,0,-sn/r);
        gl.uniform3f(loc(p,"up"),-sn*si*w/(r*h),co*w/(r*h),-cs*si*w/(r*h));
        gl.uniform3f(loc(p,"depth"),-sn*co*.08,-si*.08,-cs*co*.08);
        gl.uniform2fv(loc(p,"pan"),state.pan);
      }
      gl.viewport(0,0,w,h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      bind(skin,body);
      gl.uniform1i(loc(skin,"metal"),+state.metal);
      gl.uniform1i(loc(skin,"sampleMode"),+probe);
      gl.drawElements(gl.TRIANGLES,size[0],gl.UNSIGNED_INT,0);
      if(state.flow && !probe){
        bind(air,paths);
        gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
        gl.uniform1f(loc(air,"clock"),timer);
        gl.uniform1i(loc(air,"dots"),0);gl.drawElements(gl.LINES,size[1],gl.UNSIGNED_INT,0);
        gl.uniform1i(loc(air,"dots"),1);gl.drawArrays(gl.POINTS,0,size[2]);
        gl.depthMask(true);gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
    }
    function probe(x,y) {
      if(!size) return null;
      gl.disable(gl.DITHER);
      draw(true);
      const pixel=new Uint8Array(4);
      gl.readPixels(Math.floor(x*canvas.width),canvas.height-1-Math.floor(y*canvas.height),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      gl.enable(gl.DITHER);
      draw();
      return pixel[3]===255 ? pixel[0]*256+pixel[1]-32768 : null;
    }
    function schedule() {
      cancelAnimationFrame(frame);
      if (!signal.aborted && size && state.visible && state.flow && state.play && !document.hidden)
        frame = requestAnimationFrame(t => {
          if(t-prev>40){timer=(timer+Math.min(t-prev,100)*.00075)%1;prev=t;draw();}
          schedule();
        });
    }
    const resize = new ResizeObserver(() => draw());
    resize.observe(canvas);
    const watch = new IntersectionObserver(([entry]) => {
      state.visible=entry.isIntersecting;
      if(state.visible) draw();
      schedule();
    });
    watch.observe(canvas);
    document.addEventListener("visibilitychange",schedule,{signal});
    signal.addEventListener("abort",()=>{
      watch.disconnect();resize.disconnect();cancelAnimationFrame(frame);
      buffers.forEach(b=>gl.deleteBuffer(b));
      [body,paths].forEach(v=>gl.deleteVertexArray(v));
      [skin,air].forEach(p=>gl.deleteProgram(p));
    }, {once:true});
    return {state,upload,draw,probe,schedule};
  }

  window.C7Flow = (root, data, signal) => {
    const cases = data.cases;
    const q = s => root.querySelector(s);
    const all = s => [...root.querySelectorAll(s)];
    root.innerHTML = `
      <header><div><div class="eyebrow">C7 Grand Sport &nbsp; / &nbsp; Full-car CFD</div>
        <h2>Active aero in 3D</h2></div>
        <a class="jump" href="#lap-lab">See the lap simulation <span>↓</span></a></header>
      <div class="lead">I used active front aero and rear flap to vary total downforce from <b>2.70 to 5.27 kN</b>. Across seven settings, the front axle carried <b>34.2% to 71.2%</b> of the load.</div>
      <div class="frame">
        <div class="menu" role="group" aria-label="Control comparison">
          ${Object.entries(groups).map(([k,v]) => btn("data-group", k, v.title)).join("")}
        </div>
        <div class="workspace">
          <div class="viewer">
            <div class="viewport">
              <img class="fallback" hidden alt="">
              <canvas tabindex="0" aria-label="3D pressure field. Drag or use arrow keys to rotate, plus and minus to zoom. Click bodywork to probe gauge pressure."></canvas>
              <div class="overlay">STAR-CCM+ &nbsp; / &nbsp; 180 km/h &nbsp; / &nbsp; 0° yaw</div>
              <div class="tools">
                <button type="button" data-zoom=".8" aria-label="Zoom in">+</button>
                <button type="button" data-zoom="1.25" aria-label="Zoom out">−</button>
                <button type="button" class="reset" aria-label="Reset view">↺</button>
                <button type="button" class="full" aria-label="Expand view">⛶</button>
              </div>
              <div class="marker" hidden></div>
              <div class="status" role="status"></div>
              <div class="legends"><div class="pressure">Gauge pressure <i></i> −1,500 to +1,500 Pa</div>
                <div class="speed">Flow speed <i></i> 0 to 80 m/s</div></div>
            </div>
            <div class="camera" role="group" aria-label="Camera">${commands(Object.keys(views),"data-camera")}</div>
            <div class="options"><button type="button" data-toggle="metal">Solid body</button>
              <button type="button" data-toggle="flow">Streamlines</button><button type="button" data-toggle="play"></button></div>
            <p class="hint">Drag to orbit · Scroll or pinch to zoom · Tap the body to read pressure</p>
          </div>
          <div class="results">
            <div class="controls">
              <div class="small-label">Control state</div>
              <div class="states" role="group" aria-label="Solved positions"></div>
              <p class="explain"></p>
              <div class="snapshot"></div>
            </div>
            <div class="loads" aria-live="polite"></div>
          </div>
        </div>
      </div>
      <p class="privacy-note">The graphite front section is a simplified illustration. Local flow and pressure samples are withheld to protect the design. Loads come from the original CFD solutions.</p>
      <details><summary>All seven settings &amp; CFD method</summary>
        <div class="overflow"><table><thead><tr><th>Front aero</th><th>Rear flap</th><th>Front</th><th>Rear</th><th>Total</th><th>Front share</th><th>Drag</th></tr></thead>
        <tbody>${["W0","F1","ZERO","REF","CLO","HIGH","A40"].map(k=>{
          const c=cases[k];
          return '<tr>'+[c.frontLevel,c.rearAngle+"°",force(c.front),force(c.rear),force(c.front+c.rear),share(c).toFixed(1)+"%",force(c.drag)].map(x=>'<td>'+x+'</td>').join("")+'</tr>';
        }).join("")}</tbody></table></div>
        <p>R24 · Steady RANS at 50 m/s, zero yaw and fixed ride height, with moving ground and rotating wheel walls. The main wing stays fixed. Front and rear loads come from total vertical force and pitching moment. Positive values act downward.</p>
        <p>Only solved combinations are selectable. The ranges describe these cases, not mechanical limits. Pressure is projected onto a simplified surface. Tracers follow steady velocity samples and do not simulate flap motion. New aero loads have not been measured on track.</p>
      </details>`;
    let scene;
    try { scene=renderer(q("canvas"),signal); } catch(e) { console.warn(e); }
    let group, current, seq=0;
    const cache = new Map();
    const mark = q(".marker"), canvas=q("canvas"), viewer=q(".viewer");
    const pressed = (selector, value) => all("[" + selector + "]").forEach(b=>
      b.setAttribute("aria-pressed",String(b.getAttribute(selector)===value)));
    function fallback() {
      viewer.classList.add("static");
      q(".fallback").hidden=false;
      q(".fallback").src=path+"view-"+current+".webp";
      q(".fallback").alt="Simulated pressure and streamlines for "+cases[current].frontLevel+" front aero / rear flap "+cases[current].rearAngle+"°";
      q(".hint").textContent="Static CFD view · Select a different setting to compare loads.";
      q(".status").textContent="";
      q(".pressure").hidden=q(".speed").hidden=false;
    }
    async function loadCase(key) {
      const order=++seq;
      if(!scene) return fallback();
      mark.hidden=true;
      q(".status").textContent="Loading flow field…";
      canvas.style.visibility="hidden";
      try {
        if(!cache.has(key)) cache.set(key,readField(key));
        const field=await cache.get(key);
        if(order!==seq || signal.aborted) return;
        // Keep only two decoded fields for quick A/B comparisons on phones.
        cache.delete(key);cache.set(key,field);
        while(cache.size>2) cache.delete(cache.keys().next().value);
        viewer.classList.remove("static");
        q(".fallback").hidden=true;
        canvas.style.visibility="";
        scene.upload(field);
        q(".status").textContent="";
        refresh();
      } catch(e) {
        cache.delete(key);
        if(order===seq && !signal.aborted) fallback();
      }
    }
    function select(key) {
      const g=groups[group], c=cases[key], ref=cases[g.keys[0]];
      const diff=share(c)-share(ref);
      const total=c.front+c.rear;
      pressed("data-key",key);
      q(".snapshot").innerHTML=`<b>${force(total)}</b><span class="front">F ${share(c).toFixed(1)}%</span><span class="rear">R ${(100-share(c)).toFixed(1)}%</span>`;
      q(".loads").innerHTML=`
        <div class="axes"><div>Front aero <b>${c.frontLevel}</b></div><div>Rear flap <b>${c.rearAngle}°</b></div></div>
        <div class="total"><span>Downforce</span><strong>${force(total)}</strong></div>
        <div class="balance"><i style="width:${share(c)}%"></i></div>
        <div class="axles">
          <div>Front <b>${share(c).toFixed(1)}%</b><strong>${force(c.front)}</strong></div>
          <div>Rear <b>${(100-share(c)).toFixed(1)}%</b><strong>${force(c.rear)}</strong></div>
        </div>
        <div class="drag">Drag <b>${force(c.drag)}</b></div>
        <div class="delta"><div class="small-label">Change vs ${g.labels[0]} · ${signed(total-ref.front-ref.rear)} total</div>
          <span>Front <b>${signed(c.front-ref.front)}</b></span>
          <span>Rear <b>${signed(c.rear-ref.rear)}</b></span>
          <span>Front share <b>${diff>0?"+":""}${diff.toFixed(1)} pp</b></span>
        </div>`;
      if(current!==key) { current=key; loadCase(key); }
    }
    function choose(name) {
      group=name;
      const g=groups[name];
      pressed("data-group",name);
      q(".states").innerHTML=g.keys.map((k,i)=>btn("data-key",k,g.labels[i])).join("");
      q(".explain").textContent=g.note;
      select(name==="combined"?"HIGH":g.keys.at(-1));
    }
    q(".menu").onclick=e=>{if(e.target.dataset.group)choose(e.target.dataset.group);};
    q(".states").onclick=e=>{if(e.target.dataset.key)select(e.target.dataset.key);};
    choose("combined");
    if(!scene)return;
    const s=scene.state;
    function refresh() {
      mark.hidden=true;
      pressed("data-camera",s.camera);
      q(".speed").hidden=!s.flow;
      q(".pressure").hidden=s.metal;
      q('[data-toggle="play"]').textContent=s.play?"Pause flow":"Play flow";
      q('[data-toggle="play"]').disabled=!s.flow;
      all("[data-toggle]").forEach(b=>{
        if (b.dataset.toggle!=="play") b.setAttribute("aria-pressed",String(s[b.dataset.toggle]));
      });
      scene.draw();scene.schedule();
    }
    function camera(name){
      s.camera=name;s.view=[...views[name]];s.pan=[0,0];refresh();
    }
    function zoom(factor){
      s.view[4]=Math.max(.28,Math.min(8,s.view[4]*factor));
      mark.hidden=true;
      scene.draw();
    }
    function orbit(dx,dy) {
      s.view[0]-=dx*.008;
      s.view[1]=Math.max(-1.566,Math.min(1.566,s.view[1]+dy*.008));
      mark.hidden=true;
      scene.draw();
    }
    viewer.onclick=e=>{
      const {camera:name,toggle,zoom:factor}=e.target.dataset;
      if(name)camera(name);
      if(toggle){s[toggle]=!s[toggle];refresh();}
      if(factor)zoom(+factor);
      if(e.target.closest(".reset"))camera("Full car");
      if(e.target.closest(".full")) {
        if(document.fullscreenElement) document.exitFullscreen();
        else if(viewer.requestFullscreen) viewer.requestFullscreen().catch(()=>viewer.classList.toggle("expanded"));
        else viewer.classList.toggle("expanded");
      }
    };
    viewer.onkeydown=e=>{ if(e.key==="Escape")viewer.classList.remove("expanded"); };
    const active=new Map();
    const distance=()=>{const [a,b]=[...active.values()];return Math.hypot(a.x-b.x,a.y-b.y);};
    let moved=0;
    canvas.onpointerdown=e=>{
      canvas.setPointerCapture(e.pointerId);
      active.set(e.pointerId,{x:e.clientX,y:e.clientY});
      moved=active.size>1?100:0;
    };
    canvas.onpointermove=e=>{
      const p=active.get(e.pointerId);
      if(!p)return;
      const old=active.size===2?distance():0,dx=e.clientX-p.x,dy=e.clientY-p.y;
      p.x=e.clientX;p.y=e.clientY;moved+=Math.hypot(dx,dy);
      if(old>0) zoom(old/Math.max(1,distance()));
      else if(e.shiftKey){
        s.pan[0]+=2*dx/canvas.clientWidth;s.pan[1]-=2*dy/canvas.clientHeight;
        mark.hidden=true;scene.draw();
      } else if(moved>3)orbit(dx,dy);
    };
    canvas.onpointercancel=canvas.onlostpointercapture=e=>active.delete(e.pointerId);
    canvas.onpointerup=e=>{
      active.delete(e.pointerId);
      if(moved>4)return;
      const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
      const value=scene.probe(x,y);
      mark.hidden=value===null;
      if(value!==null){
        mark.style.left=x*100+"%";mark.style.top=y*100+"%";
        mark.classList.toggle("flip",x>.68);
        mark.textContent="≈ "+value.toLocaleString("en-US")+" Pa";
      }
    };
    canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(.001*e.deltaY));};
    canvas.onkeydown=e=>{
      const arrow={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[e.key];
      if(arrow)orbit(...arrow);
      else if(e.key==="+"||e.key==="=")zoom(.8);
      else if(e.key==="-")zoom(1.25);
      else return;
      e.preventDefault();
    };
    canvas.addEventListener("webglcontextlost",()=>{seq++;scene=null;fallback();});
    refresh();
  };
})();
