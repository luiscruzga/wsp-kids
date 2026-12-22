/**
 * Web landing page (rendered with plain DOM + CSS for the richest scroll effects:
 * scroll-driven animations with IntersectionObserver fallback, sticky storytelling,
 * marquee, parallax bubbles, animated charts). Only bundled for web.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { Logo, Wordmark } from '@/components/brand';
import { useAuthApi } from '@/lib/auth';
import { env } from '@/lib/env';
import { useTheme } from '@/theme/ThemeProvider';
import { css } from './landing-css';

const GAMES = ['Adopt Me!', 'Brookhaven RP', 'Blox Fruits', 'Murder Mystery 2', 'Tower of Hell', 'Minecraft', 'Grow a Garden', 'Dress to Impress', 'Doors', 'Royale High', 'Stumble Guys', 'Among Us', 'Natural Disaster', 'Piggy'];

const FEATURES = [
  { emoji: '🛡️', title: 'Amigos aprobados por papás', text: 'Nadie entra a la pandilla sin que ambas familias digan que sí. Cero desconocidos, cero adultos extraños.', tint: 'mint' },
  { emoji: '🚨', title: 'Alertas al instante', text: 'Malas palabras, burlas, datos personales o temas de grandes: te llega una notificación con quién lo dijo y dónde.', tint: 'tangerine' },
  { emoji: '🕵️', title: 'Modo incógnito', text: 'Lee el chat o escucha la llamada sin aparecer en la sala. Sin hablar, sin interrumpir.', tint: 'grape' },
  { emoji: '📣', title: 'Avisos a la sala', text: '“Aquí no se dicen malas palabras” o “ese tema no es para su edad”: un aviso adulto, amable y visible para todos.', tint: 'sunshine' },
  { emoji: '🆘', title: 'Botón de ayuda', text: 'Si algo les incomoda, un toque avisa a sus papás con su ubicación. Simple y a mano.', tint: 'bubblegum' },
  { emoji: '🌙', title: 'Horario de descanso', text: 'Define a qué hora se apaga el chat en la noche y durante el colegio. Sin peleas, la app lo hace sola.', tint: 'sky' },
  { emoji: '🎮', title: 'Juegos recomendados', text: 'Comparten juegos de Roblox y otros con un toque, con edad sugerida. Tú puedes bloquear los que no quieras.', tint: 'lime' },
  { emoji: '🪙', title: 'Permiso para comprar', text: '¿Robux? Primero te piden permiso con el monto en pesos, y tú apruebas o no desde tu celular.', tint: 'sunshine' },
];

const STORY = [
  { kicker: 'Para los peques', title: 'Chatean, llaman y comparten capturas', text: 'Salas con emojis y colores, notas de voz, videollamadas y la captura de su partida para presumir el récord.' },
  { kicker: 'La app cuida', title: 'Pandi detecta lo que no está bien', text: 'Reconoce malas palabras (¡también las chilenas y las disfrazadas con números!), datos personales y estafas de “Robux gratis”.' },
  { kicker: 'Para mamá y papá', title: 'Un resumen claro, no un expediente', text: 'Gráficos de actividad, con quién hablan más, qué temas aparecen y qué juegos se recomiendan. Sin leer todo.' },
];

const FAQ = [
  ['¿Necesitan número de teléfono?', 'No. Las cuentas de los peques las crea su mamá o papá con un usuario y contraseña. Funciona con WiFi en tablet, PC o celular.'],
  ['¿Pueden hablar con desconocidos?', 'No. Solo pueden escribir a amigos que ambas familias aprobaron usando un código de amistad.'],
  ['¿Los niños saben que los papás pueden leer?', 'Recomendamos conversarlo en familia: Pandi es transparente en sus reglas y les muestra los avisos de los adultos en la sala.'],
  ['¿Cuánto cuesta?', 'Pandi es un proyecto familiar y gratuito. Puedes instalar la app Android o usarla desde el navegador.'],
];

/** CSS variable for each bar; outside the component because the compiler can't lower computed `as` keys. */
function barStyle(h: number, i: number) {
  return { ['--h' as any]: `${h}%`, animationDelay: `${i * 60}ms` } as React.CSSProperties;
}

function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('[data-reveal]');
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target as HTMLElement).classList.add('in')),
      { threshold: 0.18, rootMargin: '0px 0px -40px 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function useParallax(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = root.scrollTop;
        root.style.setProperty('--scroll', String(y));
        root.classList.toggle('scrolled', y > 24);
      });
    };
    const onMove = (e: PointerEvent) => {
      root.style.setProperty('--mx', String(e.clientX / window.innerWidth - 0.5));
      root.style.setProperty('--my', String(e.clientY / window.innerHeight - 0.5));
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      root.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onMove);
    };
  }, [ref]);
}

function StorySection() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const steps = document.querySelectorAll('[data-step]');
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.step))),
      // Activate the step that crosses a band of the viewport. On phones the sticky phone covers
      // the top half, so the band sits lower.
      window.matchMedia('(max-width: 860px)').matches ? { rootMargin: '-58% 0px -30% 0px' } : { rootMargin: '-45% 0px -45% 0px' },
    );
    steps.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);
  return (
    <section className="story" id="como-funciona">
      <div className="story-sticky">
        <div className={`phone screen-${active}`}>
          <div className="phone-notch" />
          <div className="screen s0">
            <div className="chat-head">🦄 Los Bloxeros</div>
            <div className="msg other">¿alguien juega Grow a Garden? 🌱</div>
            <div className="msg mine">yo! te mando mi jardín</div>
            <div className="msg mine img">📸 captura.png</div>
            <div className="msg other game">🎮 Grow a Garden · 8+ <b>Jugar</b></div>
          </div>
          <div className="screen s1">
            <div className="chat-head">🦄 Los Bloxeros</div>
            <div className="msg other">eres un ****</div>
            <div className="flag">⚑ Pandi avisó a los papás</div>
            <div className="notice">📣 Aviso de un adulto: en esta sala no se dicen malas palabras 💛</div>
            <div className="msg other">perdón 😅</div>
          </div>
          <div className="screen s2">
            <div className="chat-head">📊 Resumen de Sofi</div>
            <div className="mini-bars">
              {[40, 65, 30, 80, 55, 90, 45].map((h, i) => (
                <i key={i} style={{ height: `${h}%`, animationDelay: `${i * 70}ms` }} />
              ))}
            </div>
            <div className="mini-row"><span>💬 Mensajes</span><b>1.284</b></div>
            <div className="mini-row"><span>⚑ Alertas</span><b>3</b></div>
            <div className="mini-row"><span>🎮 Juego top</span><b>Adopt Me!</b></div>
          </div>
        </div>
      </div>
      <div className="story-steps">
        {STORY.map((s, i) => (
          <article key={s.title} data-step={i} className={`step ${active === i ? 'active' : ''}`}>
            <span className="kicker">{s.kicker}</span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function Landing() {
  const auth = useAuthApi();
  const { name, toggleTheme } = useTheme();
  const root = useRef<HTMLDivElement>(null);
  useReveal();
  useParallax(root);
  const go = (path: string) => router.push(path as any);
  const apk = env.apkUrl || `https://github.com/${env.githubRepo}/releases/latest`;

  return (
    <div ref={root} className={`landing theme-${name}`}>
      <style>{css}</style>

      <header className="nav">
        <a className="brand" href="/" aria-label="Pandi inicio">
          <Wordmark height={36} tone={name === 'dark' ? 'cream' : 'ink'} />
        </a>
        <nav className="links">
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#seguridad">Seguridad</a>
          <a href="#papas">Para papás</a>
          <a href="#faq">Preguntas</a>
        </nav>
        <div className="nav-actions">
          <button className="icon-btn" aria-label="Cambiar tema" onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}>
            {name === 'dark' ? '☀️' : '🌙'}
          </button>
          {auth.isSignedIn ? (
            <button className="btn primary" onClick={() => go('/app')}>Abrir Pandi</button>
          ) : (
            <>
              <button className="btn ghost hide-sm" onClick={() => go('/sign-in')}>Entrar</button>
              <button className="btn primary" onClick={() => go('/sign-up')}>Crear cuenta</button>
            </>
          )}
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="pill" data-reveal>🧡 Para peques de 7 a 12 años</span>
          <h1 data-reveal>
            El chat de la <span className="hl">pandilla</span>.
            <br />
            Sin desconocidos.
          </h1>
          <p className="lead" data-reveal>
            Mensajes, llamadas y videollamadas para que tus hijas e hijos hablen mientras juegan Roblox con sus amigos, <b>solo con amigos que tú apruebas</b>, y con alertas cuando algo no está bien.
          </p>
          <div className="cta" data-reveal>
            <button className="btn primary lg" onClick={() => go(auth.isSignedIn ? '/app' : '/sign-up')}>Empezar gratis →</button>
            <a className="btn secondary lg" href={apk} target="_blank" rel="noreferrer">⬇ Descargar para Android</a>
          </div>
          <div className="trust" data-reveal>
            <span>✓ Sin número de teléfono</span>
            <span>✓ Web, tablet y Android</span>
            <span>✓ Control parental real</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden>
          <div className="blob" />
          <div className="mascot">
            <Logo size={220} animated />
          </div>
          <div className="float b1">¿jugamos Adopt Me? 🐶</div>
          <div className="float b2">📞 Mati te está llamando</div>
          <div className="float b3">✅ Papá aprobó a Valen</div>
          <div className="float b4">⚑ alerta: mala palabra</div>
          <div className="spark s1">✦</div>
          <div className="spark s2">✸</div>
          <div className="spark s3">✦</div>
        </div>
      </section>

      <div className="marquee" aria-hidden>
        <div className="track">
          {[...GAMES, ...GAMES].map((g, i) => (
            <span key={i}>
              {g} <i>✦</i>
            </span>
          ))}
        </div>
      </div>

      <StorySection />

      <section className="features" id="seguridad">
        <div className="section-head" data-reveal>
          <span className="kicker">Seguridad primero</span>
          <h2>Todo lo que una familia necesita, nada que sobre</h2>
        </div>
        <div className="grid">
          {FEATURES.map((f, i) => (
            <article key={f.title} className={`card tint-${f.tint}`} data-reveal style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
              <div className="emoji">{f.emoji}</div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="parents" id="papas">
        <div className="parents-copy" data-reveal>
          <span className="kicker">Panel para mamá y papá</span>
          <h2>Entiende su mundo en 30 segundos</h2>
          <ul>
            <li>📈 Actividad por día y por hora (¿chatean a medianoche?)</li>
            <li>👥 Con quién hablan más y quién dijo qué</li>
            <li>🗂️ Registro con filtros, orden y búsqueda</li>
            <li>👨‍👩‍👧 Varios hijos en una sola cuenta, y co-papás invitados</li>
          </ul>
        </div>
        <div className="dash" data-reveal>
          <div className="dash-top">
            <div className="stat t1"><b>1.284</b><span>mensajes</span></div>
            <div className="stat t2"><b>3</b><span>alertas</span></div>
            <div className="stat t3"><b>42 min</b><span>en llamadas</span></div>
          </div>
          <div className="bars">
            {[30, 55, 42, 70, 38, 88, 64, 50, 76, 45, 92, 60].map((h, i) => (
              <div key={i} className="bar" style={barStyle(h, i)}>
                <span style={{ height: `${Math.round(h / 6)}%` }} />
              </div>
            ))}
          </div>
          <div className="donut">
            <svg viewBox="0 0 42 42">
              <circle cx="21" cy="21" r="15.9" className="ring" />
              <circle cx="21" cy="21" r="15.9" className="seg a" />
              <circle cx="21" cy="21" r="15.9" className="seg b" />
              <circle cx="21" cy="21" r="15.9" className="seg c" />
            </svg>
            <div className="legend">
              <span><i className="a" />Malas palabras</span>
              <span><i className="b" />Burlas</span>
              <span><i className="c" />Datos personales</span>
            </div>
          </div>
        </div>
      </section>

      <section className="faq" id="faq">
        <div className="section-head" data-reveal>
          <span className="kicker">Preguntas frecuentes</span>
          <h2>Lo que nos preguntan las familias</h2>
        </div>
        {FAQ.map(([q, a]) => (
          <details key={q} data-reveal>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>

      <section className="final">
        <div className="final-card" data-reveal>
          <Logo size={96} animated />
          <h2>Arma la pandilla hoy</h2>
          <p>Crea tu cuenta, agrega a tus peques y comparte el código de amistad con las otras familias.</p>
          <div className="cta center">
            <button className="btn sunshine lg" onClick={() => go(auth.isSignedIn ? '/app' : '/sign-up')}>Crear cuenta gratis</button>
            <button className="btn secondary lg" onClick={() => go('/sign-in')}>Ya tengo cuenta</button>
          </div>
        </div>
      </section>

      <footer className="foot">
        <Wordmark height={28} tone={name === 'dark' ? 'cream' : 'ink'} />
        <span>Hecho con 🧡 en Chile · {new Date().getFullYear()}</span>
        <a href={`https://github.com/${env.githubRepo}`} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>
  );
}
