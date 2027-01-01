/* Local CONVERGE snapshots. The mesh, paths and section samples share one
   coordinate system (millimetres). Everything is projected in the browser. */
(() => {
  "use strict";
  const vars = {
    speed: ["Speed", "m/s", 3],
    pressure: ["Static pressure", "kPa abs.", 4],
    temperature: ["Temperature", "K", 5],
    tke: ["Turbulent kinetic energy", "m²/s²", 6]
  };
  const clamp = (v,lo,hi) => Math.min(hi,Math.max(lo,v));
  const len = Math.hypot;
  const tip = 76.2;
  const radians = Math.PI / 180;
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const normal = (a,b,c) => {
    const u = b.map((v,i) => v-a[i]), v = c.map((w,i) => w-a[i]);
    const n = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const mag = len(...n) * (n[1]*a[1] + n[2]*a[2] < 0 ? -1 : 1);
    return n.map(v => v / (mag || 1));
  };
  const setup = (canvas, w, h, dpr) => {
    const width = Math.ceil(w*dpr), height = Math.ceil(h*dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width=width;
      canvas.height=height;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.lineCap = ctx.lineJoin = "round";
    return ctx;
  };
  function segment(ctx,a,b,color,width) {
    ctx.beginPath();
    ctx.moveTo(a[0],a[1]);
    ctx.lineTo(b[0],b[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  // Project frozen 3D geometry onto an orthographic camera plane. All camera
  // changes reproject the actual vertices and paths, including the section map.
  function camera(w,h,yaw,pitch,zoom) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const ce = Math.cos(pitch), se = Math.sin(pitch);
    const right = [ca,sa,0], down = [sa*se,-ca*se,-ce], eye = [sa*ce,-ca*ce,se];
    const fit = (u,n) => n / (Math.abs(u)*158.75 + Math.sqrt(Math.max(0,1-u*u))*26);
    const k = zoom * Math.min(fit(ca,w*.92),fit(down[0],h*.83),w/88);
    const project = p => [
      w/2 + (dot(right,p)-85*right[0])*k,
      h/2 + (dot(down,p)-85*down[0])*k,
      dot(eye,p)*k
    ];
    return {right,down,eye,project,k};
  }

  function palette(colors, levels) {
    const rgb = colors.map(c => c.match(/[0-9a-f]{2}/gi).map(k=>parseInt(k,16)));
    const index = value => {
      let i=0;
      while (i<levels.length-2 && value>levels[i+1]) i++;
      return 16*i+Math.round(16*clamp((value-levels[i])/(levels[i+1]-levels[i]),0,1));
    };
    const lut = Array.from({length:(rgb.length-1)*16+1},(_,j)=>{
      const i = Math.min(rgb.length-2,Math.floor(j/16));
      return rgb[i].map((v,k)=>Math.round(v+(rgb[i+1][k]-v)*(j/16-i)));
    });
    return {index, lut, css:lut.map(c=>"rgb("+c.join(",")+")")};
  }

  function paths(lines) {
    return lines.filter(line=>line.points.length>1).map(({points,jet},id) => {
      // Integrate elapsed milliseconds from arc length and local speed. A
      // tracer follows a frozen streamline and does not replay a transient.
      const t = [0];
      for (let i=1;i<points.length;i++) {
        const p=points[i-1], q=points[i];
        const ds=len(q[0]-p[0],q[1]-p[1],q[2]-p[2]);
        t.push(t[i-1]+ds/Math.max(1e-6,(p[3]+q[3])/2));
      }
      return {points,jet,t,total:t.at(-1),seed:(id*.61803398875)%1};
    }).filter(line => line.total>0);
  }

  class IntakeFlow extends HTMLElement {
    get condition() {return this.run || "on";}
    set condition(v) {
      if ((v==="on"||v==="off") && v!==this.run) {this.run=v;this.update();}
    }
    get field() {return this.variable || "speed";}
    set field(v) {
      if (Object.hasOwn(vars,v) && v!==this.variable) {this.variable=v;this.update();}
    }
    connectedCallback() {
      if (this.observer) {
        this.motionPreference.addEventListener("change",this.reduce);
        this.observer.observe(this.stage);
        this.visibility.observe(this);
        return;
      }
      const data = this.data = window.INTAKE_3D;
      if (!data) {
        this.textContent = "The 3D fields could not load. The longitudinal section is still available.";
        return;
      }
      this.innerHTML = `
        <div class="flowbox">
          <div class="flow-choices">
            <div role="group" aria-label="3D injection condition">
              <button data-flow-condition="off">No injection</button><button data-flow-condition="on">50 psig</button>
            </div>
            <div role="group" aria-label="3D flow variable">
              <button data-flow-field="speed">Speed</button><button data-flow-field="pressure">Pressure</button><button data-flow-field="temperature">Temperature</button><button data-flow-field="tke" aria-label="Turbulent kinetic energy" title="Turbulent kinetic energy">TKE</button>
            </div>
          </div>
          <div class="flow-body">
            <div class="flow-world">
              <div class="flow-stage">
                <canvas class="geometry" tabindex="0" role="img" aria-label="Intake streamlines. Drag or use the arrow keys to rotate, plus and minus to zoom, Home to reset."></canvas>
                <canvas class="motion" aria-hidden="true"></canvas>
                <i class="projected-probe" aria-hidden="true"></i>
              </div>
              <div class="flow-tools">
                <span>Drag to rotate</span>
                <div role="group" aria-label="View controls">
                  <button class="play"></button>
                  <button class="smaller" aria-label="Zoom out">−</button><button class="larger" aria-label="Zoom in">+</button>
                  <button class="reset">Reset view</button>
                </div>
              </div>
            </div>
            <div class="flow-cut">
              <div class="flow-map">
                <canvas tabindex="0" role="img" aria-label="Runner section. Tap or use arrow keys to sample a cell. Horizontal Y, vertical Z."></canvas>
                <i aria-hidden="true"></i>
              </div>
              <div class="flow-values">
                <p class="plane-title">Transverse section</p>
                <p class="cell-readout"></p>
                <p class="cell-compare"></p>
                <p class="cell-location"></p>
                <p class="cell-hint">Tap the section to probe</p>
              </div>
            </div>
          </div>
          <div class="flow-instruments">
            <div class="flow-color">
              <p class="flow-unit"></p>
              <div class="flow-gradient"></div>
              <div class="flow-levels"></div>
            </div>
            <label class="flow-slide">
              <span>Distance from nozzle tip <b></b></span>
              <input type="range" min="0" step="1" aria-label="Section distance from nozzle tip">
              <span class="flow-range"></span>
            </label>
          </div>
        </div>
        <div class="flow-caption">
          <span>Streamlines follow the final velocity field. Dots show flow direction in slow motion. Line density does not measure mass flow.</span>
          <span class="flow-frame"></span>
        </div>`;
      const find = s => this.querySelector(s);
      this.find=find;
      this.stage=find(".flow-stage");
      this.view=find(".geometry");
      this.map=find(".flow-map canvas");
      this.slider=find(".flow-slide input");
      this.mesh=data.triangles.map(([i,j,k,wall])=>({i,j,k,wall,
        n:normal(data.vertices[i],data.vertices[j],data.vertices[k])}));
      this.pathSets={on:paths(data.on.lines),off:paths(data.off.lines)};
      this.ramps=this.makeRamps(data);
      this.slider.max=data.xs.length-1;
      this.slider.value=Math.round((data.xs.length-1)*.47);
      this.pos = [Math.floor(data.size/2),Math.floor(data.size/2)];
      this.slider.addEventListener("input",()=>this.cut());
      find(".flow-range").innerHTML=[data.xs[0],data.xs.at(-1)].map(x=>"<span>"+Math.round(x-tip)+" mm</span>").join("");
      for (const prop of ["condition","field"]) {
        const attr="data-flow-"+prop;
        this.querySelectorAll("["+attr+"]").forEach(button=>button.addEventListener("click",()=>{
          this[prop]=button.getAttribute(attr);
          this.dispatchEvent(new CustomEvent(prop+"change",{bubbles:true,detail:this[prop]}));
        }));
      }
      this.elapsed=0;
      this.reset();
      this.controls();
      this.observer=new ResizeObserver(()=>this.draw());
      this.observer.observe(this.stage);
      this.visibility=new IntersectionObserver(([entry])=>{
        this.visible=entry.isIntersecting;
        this.animate();
      });
      this.visibility.observe(this);
      this.update();
    }
    disconnectedCallback() {
      this.visible=false;
      this.observer?.disconnect();
      this.visibility?.disconnect();
      this.motionPreference?.removeEventListener("change",this.reduce);
      cancelAnimationFrame(this.frame);
      cancelAnimationFrame(this.redraw);
      this.frame=this.redraw=0;
    }
    update() {
      if (!this.stage) return;
      for (const prop of ["condition","field"]) {
        const attr="data-flow-"+prop;
        this.querySelectorAll("["+attr+"]").forEach(b=>b.setAttribute("aria-pressed",b.getAttribute(attr)===this[prop]));
      }
      const data = this.startup?.active ? this.startup.data : this.data;
      const [title,unit] = vars[this.field];
      this.find(".flow-unit").textContent=title+" · "+unit;
      this.find(".flow-gradient").style.background="linear-gradient(90deg,"+data.colors.join(",")+")";
      this.find(".flow-levels").replaceChildren(...data.levels[this.field].map((v,i,levels)=>{
        const s = document.createElement("span");
        s.textContent=v;
        s.style.left=i*100/(levels.length-1)+"%";
        return s;
      }));
      if (this.startup?.active) {
        this.startup.showField();
        return;
      }
      this.find(".flow-frame").textContent=(this.condition==="on"?"50 psig":"No injection")+" · "+
        data[this.condition].ms.toFixed(3)+" ms · 4 mm RNG k–ε";
      this.cut();
    }
    cut() {
      const d=this.data, n=d.size, i=this.slider.valueAsNumber;
      this.x = d.xs[i];
      this.values=d[this.condition].slices[i][this.field];
      const distance=Number((this.x-tip).toFixed(2))+" mm";
      this.find(".flow-instruments .flow-slide b").textContent=distance;
      this.slider.setAttribute("aria-valuetext",distance+" from nozzle tip");
      this.map.width=this.map.height=n;
      const ctx=this.map.getContext("2d"), pixels=ctx.createImageData(n,n);
      const {lut,index}=this.ramps[this.field];
      // Data rows increase from negative to positive Z, opposite canvas rows.
      for (let j=0;j<n*n;j++) {
        const value=this.values[j];
        if (!Number.isFinite(value)) continue;
        const offset=((n-1-Math.floor(j/n))*n+j%n)*4;
        pixels.data.set(lut[index(value)],offset);
        pixels.data[offset+3]=255;
      }
      ctx.putImageData(pixels,0,0);
      // A location at the wall may be outside the next slice's fluid mask.
      if (!Number.isFinite(this.values[this.pos[1]*n+this.pos[0]])) {
        this.pos=[Math.floor(n/2),Math.floor(n/2)];
      }
      this.inspect(...this.pos);
      this.schedule();
    }
    inspect(col,row) {
      const {size:n,extent}=this.data;
      const value=this.values[row*n+col];
      if (col<0||row<0||col>=n||row>=n||!Number.isFinite(value)) return;
      this.pos=[col,row];
      const marker=this.find(".flow-map i");
      marker.style.left=(col+.5)*100/n+"%";
      marker.style.top=100-(row+.5)*100/n+"%";
      const loc=v=>(extent*((v+.5)*2/n-1)).toFixed(2).replace("-","−");
      const text=value.toFixed(1)+" "+vars[this.field][1];
      const axes="Y "+loc(col)+" · Z "+loc(row)+" mm";
      const other=this.condition==="on"?"off":"on";
      const reference=this.data[other].slices[this.slider.valueAsNumber][this.field][row*n+col];
      const comparison=Number.isFinite(reference) ?
        (other==="off"?"Off":"50 psig")+" · "+reference.toFixed(1)+" "+vars[this.field][1] : "";
      this.find(".cell-readout").textContent=text;
      this.find(".cell-compare").textContent=comparison;
      this.find(".cell-location").textContent=axes;
      this.map.setAttribute("aria-label",vars[this.field][0]+" "+text+". "+comparison+". "+axes+". Tap or use arrow keys to sample the section. Home returns to center.");
      this.projectProbe();
    }
    projectProbe() {
      if (!this.project) return;
      const {size,extent}=this.data;
      const yz=this.pos.map(v=>extent*((v+.5)*2/size-1));
      const [x,y]=this.project([this.x,...yz]);
      const marker=this.find(".projected-probe");
      marker.style.left=x+"px";
      marker.style.top=y+"px";
    }
    reset() {
      this.yaw=33*radians;
      this.pitch=18*radians;
      this.zoom=1;
      this.schedule();
    }
    controls() {
      const find=this.find;
      const zoom=scale=>{this.zoom=clamp(this.zoom*scale,.62,3.2);this.schedule();};
      const turn=(dx,dy)=>{
        this.yaw+=dx;
        this.pitch=clamp(this.pitch+dy,-1.52,1.52);
        this.schedule();
      };
      const play=playing=>{
        this.playing=playing;
        const b=find(".play");
        b.textContent=playing?"Pause":"Play";
        b.setAttribute("aria-label",b.textContent+" flow markers");
        this.animate();
      };
      const reduced=matchMedia("(prefers-reduced-motion: reduce)");
      play(!reduced.matches);
      this.motionPreference=reduced;
      this.reduce=()=>{if (reduced.matches) play(false);};
      reduced.addEventListener("change",this.reduce);
      find(".play").onclick=()=>play(!this.playing);
      find(".reset").onclick=()=>this.reset();
      find(".larger").onclick=()=>zoom(1.22);
      find(".smaller").onclick=()=>zoom(1/1.22);
      const arrows={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowRight:[1,0],ArrowLeft:[-1,0]};
      this.view.onkeydown=e=>{
        const dir=arrows[e.key];
        if (dir) turn(dir[0]*.125,dir[1]*.125);
        else if (e.key==="="||e.key==="+") zoom(1.15);
        else if (e.key==="-") zoom(1/1.15);
        else if (e.key==="Home") this.reset();
        else return;
        e.preventDefault();
      };
      const active=new Map();
      const span=()=>{
        const [a,b]=active.values();
        return len(a[0]-b[0],a[1]-b[1]);
      };
      this.view.onpointerdown=e=>{
        this.view.setPointerCapture(e.pointerId);
        active.set(e.pointerId,[e.clientX,e.clientY]);
      };
      this.view.onpointermove=e=>{
        const last=active.get(e.pointerId);
        if (!last) return;
        const before=active.size===2 ? span() : 0;
        active.set(e.pointerId,[e.clientX,e.clientY]);
        if (active.size===1) turn((e.clientX-last[0])*.008,(last[1]-e.clientY)*.008);
        else if (before>0) zoom(span()/before);
      };
      this.view.onlostpointercapture=e=>active.delete(e.pointerId);
      this.view.addEventListener("wheel",e=>{
        if (document.activeElement!==this.view && !e.ctrlKey) return;
        e.preventDefault();
        zoom(Math.exp(-.001*e.deltaY));
      },{passive:false});
      this.map.onpointerdown=this.map.onpointermove=e=>{
        const box=this.map.getBoundingClientRect();
        const n=this.data.size;
        this.inspect(Math.floor(n*(e.clientX-box.left)/box.width),Math.floor(n*(box.bottom-e.clientY)/box.height));
      };
      this.map.onkeydown=e=>{
        const dir=arrows[e.key];
        if (!dir && e.key!=="Home") return;
        e.preventDefault();
        if (dir) this.inspect(this.pos[0]+dir[0],this.pos[1]+dir[1]);
        else this.inspect(...[0,0].map(()=>Math.floor(this.data.size/2)));
      };
    }
    schedule() {
      if (!this.redraw) this.redraw=requestAnimationFrame(()=>{this.redraw=0;this.draw();});
    }
    makeRamps(data) {
      return Object.fromEntries(Object.keys(vars).map(k=>[k,palette(data.colors,data.levels[k])]));
    }
    travelTimes(lines) { return paths(lines); }

    draw() {
      const w=this.stage.clientWidth, h=this.stage.clientHeight;
      if (!w || !h) return;
      const ratio=Math.min(window.devicePixelRatio||1,2);
      const ctx=setup(this.view,w,h,ratio);
      const cam=camera(w,h,this.yaw,this.pitch,this.zoom);
      const {eye,down,right,project,k}=cam;
      this.project=project;
      const replay=this.startup?.active ? this.startup : null;
      if (!replay) this.projectProbe();
      const points=this.data.vertices.map(project);
      const shell=(front)=>{
        for (const {i,j,k,n,wall} of this.mesh) {
          const face=dot(n,eye);
          if ((face>0)!==front) continue;
          const tube=wall===3;
          const rim=(1-Math.abs(face))**2;
          const light=Math.max(0,-dot(n,down)*.83+dot(n,right)*.12+face*.46);
          const glint=light**22;
          const strength=Math.round(92*light+84*glint+35*rim);
          const alpha=tube ? .045+.28*rim+.17*glint : .29+.36*rim+.45*glint;
          const a=points[i],b=points[j],c=points[k];
          ctx.beginPath();
          ctx.moveTo(a[0],a[1]);
          ctx.lineTo(b[0],b[1]);
          ctx.lineTo(c[0],c[1]);
          ctx.closePath();
          ctx.fillStyle="rgba("+(61+strength)+","+(99+strength)+","+(130+strength)+","+alpha+")";
          ctx.fill();
          ctx.strokeStyle=tube?"#bee5ff22":"#daeaff18";
          ctx.lineWidth=.5;
          ctx.stroke();
        }
      };
      shell(false);
      if (replay) replay.drawPlane(ctx,cam);
      const ramp=(replay || this).ramps[this.field];
      const field=vars[this.field][2];
      const groups=new Map();
      const lines=replay ? replay.lines : this.pathSets[this.condition];
      this.projected=lines.map(line=>{
        const xyz=line.points.map(project);
        let prev=0;
        for (let i=1;i<xyz.length;i++) {
          const a=xyz[prev],b=xyz[i];
          if (i!==xyz.length-1 && len(b[0]-a[0],b[1]-a[1])<1.4) continue;
          const v=(line.points[prev][field]+line.points[i][field])/2;
          const color=ramp.index(v);
          const key=color+(line.jet?1000:0);
          if (!groups.has(key)) groups.set(key,{path:new Path2D(),color:ramp.css[color],jet:line.jet});
          const path=groups.get(key).path;
          path.moveTo(a[0],a[1]);
          path.lineTo(b[0],b[1]);
          prev=i;
        }
        return {...line,xyz};
      });
      // Discrete color bins refer to the same legend as the transverse samples.
      for (const {path,color,jet} of [...groups.values()].sort((a,b)=>a.jet-b.jet)) {
        ctx.globalAlpha=jet ? .90 : .70;
        ctx.lineWidth=clamp(k*(jet ? .34 : .23),jet ? 1.45 : .85,jet ? 4.4 : 2.8);
        ctx.strokeStyle=color;
        ctx.stroke(path);
      }
      ctx.globalAlpha=1;
      shell(true);
      if (replay) {
        this.motion=setup(this.find(".motion"),w,h,ratio);
        this.ticks(w,h,cam,ctx);
        if (replay.playing && !this.motionPreference.matches) this.paint();
        return;
      }
      // Preserve the true orientation of the YZ section as the camera orbits.
      const center=project([this.x,0,0]);
      const r=this.data.extent*k;
      ctx.save();
      ctx.translate(center[0],center[1]);
      ctx.transform(right[1],down[1],-right[2],-down[2],0,0);
      ctx.globalAlpha=.81;
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(this.map,-r,-r,2*r,2*r);
      ctx.restore();
      ctx.beginPath();
      for(let j=0;j<=96;j++) {
        const a=j*Math.PI/48;
        ctx.lineTo(center[0]+r*(Math.cos(a)*right[1]+Math.sin(a)*right[2]),
          center[1]+r*(Math.cos(a)*down[1]+Math.sin(a)*down[2]));
      }
      ctx.strokeStyle="#f9fcff";
      ctx.lineWidth=1.4;
      ctx.stroke();
      this.motion=setup(this.find(".motion"),w,h,ratio);
      this.ticks(w,h,cam,ctx);
      this.paint();
    }
    ticks(w,h,{right,down,project,k},ctx) {
      const font=getComputedStyle(this).getPropertyValue("--mono").trim()||"monospace";
      ctx.textAlign="center";
      ctx.textBaseline="middle";
      ctx.font=(w<530?10:11)+"px "+font;
      const size=w<530?14:23, base=[size+16,h-size-12];
      const axis=(i,c)=>{
        const dx=right[i],dy=down[i];
        if (len(dx,dy)<.2) return;
        segment(ctx,base,[base[0]+dx*size,base[1]+dy*size],c,1.35);
        ctx.fillStyle=c;
        ctx.fillText("XYZ"[i],base[0]+dx*(size+10),base[1]+dy*(size+10));
      };
      if (w>530 || Math.abs(right[0])<.73) {
        axis(0,"#c1edff");
        axis(1,"#63e1d5");
        axis(2,"#94bdf1");
      }
      if (right[0]<.73 || Math.abs(down[0])>.29) return;
      const label=(x,title,dir)=>{
        const p=project([x,0,0]);
        const base=p[1]+dir*k*(x>80?17:5);
        const y=base+dir*(w<530?23:35);
        const tx=p[0]+(x>80?0:4);
        if (y<10 || y>h-10 || tx<26 || tx>w-26) return;
        segment(ctx,[p[0],base],[p[0],y-dir*10],"#b6cbdfbb",.9);
        ctx.fillStyle="#0b131eed";
        ctx.fillRect(tx-26,y-9,52,18);
        ctx.fillStyle="#dbedfa";
        ctx.fillText(title,tx,y);
      };
      label(10,"NOZZLE",-1);
      label(155,"OUTLET",-1);
    }
    animate() {
      cancelAnimationFrame(this.frame);
      this.frame=0;
      const running=this.startup?.active ?
        this.startup.playing && this.startup.ready && !this.motionPreference.matches : this.playing;
      if (!this.visible || !running) return;
      let last=performance.now();
      const tick=now=>{
        if (now-last>30) {
          this.elapsed+=Math.min(75,now-last)*.00062;
          this.paint();
          last=now;
        }
        this.frame=requestAnimationFrame(tick);
      };
      this.frame=requestAnimationFrame(tick);
    }
    paint() {
      const ctx=this.motion;
      if (!ctx) return;
      const w=this.stage.clientWidth,h=this.stage.clientHeight;
      ctx.clearRect(0,0,w,h);
      ctx.fillStyle="white";
      ctx.beginPath();
      for (const {t,xyz,total,seed,jet} of this.projected) {
        const count=clamp(Math.ceil(total/6),1,w<530?1:2);
        const period=total/count;
        const radius=(jet ? 1.62 : 1.08)*(w<530 ? .75 : 1);
        let i=1;
        for (let s=(this.elapsed+seed*period)%period;s<total;s+=period) {
          while(i<t.length-1 && t[i]<s) i++;
          const f=(s-t[i-1])/(t[i]-t[i-1]||1);
          const a=xyz[i-1],b=xyz[i];
          const x=a[0]+(b[0]-a[0])*f, y=a[1]+(b[1]-a[1])*f;
          ctx.moveTo(x+radius,y);
          ctx.arc(x,y,radius,0,Math.PI*2);
        }
      }
      ctx.globalAlpha=.80;
      ctx.fill();
    }
  }
  customElements.define("intake-flow",IntakeFlow);
})();
