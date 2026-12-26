/* Distance-aligned R24 video / model review. Trace columns are exported by build_c7_aero.py. */
window.C7Laps = (root, {laps,track}, signal) => {
  const media = "assets/img/motorsport/aero/";
  const q = s => root.querySelector(s);
  const selections = [["jul","Jul 2024","Stock · Calibration"],["sep","Sep 2024","Stock · Check"],
    ["25","May 2025 · A","V1 · Check"],["27","May 2025 · B","V1 · Check"]];
  const clock = t => Math.floor(t/60) + ":" + (t%60).toFixed(2).padStart(5,"0");
  const signed = v => (v<0?"−":v>0?"+":"") + Math.abs(v).toFixed(2);
  const routeLength = track.at(-1)[2];
  const extent = i => {
    const all=track.map(p=>p[i]);
    return [Math.min(...all),Math.max(...all)];
  };
  const [xmin,xmax]=extent(0),[ymin,ymax]=extent(1);
  const scale=Math.min(272/(xmax-xmin),151/(ymax-ymin));
  const xy=([x,y])=>[150+scale*(x-(xmax+xmin)/2),88-scale*(y-(ymax+ymin)/2)];
  const route=track.map(p=>xy(p).map(n=>n.toFixed(1)).join(",")).join(" ");
  root.innerHTML=`
    <header><div><div class="eyebrow">GingerMan Raceway &nbsp; / &nbsp; 3.41 km</div>
      <h2>Active aero over a GingerMan lap</h2></div>
      <a class="jump" href="#aero-lab">Explore 3D airflow <span>↑</span></a></header>
    <div class="lead">I replayed four recorded driving lines with independent front and rear aero control. Recalculating braking and corner speeds gave a theoretical <b>1.39–1.82 s per lap</b>. Keeping the original corner speeds gave no gain.</div>
    <div class="frame">
      <div class="menu lap-menu" role="group" aria-label="Recorded lap">
        ${selections.map(([key,title,type])=>'<button type="button" data-lap="'+key+'">'+title+'<small>'+type+'</small></button>').join("")}
      </div>
      <div class="lap-grid">
        <div class="film">
          <video muted playsinline controls preload="none" aria-label="Historical GingerMan onboard lap"></video>
          <div class="video-meta"><span class="film-label"></span><span class="timestamp"></span></div>
        </div>
        <div class="timing">
          <div class="lap-time"><div><span>Recorded lap</span><strong class="recorded"></strong></div>
            <div><span>Modeled gain</span><strong class="gain"></strong></div></div>
          <div class="map">
            <svg viewBox="0 0 300 176" role="img" aria-label="GingerMan driving line with current position">
              <polyline points="${route}" fill="none" stroke="var(--edge)" stroke-width="10" stroke-linejoin="round"/>
              <polyline points="${route}" fill="none" stroke="var(--dim)" stroke-width="1.6" stroke-linejoin="round"/>
              <circle class="position" r="6" fill="var(--accent)" stroke="var(--deep)" stroke-width="2"/>
            </svg>
          </div>
          <div class="readouts"><span>Front aero<b class="front"></b></span><span>Rear flap<b class="rear"></b></span><span>Time saved<b class="saving"></b></span></div>
          <div class="moving-balance">
            <div class="balance"><i></i></div>
            <div class="axle-values"><span class="front"></span><span class="rear"></span></div>
            <div class="small-label">Simulated downforce at baseline speed</div>
          </div>
        </div>
      </div>
      <div class="timeline">
        <div class="trace-head"><div class="legend"><span class="base">Baseline <b></b></span><span class="candidate">Projected <b></b></span></div>
          <span class="distance"></span></div>
        <div class="plot" aria-hidden="true">
          <svg viewBox="0 0 1000 144" preserveAspectRatio="none">
            <path d="M0 24H1000 M0 74H1000 M0 124H1000" stroke="var(--edge)" fill="none"/>
            <path class="original" stroke="var(--dim)" stroke-dasharray="4 3"/>
            <path class="projection" stroke="var(--accent)"/>
            <path class="cursor" d="M0 0V144" stroke="var(--lit)"/>
          </svg>
          <span class="y-top">180</span><span class="y-bottom">80</span>
        </div>
        <input type="range" min="0" max="720" step="1" value="0" aria-label="Seek by lap distance">
        <div class="waypoints"><span>Start</span><span>1 km</span><span>2 km</span><span>3 km</span><span>Finish</span></div>
        <p class="trace-note">Select a point on the speed trace or play the onboard video. Footage shows the original lap. Flap commands, axle loads and time savings are simulated.</p>
      </div>
    </div>
    <details><summary>Lap results &amp; model assumptions</summary>
      <div class="overflow"><table>
        <thead><tr><th>Lap</th><th>Recorded</th><th>Replanned gain</th><th>Fixed corner speed gain</th><th>Baseline error</th></tr></thead>
        <tbody>${selections.map(([k,title])=>'<tr><td>'+title+'</td><td>'+clock(laps[k].seconds)+'</td><td>'+signed(laps[k].gain)+' s</td><td>'+signed(laps[k].held)+' s</td><td>'+(k==="jul"?"Calibration":signed(laps[k].error)+' s')+'</td></tr>').join("")}</tbody>
      </table></div>
      <p>Positive gain means a shorter modeled lap. The comparison pairs two simulations on the same route. The speed projection adds their difference to a baseline reconstructed from video and route data. The last lap also uses visible Pi Toolbox channels.</p>
      <p>The 2024 runs use the stock baseline. The 2025 car ran a ZR1-style lip and the earlier active wing. Its angle history was estimated. July set the tire grip parameter. On the remaining three laps, baseline model error ranged from −2.52 to +3.42 s versus recorded time.</p>
      <p>Front commands are grouped into Low, Mid and High. Axle loads use the full simulation data.</p><p>R24 uses independent control, a 0° low-drag rear setting, 35° cornering and up to 40° under braking, with 0.24 s assumed actuator travel and route preview. The load display interpolates steady CFD settings and scales them with the square of reconstructed speed. No timed lap has verified the predicted gains.</p>
    </details>`;
  const film=q("video"), slider=q("input"), plot=q(".plot");
  let current,lap,n,frame,distances,requested=null,previous=-1;
  function render(i) {
    if(i===previous)return;
    previous=i;
    const [t,d,base,model,f,r,gain,front,rear]=lap.trace[i===n?0:i];
    const dist=distances[i];
    slider.value=dist;
    slider.setAttribute("aria-valuetext",Math.round(dist)+" m, "+model.toFixed(1)+" km/h projected");
    q(".distance").textContent=dist.toFixed(0)+" m";
    q(".timestamp").textContent=clock(i===n?lap.seconds:t);
    q(".readouts .front").textContent=f;
    q(".readouts .rear").textContent=r.toFixed(1)+"°";
    const split=front*100/(front+rear);
    q(".balance i").style.width=split+"%";
    q(".axle-values .front").textContent="F "+front.toLocaleString("en-US")+" N · "+split.toFixed(1)+"%";
    q(".axle-values .rear").textContent="R "+rear.toLocaleString("en-US")+" N · "+(100-split).toFixed(1)+"%";
    q(".saving").textContent=signed(i===n?lap.gain:gain)+" s";
    q(".base b").textContent=base.toFixed(1)+" km/h";
    q(".candidate b").textContent=model.toFixed(1)+" km/h";
    q(".cursor").setAttribute("transform","translate("+dist/routeLength*1000+" 0)");
    const j=track.findIndex(point=>point[2]>=d);
    const [x,y]=xy(track[j<0?0:j]);
    q(".position").setAttribute("cx",x);
    q(".position").setAttribute("cy",y);
  }
  function syncVideo() {
    if (requested!==null) return;
    const t=film.currentTime;
    let lo=0,hi=n;
    while(lo<hi) {
      const mid=(lo+hi)>>1;
      if(lap.trace[mid][0]<t) lo=mid+1;
      else hi=mid;
    }
    if(lo>0 && t-lap.trace[lo-1][0] < (lo===n?lap.seconds:lap.trace[lo][0])-t) lo--;
    render(film.ended?n:lo);
  }
  function tick(){
    syncVideo();
    if(!signal.aborted && !film.paused)frame=requestAnimationFrame(tick);
  }
  function seek(distance) {
    let i=distances.findIndex(d=>d>=distance);
    if(i<0)i=n;
    if(i>0 && distance-distances[i-1]<distances[i]-distance)i--;
    render(i);
    const t=i===n?lap.seconds:lap.trace[i][0];
    if(film.readyState>=1) film.currentTime=Math.min(t,film.duration);
    else if(requested===null) {requested=t;film.preload="metadata";film.load();}
    else requested=t;
  }
  function choose(key) {
    if(key===current)return;
    film.pause();
    requested=null;previous=-1;current=key;
    lap=laps[current];n=lap.trace.length;
    // All four clips cross the GPX origin at different points in the lap.
    distances=lap.trace.map(row=>(row[1]-lap.trace[0][1]+routeLength)%routeLength);
    distances.push(routeLength);
    slider.max=routeLength;
    slider.step="6";
    film.preload="none";
    film.poster=media+"lap-"+key+".webp";
    film.src=media+"lap-"+key+".mp4";
    film.load();
    root.querySelectorAll("[data-lap]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.lap===key)));
    q(".recorded").textContent=clock(lap.seconds);
    q(".gain").textContent=lap.gain.toFixed(2)+" s";
    q(".film-label").textContent=(["jul","sep"].includes(key)?"Stock C7":"V1 rear wing")+" · Onboard";
    function series(col) {
      return lap.trace.concat([lap.trace[0]]).map((row,i)=>(i?"L":"M")+(distances[i]*1000/routeLength).toFixed(1)+" "+(204-row[col]).toFixed(1)).join("");
    }
    q(".original").setAttribute("d",series(2));
    q(".projection").setAttribute("d",series(3));
    render(0);
  }
  q(".lap-menu").onclick=e=>{
    const b=e.target.closest("[data-lap]");
    if(b)choose(b.dataset.lap);
  };
  slider.oninput=()=>seek(+slider.value);
  plot.onclick=e=>seek(routeLength*(e.clientX-plot.getBoundingClientRect().left)/plot.clientWidth);
  film.onloadedmetadata=()=>{
    if(requested===null)return;
    const t=requested;requested=null;film.currentTime=Math.min(t,film.duration);
  };
  film.onplay=()=>{cancelAnimationFrame(frame);tick();};
  film.onseeked=film.ontimeupdate=film.onended=syncVideo;
  film.onpause=()=>{cancelAnimationFrame(frame);syncVideo();};
  film.onerror=()=>{requested=null;q(".film-label").textContent="Video unavailable · Use the trace";};
  const visible=new IntersectionObserver(([e])=>{if(!e.isIntersecting)film.pause();});
  visible.observe(film);
  signal.addEventListener("abort",()=>{
    visible.disconnect();
    film.pause();
    cancelAnimationFrame(frame);
    film.removeAttribute("src");film.load();
  },{once:true});
  choose("25");
};
