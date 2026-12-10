/**
 * Launch screen: the club logo pops in with a heartbeat, sparkles twinkle and a glare sweeps across it,
 * then the screen fades away (about 2.5 s). Pure CSS, so it costs nothing in JavaScript.
 *
 * Shown once each time the app is opened: SPLASH_SCRIPT (in <head>) marks <html> with "no-splash" when
 * it has already played in this session, so reloads and in-app navigation never show it again.
 * A tap skips it. Phones with Reduce Motion turned on never see it (see globals.css).
 */
export default function Splash() {
  return (
    <div id="splash" className="splash" aria-hidden="true">
      <div className="splash-stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="splash-logo" src="/icons/splash-logo.png" alt="" width={480} height={425} fetchPriority="high" />
        <div className="splash-shine" />
        <i className="splash-spark s1" />
        <i className="splash-spark s2" />
        <i className="splash-spark s3" />
        <i className="splash-spark s4" />
      </div>
    </div>
  );
}

export const SPLASH_SCRIPT = `try{var d=document.documentElement;if(sessionStorage.getItem("mkr-splash"))d.classList.add("no-splash");else{sessionStorage.setItem("mkr-splash","1");addEventListener("pointerdown",function(){d.classList.add("splash-skip")},{once:true})}}catch(e){}`;
