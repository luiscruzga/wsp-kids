// Landing styles. Fonts are the ones registered by expo-font (same names as on native).
export const css = `
.landing{--ink:#1E1B2E;--bg:#FFF7EC;--paper:#fff;--muted:#6E6880;--line:#1E1B2E;--soft:#F4E9DA;--tang:#FF6B3D;--sun:#FFC83D;--mint:#2EC4A6;--sky:#4DA8FF;--gum:#FF7AA8;--grape:#7C5CFF;--lime:#A6E22E;--shadow:#1E1B2E;
  height:100vh;overflow-y:auto;overflow-x:hidden;background:var(--bg);color:var(--ink);font-family:Nunito_500Medium,system-ui,sans-serif;scroll-behavior:smooth;scroll-padding-top:90px}
.landing.theme-dark{--ink:#F5EEE2;--bg:#14121F;--paper:#1E1B2E;--muted:#A49DBB;--line:#5A5478;--soft:#26223A;--shadow:#000}
.landing *{box-sizing:border-box}
.landing h1,.landing h2,.landing h3{font-family:BricolageGrotesque_800ExtraBold,system-ui,sans-serif;margin:0;letter-spacing:-.03em}
.landing p{margin:0;line-height:1.55}
.landing a{color:inherit}

/* nav */
.nav{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:24px;padding:16px clamp(16px,4vw,48px);transition:background .25s,box-shadow .25s,padding .25s}
.landing.scrolled .nav{background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px);box-shadow:0 2px 0 var(--line);padding-top:10px;padding-bottom:10px}
.brand{display:flex;text-decoration:none}
.links{display:flex;gap:22px;margin-left:12px;flex:1}
.links a{text-decoration:none;font-family:Nunito_700Bold;color:var(--muted);position:relative}
.links a:hover{color:var(--ink)}
.links a::after{content:"";position:absolute;left:0;right:100%;bottom:-4px;height:3px;border-radius:3px;background:var(--tang);transition:right .25s}
.links a:hover::after{right:0}
.nav-actions{display:flex;gap:10px;align-items:center;margin-left:auto}
.icon-btn{width:42px;height:42px;border-radius:12px;border:2px solid var(--line);background:var(--paper);font-size:18px;cursor:pointer;transition:transform .15s}
.icon-btn:hover{transform:rotate(-14deg) scale(1.06)}

/* buttons */
.btn{--bg-b:var(--paper);--fg-b:var(--ink);display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 20px;border-radius:14px;border:2px solid var(--line);background:var(--bg-b);color:var(--fg-b);font-family:Nunito_800ExtraBold;font-size:16px;cursor:pointer;text-decoration:none;box-shadow:4px 4px 0 var(--shadow);transition:transform .12s,box-shadow .12s;white-space:nowrap}
.btn:hover{transform:translate(-1px,-1px);box-shadow:5px 5px 0 var(--shadow)}
.btn:active{transform:translate(4px,4px);box-shadow:0 0 0 var(--shadow)}
.btn.lg{height:58px;padding:0 26px;font-size:17px}
.btn.primary{--bg-b:var(--tang);--fg-b:#fff;border-color:#1E1B2E}
.btn.sunshine{--bg-b:var(--sun);--fg-b:#1E1B2E;border-color:#1E1B2E}
.btn.ghost{background:transparent;box-shadow:none;border-color:transparent}
.btn.ghost:hover{background:var(--soft)}

/* hero */
.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;padding:clamp(24px,6vw,80px) clamp(16px,5vw,64px) 60px;max-width:1280px;margin:0 auto;min-height:calc(100vh - 80px)}
.pill{display:inline-block;padding:8px 14px;border:2px solid var(--line);border-radius:999px;background:var(--paper);font-family:Nunito_800ExtraBold;font-size:14px;box-shadow:3px 3px 0 var(--shadow)}
.hero h1{font-size:clamp(44px,7vw,92px);line-height:.95;margin:22px 0 18px}
.hl{position:relative;display:inline-block;color:var(--tang);font-style:italic}
.hl::after{content:"";position:absolute;left:-4%;right:-4%;bottom:6%;height:28%;background:var(--sun);z-index:-1;border-radius:8px;transform:rotate(-2deg) scaleX(0);transform-origin:left;animation:hl 900ms 600ms cubic-bezier(.7,0,.2,1) forwards}
@keyframes hl{to{transform:rotate(-2deg) scaleX(1)}}
.lead{font-size:clamp(17px,1.6vw,20px);color:var(--muted);max-width:560px}
.lead b{color:var(--ink)}
.cta{display:flex;gap:14px;flex-wrap:wrap;margin-top:28px}
.cta.center{justify-content:center}
.trust{display:flex;gap:18px;flex-wrap:wrap;margin-top:24px;font-family:Nunito_700Bold;color:var(--muted);font-size:14px}
.hero-art{position:relative;aspect-ratio:1;max-width:560px;width:100%;justify-self:center}
.blob{position:absolute;inset:8%;background:var(--sun);border:2px solid #1E1B2E;border-radius:46% 54% 42% 58%/55% 45% 55% 45%;box-shadow:8px 8px 0 var(--shadow);animation:morph 9s ease-in-out infinite;transform:translate(calc(var(--mx,0)*-14px),calc(var(--my,0)*-14px))}
@keyframes morph{50%{border-radius:58% 42% 55% 45%/42% 58% 42% 58%}}
.mascot{position:absolute;inset:0;display:grid;place-items:center;transform:translate(calc(var(--mx,0)*18px),calc(var(--my,0)*18px)) rotate(calc(var(--scroll,0)*.02deg))}
.float{position:absolute;padding:10px 16px;border:2px solid #1E1B2E;border-radius:18px 18px 18px 4px;font-family:Nunito_800ExtraBold;color:#1E1B2E;box-shadow:4px 4px 0 #1E1B2E;white-space:nowrap;animation:bob 5s ease-in-out infinite;font-size:15px}
.float.b1{top:6%;left:-4%;background:var(--sky);transform:rotate(-6deg)}
.float.b2{top:22%;right:-6%;background:var(--mint);animation-delay:-1.2s}
.float.b3{bottom:16%;left:-8%;background:#fff;animation-delay:-2.4s}
.float.b4{bottom:4%;right:2%;background:var(--gum);animation-delay:-3.1s}
@keyframes bob{0%,100%{translate:0 0}50%{translate:0 -12px}}
.spark{position:absolute;font-size:34px;color:var(--tang);animation:spin 7s linear infinite}
.spark.s1{top:2%;right:20%}.spark.s2{bottom:30%;right:-2%;color:var(--grape);font-size:26px}.spark.s3{bottom:-2%;left:30%;color:var(--mint)}
@keyframes spin{to{rotate:360deg}}

/* marquee */
.marquee{border-block:2px solid var(--line);background:var(--ink);color:var(--bg);overflow:hidden;transform:rotate(-1.6deg);margin:30px -10px;padding:16px 0}
.track{display:flex;gap:28px;width:max-content;animation:marq 32s linear infinite;font-family:BricolageGrotesque_800ExtraBold;font-size:28px}
.track i{color:var(--sun);font-style:normal;margin-left:28px}
.marquee:hover .track{animation-play-state:paused}
@keyframes marq{to{transform:translateX(-50%)}}

/* story */
.story{display:grid;grid-template-columns:1fr 1fr;gap:40px;max-width:1180px;margin:80px auto 0;padding:0 clamp(16px,5vw,48px)}
.story-sticky{position:sticky;top:110px;height:min(620px,78vh);display:grid;place-items:center}
.phone{position:relative;width:min(320px,80%);aspect-ratio:9/18.5;border:3px solid #1E1B2E;border-radius:44px;background:var(--paper);box-shadow:10px 10px 0 var(--shadow);overflow:hidden;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.phone.screen-1{transform:rotate(-3deg)}.phone.screen-2{transform:rotate(2deg)}
.phone-notch{position:absolute;top:10px;left:50%;translate:-50% 0;width:90px;height:22px;border-radius:12px;background:#1E1B2E;z-index:3}
.screen{position:absolute;inset:0;padding:48px 16px 16px;display:flex;flex-direction:column;gap:10px;opacity:0;transform:translateY(30px) scale(.97);transition:opacity .45s,transform .55s cubic-bezier(.2,.8,.2,1)}
.phone.screen-0 .s0,.phone.screen-1 .s1,.phone.screen-2 .s2{opacity:1;transform:none}
.chat-head{font-family:BricolageGrotesque_800ExtraBold;font-size:18px;padding-bottom:8px;border-bottom:2px dashed var(--soft)}
.msg{max-width:82%;padding:10px 14px;border:2px solid #1E1B2E;border-radius:18px;font-family:Nunito_700Bold;font-size:14px;color:#1E1B2E;background:#fff}
.msg.mine{align-self:flex-end;background:var(--tang);color:#fff;border-bottom-right-radius:4px}
.msg.other{border-bottom-left-radius:4px}
.msg.img{background:var(--sky);color:#1E1B2E}
.msg.game{background:var(--sun)}
.msg.game b{display:inline-block;margin-left:6px;padding:2px 8px;border-radius:8px;background:#1E1B2E;color:#fff}
.flag{align-self:flex-start;font-family:Nunito_800ExtraBold;font-size:12px;color:#F2384B}
.notice{padding:12px;border:2px dashed #1E1B2E;border-radius:14px;background:#FFE9A8;color:#1E1B2E;font-family:Nunito_800ExtraBold;font-size:13px}
.mini-bars{display:flex;align-items:flex-end;gap:8px;height:140px;padding:8px;border:2px solid #1E1B2E;border-radius:16px;background:var(--soft)}
.mini-bars i{flex:1;background:var(--sky);border:2px solid #1E1B2E;border-radius:6px;transform-origin:bottom;animation:grow .8s cubic-bezier(.2,.8,.2,1) both}
.phone.screen-2 .mini-bars i{animation-name:grow}
@keyframes grow{from{transform:scaleY(0)}}
.mini-row{display:flex;justify-content:space-between;padding:10px 12px;border:2px solid #1E1B2E;border-radius:12px;background:#fff;color:#1E1B2E;font-family:Nunito_700Bold}
.story-steps{display:flex;flex-direction:column}
.step{min-height:72vh;display:flex;flex-direction:column;justify-content:center;gap:12px;opacity:.28;transform:translateX(18px);transition:opacity .5s,transform .5s}
.step.active{opacity:1;transform:none}
.step h3{font-size:clamp(30px,3.6vw,46px);line-height:1}
.step p{font-size:19px;color:var(--muted);max-width:460px}
.kicker{font-family:Nunito_800ExtraBold;text-transform:uppercase;letter-spacing:.12em;font-size:13px;color:var(--tang)}

/* features */
.features,.faq{max-width:1180px;margin:80px auto;padding:0 clamp(16px,5vw,48px)}
.section-head{text-align:center;display:flex;flex-direction:column;gap:10px;margin-bottom:40px}
.section-head h2,.parents h2,.final h2{font-size:clamp(34px,4.6vw,60px);line-height:1}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
.card{padding:22px;border:2px solid var(--line);border-radius:22px;background:var(--paper);box-shadow:5px 5px 0 var(--shadow);display:flex;flex-direction:column;gap:10px;transition:transform .2s,box-shadow .2s,opacity .6s,translate .6s}
.card:hover{transform:translate(-3px,-3px) rotate(-1deg);box-shadow:8px 8px 0 var(--shadow)}
.card .emoji{width:56px;height:56px;display:grid;place-items:center;font-size:28px;border:2px solid #1E1B2E;border-radius:16px;background:var(--tint,var(--sun));transform:rotate(-6deg);box-shadow:3px 3px 0 #1E1B2E}
.card h3{font-size:21px;line-height:1.1}
.card p{color:var(--muted);font-size:15px}
.tint-mint{--tint:var(--mint)}.tint-tangerine{--tint:var(--tang)}.tint-grape{--tint:#B9A6FF}.tint-sunshine{--tint:var(--sun)}.tint-bubblegum{--tint:var(--gum)}.tint-sky{--tint:var(--sky)}.tint-lime{--tint:var(--lime)}

/* parents */
.parents{display:grid;grid-template-columns:.9fr 1.1fr;gap:48px;align-items:center;max-width:1180px;margin:100px auto;padding:0 clamp(16px,5vw,48px)}
.parents ul{list-style:none;padding:0;margin:24px 0 0;display:flex;flex-direction:column;gap:12px;font-size:18px;font-family:Nunito_700Bold}
.parents li{padding:14px 16px;border:2px solid var(--line);border-radius:16px;background:var(--paper)}
.dash{padding:22px;border:2px solid var(--line);border-radius:26px;background:var(--paper);box-shadow:10px 10px 0 var(--shadow);display:grid;gap:18px}
.dash-top{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.stat{padding:14px;border:2px solid #1E1B2E;border-radius:16px;color:#1E1B2E;display:flex;flex-direction:column}
.stat b{font-family:BricolageGrotesque_800ExtraBold;font-size:28px}.stat span{font-family:Nunito_700Bold;font-size:13px}
.t1{background:var(--sky)}.t2{background:var(--tang)}.t3{background:var(--mint)}
.bars{display:flex;align-items:flex-end;gap:8px;height:170px;padding:12px;border-radius:16px;background:var(--soft)}
.bar{flex:1;height:var(--h);background:var(--sky);border:2px solid #1E1B2E;border-radius:8px;display:flex;flex-direction:column-reverse;overflow:hidden;transform-origin:bottom;transform:scaleY(0);transition:transform .8s cubic-bezier(.2,.8,.2,1)}
.dash.in .bar{transform:scaleY(1)}
.bar span{background:var(--tang);border-top:2px solid #1E1B2E}
.donut{display:flex;align-items:center;gap:20px}
.donut svg{width:130px;height:130px;rotate:-90deg}
.donut circle{fill:none;stroke-width:7}
.ring{stroke:var(--soft)}
.seg{stroke-dasharray:0 100;transition:stroke-dasharray 1.2s cubic-bezier(.2,.8,.2,1)}
.seg.a{stroke:var(--tang)}.seg.b{stroke:var(--grape)}.seg.c{stroke:var(--mint)}
.dash.in .seg.a{stroke-dasharray:48 100}
.dash.in .seg.b{stroke-dasharray:30 100;stroke-dashoffset:-48}
.dash.in .seg.c{stroke-dasharray:22 100;stroke-dashoffset:-78}
.legend{display:flex;flex-direction:column;gap:8px;font-family:Nunito_700Bold}
.legend i{display:inline-block;width:14px;height:14px;border-radius:4px;border:2px solid #1E1B2E;margin-right:8px;vertical-align:-2px}
.legend i.a{background:var(--tang)}.legend i.b{background:var(--grape)}.legend i.c{background:var(--mint)}

/* faq */
.faq details{border:2px solid var(--line);border-radius:18px;background:var(--paper);margin:0 auto 14px;max-width:820px;box-shadow:4px 4px 0 var(--shadow);overflow:hidden}
.faq summary{cursor:pointer;list-style:none;padding:20px 22px;font-family:BricolageGrotesque_800ExtraBold;font-size:20px;display:flex;justify-content:space-between;gap:12px}
.faq summary::after{content:"+";font-size:26px;line-height:1;transition:rotate .25s;color:var(--tang)}
.faq details[open] summary::after{rotate:45deg}
.faq details p{padding:0 22px 20px;color:var(--muted);font-size:17px}

/* final */
.final{padding:40px clamp(16px,5vw,48px) 80px}
.final-card{max-width:960px;margin:0 auto;text-align:center;padding:56px 24px;border:3px solid #1E1B2E;border-radius:36px;background:var(--tang);color:#fff;box-shadow:12px 12px 0 var(--shadow);display:flex;flex-direction:column;align-items:center;gap:16px;background-image:radial-gradient(circle at 12% 20%,#FFC83D 0 10px,transparent 11px),radial-gradient(circle at 88% 30%,#4DA8FF 0 8px,transparent 9px),radial-gradient(circle at 80% 85%,#2EC4A6 0 12px,transparent 13px),radial-gradient(circle at 18% 80%,#FF7AA8 0 9px,transparent 10px)}
.final-card p{font-size:19px;max-width:560px;color:#FFEDE4}
.foot{display:flex;gap:18px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:24px clamp(16px,5vw,48px) 40px;border-top:2px solid var(--line);color:var(--muted);font-family:Nunito_700Bold}

/* reveal */
[data-reveal]{opacity:0;translate:0 28px;transition:opacity .7s cubic-bezier(.2,.8,.2,1),translate .7s cubic-bezier(.2,.8,.2,1)}
[data-reveal].in{opacity:1;translate:0 0}
.hero [data-reveal]:nth-child(2){transition-delay:.08s}.hero [data-reveal]:nth-child(3){transition-delay:.16s}.hero [data-reveal]:nth-child(4){transition-delay:.24s}.hero [data-reveal]:nth-child(5){transition-delay:.32s}

@media (max-width:1000px){.grid{grid-template-columns:repeat(2,1fr)}.links{display:none}}
@media (max-width:860px){
  .hero,.parents{grid-template-columns:1fr}
  .hero-art{max-width:400px;order:-1}
  .story{grid-template-columns:1fr}
  /* phones: the phone is an opaque sticky panel; step text scrolls underneath it */
  .story{gap:0}
  .story-sticky{top:64px;height:min(48vh,430px);z-index:3;background:var(--bg);padding:8px 0 14px;box-shadow:0 14px 14px -10px var(--bg)}
  .phone{width:auto;height:100%;max-width:62%}
  .story-steps{position:relative;z-index:1}
  .step{min-height:58vh;justify-content:flex-start;padding:28px 4px 0;transform:none;opacity:.22}
  .step h3{font-size:30px}
  .step p{font-size:17px}
  .float{font-size:13px}
}
@media (max-width:560px){.grid{grid-template-columns:1fr}.hide-sm{display:none}.dash-top{grid-template-columns:1fr 1fr 1fr}.stat b{font-size:20px}.nav{gap:10px}}
@media (prefers-reduced-motion:reduce){.track,.blob,.float,.spark{animation:none}[data-reveal]{opacity:1;translate:none}}
`;
