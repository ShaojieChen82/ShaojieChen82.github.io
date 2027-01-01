/* One frame per archived 3 mm solution. No synthetic time steps or mixed cases. */
(() => {
  "use strict";
  const viewer=document.querySelector("intake-flow");
  const data=window.INTAKE_STARTUP;
  if (!viewer?.stage || !data) return;
  const {frames,settled}=data;
  const last=frames.length-1;
  const t=i=>frames[i].ms.toFixed(3)+" ms";
  const flow=n=>n.toFixed(2)+" g/s";
  const find=viewer.find;
  const images=new Map();
  let pending;
  function loadPaths() {
    if (window.INTAKE_STARTUP_PATHS) return Promise.resolve(window.INTAKE_STARTUP_PATHS);
    if (!pending) pending=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="assets/js/intake-startup-paths.js?v=1";
      script.onload=()=>resolve(window.INTAKE_STARTUP_PATHS);
      script.onerror=()=>{pending=null;script.remove();reject(new Error("Startup paths unavailable"));};
      document.head.append(script);
    });
    return pending;
  }
  function loadField(field) {
    if (!images.has(field)) {
      const img=new Image();
      img.src=data.atlas[field];
      images.set(field,img.decode().then(()=>{
        if(img.naturalWidth!==data.w*data.cols ||
           img.naturalHeight!==data.h*Math.ceil(frames.length/data.cols)) throw new Error("Frame layout");
        return img;
      }).catch(error=>{ images.delete(field); throw error; }));
    }
    return images.get(field);
  }
  const x=ms=>26+ms/frames[last].ms*232;
  const y=rate=>113-rate*1.25;
  const line=key=>frames.map(f=>x(f.ms)+","+y(f[key])).join(" ");
  const rows=[["ambient","Ambient inlet"],["nozzle","Nozzle"],["outlet","Outlet"]];
  find(".flow-choices").insertAdjacentHTML("afterbegin",`
    <div class="startup-only run-title">Startup <span>50 psig · 3 mm RNG k–ε</span></div>`);
  find(".flow-body").insertAdjacentHTML("beforeend",`
    <div class="startup-only startup-history">
      <div class="run-plot">
        <p class="plane-title">Mass flow · g/s</p>
        <svg viewBox="0 0 276 144" role="img" aria-label="Ambient inlet and outlet flow from rest to 44.011 milliseconds. Both rise quickly and level off.">
          ${[0,40,80].map(n=>'<path d="M26 '+y(n)+' H258"/><text x="18" y="'+(y(n)+4)+'" text-anchor="end">'+n+'</text>').join("")}
          ${[0,10,20,30,40].map(n=>'<text x="'+x(n)+'" y="130" text-anchor="middle">'+n+'</text>').join("")}
          <text x="270" y="130" text-anchor="end">ms</text>
          <polyline class="outlet-curve" points="${line('outlet')}"/>
          <polyline class="ambient-curve" points="${line('ambient')}"/>
          <path class="moment" d="M0 7V114"/>
          <circle class="ambient-pin" r="3.8"/><circle class="outlet-pin" r="3.8"/>
        </svg>
      </div>
      <dl>${rows.map(([key,label])=>'<div><dt class="'+key+'-key">'+label+'</dt><dd class="rate-'+key+'"></dd></div>').join("")}</dl>
      <p class="run-state"></p>
    </div>`);
  find(".flow-tools [role=group]").insertAdjacentHTML("afterbegin",
    '<button class="startup-only plane-switch" aria-pressed="true" title="Toggle axial color plane">Slice</button>');
  find(".flow-stage").insertAdjacentHTML("beforeend",'<div class="startup-only loading-run" role="status"></div>');
  find(".flow-instruments").insertAdjacentHTML("beforebegin",`
    <div class="startup-only transport">
      <div role="group" aria-label="Playback">
        <button class="run-play">Play</button>
        <button class="prior" aria-label="Previous saved frame">‹</button>
        <button class="next" aria-label="Next saved frame">›</button>
      </div>
      <label class="flow-slide">
        <span><b class="run-clock"></b><span class="run-index"></span></span>
        <input class="run-position" type="range" min="0" max="${last}" value="0" step="1" aria-label="Startup frame">
      </label>
    </div>`);
  find(".flow-instruments").insertAdjacentHTML("beforeend",`
    <p class="startup-only playback-note">Drag the timeline to inspect a saved frame. The first 5 ms play more slowly so you can follow the air entering the runner.</p>`);
  viewer.insertAdjacentHTML("beforeend",`
    <div class="startup-only flow-caption">
      <span>Simulation from rest · The slice and streamlines update at each saved time. Dots show flow direction within each snapshot.</span>
      <span class="flow-frame">3 mm RNG k–ε · 50 psig</span>
    </div>`);
  const play=find(".run-play"),slider=find(".run-position");
  const notice=find(".loading-run");
  const plane=document.createElement("canvas");
  plane.width=data.w;
  plane.height=data.h;
  const pixels=plane.getContext("2d");
  const run={
    data, ramps:viewer.makeRamps(data), active:false, playing:false, plane:true,
    index:0, lines:[], token:0, sequence:null, image:null,
    enter() {
      const area=document.querySelector("#flow");
      if (area.getBoundingClientRect().top>24 || area.getBoundingClientRect().top<0)
        area.scrollIntoView({block:"start",behavior:"instant"});
      if (this.active) { this.seek(0); this.setPlaying(true); return; }
      this.original={field:viewer.field,zoom:viewer.zoom,yaw:viewer.yaw,pitch:viewer.pitch};
      viewer.reset();
      viewer.variable="speed";
      this.active=true;
      viewer.classList.add("starting");
      viewer.animate();
      this.index=0;
      this.playing=true;
      this.ready=false;
      this.image=null;
      this.plane=true;
      find(".plane-switch").setAttribute("aria-pressed","true");
      this.seek(0);
      viewer.update();
    },
    leave() {
      if (!this.active) return;
      ++this.token;
      this.setPlaying(false);
      this.active=false;
      viewer.classList.remove("starting");
      const {field,zoom,yaw,pitch}=this.original;
      Object.assign(viewer,{variable:field,zoom,yaw,pitch});
      viewer.update();
      viewer.animate();
    },
    async showField() {
      const id=++this.token;
      this.ready=false;
      this.image=null;
      clearTimeout(this.timer);
      viewer.animate();
      notice.textContent="Loading saved fields…";
      try {
        const [image,sequence]=await Promise.all([loadField(viewer.field),loadPaths()]);
        if (this.token!==id) return;
        if (sequence.length!==frames.length ||
           frames.some((f,i)=>Math.abs(f.ms-sequence[i].ms)>1e-6)) throw new Error("Timestamp mismatch");
        this.image=image;
        this.sequence=sequence;
        this.ready=true;
        notice.textContent="";
        this.seek(this.index);
        viewer.animate();
        this.queue();
      } catch (err) {
        if (this.token!==id) return;
        this.setPlaying(false);
        notice.textContent="Couldn’t load this sequence. Press Play to retry.";
      }
    },
    drawPlane(ctx,{right,down,project,k}) {
      if (!this.image || !this.plane) return;
      const {left,top,right:end}=data;
      const a=project([left,.03,top]);
      ctx.save();
      ctx.translate(a[0],a[1]);
      ctx.transform(right[0],down[0],-right[2],-down[2],0,0);
      ctx.imageSmoothingEnabled=false;
      ctx.globalAlpha=.91;
      ctx.drawImage(plane,0,0,(end-left)*k,2*top*k);
      ctx.restore();
    },
    seek(index) {
      this.index=Math.min(last,Math.max(0,index));
      const i=this.index, frame=frames[i];
      this.lines=viewer.travelTimes(this.sequence?.[i]?.lines || []);
      if (this.image) {
        const {w,h,cols}=data;
        pixels.clearRect(0,0,w,h);
        pixels.drawImage(this.image,(i%cols)*w,Math.floor(i/cols)*h,w,h,0,0,w,h);
      }
      slider.value=i;
      slider.setAttribute("aria-valuetext",t(i)+", outlet "+flow(frame.outlet));
      find(".run-clock").textContent=t(i);
      find(".run-index").textContent="Frame "+(i+1)+" / "+frames.length;
      find(".prior").disabled=i===0;
      find(".next").disabled=i===last;
      for (const [key] of rows) find(".rate-"+key).textContent=flow(frame[key]);
      const cursor=x(frame.ms);
      find(".moment").setAttribute("transform","translate("+cursor+" 0)");
      for (const key of ["ambient","outlet"]) {
        const circle=find("."+key+"-pin");
        circle.setAttribute("cx",cursor);
        circle.setAttribute("cy",y(frame[key]));
      }
      find(".run-state").textContent=i===0 ? "At rest · Both air inlets and the outlet start at zero flow." :
        i<settled ? "Outlet flow has reached "+(frame.outlet/data.mean*100).toFixed(1)+"% of its final ten-sample mean." :
        "From "+t(settled)+", outlet flow stays within 0.1% of its final mean.";
      this.label();
      viewer.schedule();
    },
    label() {
      play.textContent=this.playing?"Ⅱ  Pause":this.index===last?"↻  Replay":"▶  Play";
      play.setAttribute("aria-label",this.playing?"Pause startup":this.index===last?"Replay startup":"Play startup");
    },
    queue() {
      clearTimeout(this.timer);
      if (!this.playing || !this.ready || !this.active || document.hidden) return;
      if (this.index===last) {this.setPlaying(false);return;}
      const delay=this.index===0 ? 830 : this.index<5 ? 625 : 155;
      this.timer=setTimeout(()=>{
        this.seek(this.index+1);
        this.queue();
      },delay);
    },
    setPlaying(value) {
      this.playing=value;
      this.label();
      viewer.animate();
      viewer.schedule();
      this.queue();
    }
  };
  viewer.startup=run;
  play.addEventListener("click",()=>{
    if (!run.ready && !run.playing) {run.playing=true;run.label();run.showField();return;}
    if(run.index===last) run.seek(0);
    run.setPlaying(!run.playing);
  });
  const jump=i=>{run.setPlaying(false);run.seek(i);};
  slider.addEventListener("input",()=>jump(slider.valueAsNumber));
  find(".prior").onclick=()=>jump(run.index-1);
  find(".next").onclick=()=>jump(run.index+1);
  find(".plane-switch").onclick=e=>{
    run.plane=!run.plane;
    e.currentTarget.setAttribute("aria-pressed",String(run.plane));
    viewer.schedule();
  };
  document.addEventListener("visibilitychange",()=>{if (run.active) run.queue();});
})();
