import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Logo from "../admin/Logo";
import { content, Lang } from "./content";
import "./site.css";

/** Apparition au défilement : chaque `.reveal` reçoit `.in` quand il entre à l'écran. */
function useReveal(dep: unknown) {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(".reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach((e) => e.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12 }
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [dep]);
}

function Check() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

const FEATURE_ICONS = [
  <path key="a" d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8" />,
  <path key="b" d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />,
  <path key="c" d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01" />,
  <path key="d" d="M3 3v18h18M7 15l4-4 3 3 5-6" />,
  <path key="e" d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />,
  <path key="f" d="M2 12h4l3-9 6 18 3-9h4" />,
];

const FIELD_ICONS = [
  <path key="a" d="M1 1l22 22M16.7 11.1A10.9 10.9 0 0 1 19 12.6M5 12.6a10.9 10.9 0 0 1 5.2-2.5M10.7 5.1A16 16 0 0 1 22.6 9M1.4 9a16 16 0 0 1 4.4-2.8M8.5 16.1a5 5 0 0 1 7 0M12 20h.01" />,
  <path key="b" d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6" />,
  <path key="c" d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />,
];

export default function Landing() {
  // ?lang=ar ouvre directement le site en arabe (lien à partager).
  const [lang, setLang] = useState<Lang>(() => {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (q === "ar" || q === "fr") return q;
    return (localStorage.getItem("gstock.site.lang") as Lang) || "fr";
  });
  const c = content[lang];
  useReveal(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = lang === "ar" ? "G-STOCK — إدارة تجارية ذكية" : "G-STOCK — Gestion commerciale intelligente";
    localStorage.setItem("gstock.site.lang", lang);
    return () => {
      document.documentElement.dir = "ltr";
      document.documentElement.lang = "fr";
    };
  }, [lang]);

  const toggle = () => setLang(lang === "fr" ? "ar" : "fr");

  return (
    <div className={`site ${lang === "ar" ? "is-ar" : ""}`}>
      <header className="site-nav">
        <div className="wrap nav-inner">
          <a href="#top" className="brand" aria-label="G-STOCK">
            <Logo size={36} />
            <span>G-STOCK</span>
          </a>
          <nav className="nav-links" aria-label="Sections">
            <a href="#features">{c.nav.features}</a>
            <a href="#how">{c.nav.how}</a>
            <a href="#field">{c.nav.field}</a>
          </nav>
          <div className="nav-actions">
            <button type="button" className="lang-btn" onClick={toggle}>
              {c.nav.lang}
            </button>
            <a href="#download" className="btn btn-primary btn-sm nav-cta">
              {c.nav.cta}
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ── Héros ── */}
        <section className="hero">
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <span className="eyebrow reveal">{c.hero.eyebrow}</span>
              <h1 className="reveal d1">{c.hero.title}</h1>
              <p className="lead reveal d2">{c.hero.lead}</p>
              <div className="hero-actions reveal d3">
                <a href="#download" className="btn btn-lime">
                  {c.hero.primary}
                </a>
                <a href="#features" className="btn btn-outline-light">
                  {c.hero.secondary}
                </a>
              </div>
              <span className="hero-note reveal d4">{c.hero.note}</span>
            </div>

            <div className="phone-stage reveal d2" aria-hidden="true">
              <div className="phone">
                <div className="phone-notch" />
                <div className="ph-head">
                  <strong>{c.phone.product}</strong>
                  <span>{c.phone.sub}</span>
                </div>
                <div className="ph-card">
                  <div className="ph-row">
                    <span>{c.phone.carton}</span>
                    <span className="num">24 000 F</span>
                  </div>
                  <div className="ph-row">
                    <span>{c.phone.fees}</span>
                    <span className="num">+ 3 000 F</span>
                  </div>
                  <div className="ph-sep" />
                  <div className="ph-row strong">
                    <span>{c.phone.cost}</span>
                    <span className="num">1 125 F</span>
                  </div>
                </div>
                <div className="ph-pill">{c.phone.method}</div>
                <div className="ph-result">
                  <span>{c.phone.suggested}</span>
                  <strong className="num">1 350 F</strong>
                  <div className="ph-chips">
                    <span>
                      {c.phone.margin} <b className="num">225 F</b>
                    </span>
                    <span className="num">16,7 %</span>
                  </div>
                  <div className="ph-accept">{c.phone.accept}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="wrap audience reveal">
            <span>{c.audience.title}</span>
            <ul>
              {c.audience.items.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Fonctionnalités ── */}
        <section id="features" className="section">
          <div className="wrap">
            <div className="section-head reveal">
              <span className="eyebrow dark">{c.features.eyebrow}</span>
              <h2>{c.features.title}</h2>
            </div>
            <div className="feature-grid">
              {c.features.items.map((f, i) => (
                <article key={f.t} className={`feature reveal d${(i % 3) + 1}`}>
                  <span className="feature-icon">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {FEATURE_ICONS[i]}
                    </svg>
                  </span>
                  <h3>{f.t}</h3>
                  <p>{f.d}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Prix suggéré ── */}
        <section className="section pricing">
          <div className="wrap pricing-grid">
            <div className="reveal">
              <span className="eyebrow">{c.pricing.eyebrow}</span>
              <h2>{c.pricing.title}</h2>
              <p className="lead">{c.pricing.lead}</p>
            </div>
            <div className="calc reveal d2">
              {c.pricing.rows.map(([k, v], i) => (
                <div key={k} className={`calc-row ${i === 2 ? "strong" : ""}`}>
                  <span>{k}</span>
                  <span className="num">{v}</span>
                </div>
              ))}
              <div className="calc-result">
                <span>{c.pricing.result}</span>
                <strong className="num">{c.pricing.resultValue}</strong>
              </div>
              <p className="calc-detail">{c.pricing.detail}</p>
            </div>
          </div>
        </section>

        {/* ── Terrain ── */}
        <section id="field" className="section">
          <div className="wrap">
            <div className="section-head reveal">
              <span className="eyebrow dark">{c.field.eyebrow}</span>
              <h2>{c.field.title}</h2>
            </div>
            <div className="field-grid">
              {c.field.items.map((f, i) => (
                <article key={f.t} className={`field-card reveal d${i + 1} ${i === 0 ? "violet" : ""}`}>
                  <div className="field-top">
                    <span className="feature-icon">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {FIELD_ICONS[i]}
                      </svg>
                    </span>
                    {i === 2 && <span className="soon">{c.field.soon}</span>}
                  </div>
                  <h3>{f.t}</h3>
                  <p>{f.d}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Étapes ── */}
        <section id="how" className="section how">
          <div className="wrap">
            <div className="section-head reveal">
              <span className="eyebrow dark">{c.how.eyebrow}</span>
              <h2>{c.how.title}</h2>
            </div>
            <ol className="steps">
              {c.how.steps.map((s, i) => (
                <li key={s.t} className={`step reveal d${i + 1}`}>
                  <span className="step-num num">{i + 1}</span>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Téléchargement ── */}
        <section id="download" className="section">
          <div className="wrap">
            <div className="final reveal">
              <div>
                <h2>{c.final.title}</h2>
                <p className="lead">{c.final.lead}</p>
                <ul className="final-points">
                  {c.features.items.slice(0, 3).map((f) => (
                    <li key={f.t}>
                      <Check /> {f.t}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="stores">
                {[c.final.store1, c.final.store2].map((s) => (
                  <div key={s} className="store">
                    <span className="store-soon">{c.final.soon}</span>
                    <strong>{s}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap footer-inner">
          <div className="brand">
            <Logo size={28} />
            <span>{c.footer.rights}</span>
          </div>
          <Link to="/login">{c.footer.admin}</Link>
        </div>
      </footer>
    </div>
  );
}
