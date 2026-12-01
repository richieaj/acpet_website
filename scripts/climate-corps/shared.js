// Shared look and building blocks of the Climate Corps pages: the ACPET page layout (banner, breadcrumbs,
// navy headings with a highlighted word) in the Climate Corps colours, with the programme's own artwork.
import { escapeHtml as esc } from '../../src/render.js';

export { esc };

export const SOURCE = 'https://x.ashoka.edu.in';

/** Where each Climate Corps page lives on this site. */
export const PAGES = {
  fellowship: { slug: 'climate-corps', name: 'Climate Corps' },
  host: { slug: 'climate-corps/host-a-fellow', name: 'Host a Fellow' },
  fellow: { slug: 'climate-corps/become-a-fellow', name: 'Become a Fellow' },
  training: { slug: 'climate-corps/training', name: 'Training' },
};
export const href = (key) => `/${PAGES[key].slug}/`;

/** The pictures live in the media library under this folder (copied there from ./assets). */
export const ASSET_DIR = '/wp-content/uploads/climate-corps';
export const asset = (file) => `${ASSET_DIR}/${file}`;

export const LINKS = {
  hostApply: 'https://www.tfaforms.com/5232092',
  hostBrochure: 'https://drive.google.com/file/d/1roWQ8jxS-f-e_KCD64u4CQSMH9rzResf/view?usp=sharing',
  fellowApply: 'https://environmentaldefensefund.my.site.com/EDFCCFellowPortal/s/login/',
  fellowBrochure: 'https://drive.google.com/file/d/1l8Q8G4hQjryAjC3gmFYKHgJsLGVitrRi/view?usp=drive_link',
  roleDescription: 'https://drive.google.com/file/d/1qX1YyIpAAK4zZCo1S625d1vukmtk8UM3/view?usp=sharing',
  edfProjects: 'https://business.edf.org/climate-corps/projects/?filter%5Bcountry%5D=434',
  network: 'https://business.edf.org/climate-corps/network/',
  summit: `${SOURCE}/climate-workforce-summit/`,
  blogs: `${SOURCE}/category/climate-corps-blogs/`,
  linkedin: 'https://www.linkedin.com/company/ashoka-environmental-defense-climate-corps-fellowship/',
  instagram: 'https://www.instagram.com/climatecorpsindia/',
};

// ---------- small helpers ----------

/** A link to another site: opens in a new tab. */
export const ext = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${text}</a>`;
export const heading = (first, rest) => `<h2>${esc(first)} <span>${esc(rest)}</span></h2>`;
/** The programme's own artwork. Decorative (alt=""), because the heading next to it says the same. */
export const art = (file, size = 88) => `<img class="cc-art" src="${asset(file)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
/** Button: internal pages open in place, other sites in a new tab. */
export const button = (url, text, kind = 'solid') => {
  const external = /^https?:/.test(url);
  return `<a class="cc-btn cc-btn-${kind}" href="${esc(url)}"${external ? ' target="_blank" rel="noopener"' : ''}>${esc(text)}</a>`;
};
export const list = (items) => `<ul class="cc-list">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
export const block = (id, label, html, type = 'section') => ({ id, label, type, html });

// ---------- styles ----------

export const CSS = `<style>
.cc{--cc-green:#009934;--cc-green-bright:#22C55E;--cc-navy:#0D3862;--cc-ink:#292929;--cc-light:#FAFAFA;--cc-forest:#1a3a2a;--cc-line:#e6ece8}
.cc h2{color:var(--cc-navy)}
.cc h2 span{color:var(--cc-green)}
.cc-section{padding:56px 0}
.cc-section.cc-tint{background:var(--cc-light)}
.cc-lead{font-size:1.15rem;line-height:1.7;color:var(--cc-ink)}
.cc p,.cc li{line-height:1.7}
.cc-section a:not(.cc-btn):not(.cc-chip):not(.cc-explore-link):not(.cc-project){color:var(--cc-navy);font-weight:600;text-decoration:underline;text-decoration-color:var(--cc-green);text-decoration-thickness:2px;text-underline-offset:3px}
.cc-section a:not(.cc-btn):not(.cc-chip):not(.cc-explore-link):not(.cc-project):hover{color:var(--cc-green)}
.cc.cc-tabs .programLinksContainer{margin-bottom:0}
.cc.cc-tabs .programLinksContainer .programLinkList ul li.active,.cc.cc-tabs .programLinksContainer .programLinkList ul li.active a{color:var(--cc-green);border-bottom-color:var(--cc-green)}
.cc.cc-tabs .programLinksContainer .programLinkList ul li.active a{border-bottom-color:transparent;padding-bottom:0;color:inherit}
.cc.cc-tabs .programLinksContainer .programLinkList ul a:hover,.cc.cc-tabs .programLinksContainer .programLinkList ul a:focus-visible{border-bottom-color:var(--cc-green);color:var(--cc-ink)}
.cc.cc-tabs .programLinksContainer .programLinkList .dropdown .btn{box-shadow:0 .25em var(--cc-green)}
.cc.cc-tabs .programLinksContainer .programLinkList .dropdown .dropdown-toggle:after{background-image:url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%23009934' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e")}
@media (min-width:1200px){.cc.cc-tabs .programLinksContainer .programLinkList ul>li+li{margin-left:40px}}
@media (max-width:1199px){.cc.cc-tabs .programLinksContainer .programLinkList .dropdown-menu a{display:block;color:var(--cc-ink);text-decoration:none}.cc.cc-tabs .programLinksContainer .programLinkList .dropdown-menu li.active a{color:var(--cc-green)}}
.cc.cc-tabs .programLinksContainer .programLinkList .dropdown .dropdown-menu a:hover,.cc.cc-tabs .programLinksContainer .programLinkList .dropdown .dropdown-menu a:focus{color:var(--cc-green);box-shadow:0 .25em var(--cc-green)}
.cc-btn{display:inline-block;border-radius:6px;padding:14px 40px;font-weight:700;font-size:1.05rem;text-decoration:none;border:2px solid var(--cc-green);transition:background-color .25s ease,color .25s ease,border-color .25s ease}
.cc-btn-solid{background:var(--cc-green);color:#fff}
.cc-btn-solid:hover,.cc-btn-solid:focus-visible{background:#fff;color:var(--cc-green)}
.cc-btn-light{background:#fff;color:#060000;box-shadow:0 0 10px rgba(0,0,0,.65)}
.cc-btn-light:hover,.cc-btn-light:focus-visible{background:var(--cc-green);color:#fff}
.cc-banner .cc-btn-solid:hover,.cc-banner .cc-btn-solid:focus-visible{border-color:#fff;color:#000}
.cc a:focus-visible,.cc button:focus-visible{outline:3px solid var(--cc-green-bright);outline-offset:3px}
.cc-banner{background-size:cover!important;background-position:70% center!important}
.cc-banner .overlay{background:linear-gradient(90deg,rgba(13,56,98,.85) 0%,rgba(13,56,98,.55) 50%,rgba(13,56,98,.28) 100%);opacity:1}
.cc-banner .programTemplateBannerContent .pageTitle{border-left-color:var(--cc-green)}
.cc-banner h1{font-size:2.4rem;line-height:1.25;max-width:820px}
.cc-banner .cc-tagline{color:#fff;font-size:1.15rem;font-weight:600;max-width:720px;margin:8px 0 0}
.cc-banner .cc-caption{position:absolute;right:16px;bottom:10px;z-index:1;margin:0;color:var(--cc-light);font-size:.8rem;font-style:italic}
.cc-art{display:block;width:88px;height:88px;object-fit:contain}
.cc-center .cc-art{margin:0 auto}
.cc-stat{text-align:center;padding:8px}
.cc-stat .cc-art{width:72px;height:72px;margin:0 auto}
.cc-stat .cc-num{display:block;font-size:2.6rem;font-weight:800;color:var(--cc-green);line-height:1.1;margin:14px 0 6px}
.cc-stat .cc-num small{font-size:1.2rem}
.cc-stat p{margin:0;color:var(--cc-ink)}
.cc-item h3{font-size:1.15rem;font-weight:700;color:var(--cc-navy);margin:14px 0 8px}
.cc-item p{margin:0;color:var(--cc-ink);font-size:.95rem}
.cc-card{background:#fff;border:1px solid var(--cc-line);border-radius:12px;padding:28px 22px;height:100%}
.cc-timeline{list-style:none;margin:0;padding:0;position:relative}
.cc-timeline:before{content:"";position:absolute;left:0;top:0;bottom:0;width:8px;background:var(--cc-green)}
.cc-timeline>li{position:relative;display:grid;grid-template-columns:200px 1fr;gap:24px;padding:0 0 40px 72px}
.cc-timeline>li:last-child{padding-bottom:0}
.cc-timeline .cc-pin{position:absolute;left:18px;top:0;color:var(--cc-green);font-size:2.4rem;line-height:1}
.cc-timeline .cc-pin:before{position:relative}
.cc-timeline>li:after{content:"";position:absolute;left:8px;top:15px;width:14px;height:6px;background:var(--cc-green)}
.cc-timeline .cc-when{font-weight:700;font-size:1.15rem;color:var(--cc-ink);line-height:1.3;padding-top:6px}
.cc-timeline .cc-art{width:60px;height:60px;margin-bottom:8px}
.cc-timeline h3{font-family:Georgia,"GeorgiaCustom",serif;font-size:1.15rem;color:var(--cc-ink);font-weight:700;margin:0 0 8px}
.cc-timeline p{margin:0 0 8px;color:var(--cc-ink)}
.cc-list{padding-left:1.2rem;margin:0 0 1rem}
.cc-list li{margin-bottom:6px}
.cc-list li::marker{color:var(--cc-green)}
.cc-benefits{list-style:none;padding:0;margin:0}
.cc-benefits li{display:flex;gap:18px;align-items:center;margin-bottom:18px}
.cc-benefits .cc-art{flex-shrink:0}
.cc-panel{background:#fff;border-radius:12px;padding:28px;height:100%;border:1px solid var(--cc-line)}
.cc-panel h3{font-size:1.15rem;font-weight:700;color:var(--cc-navy);margin-bottom:20px}
.cc-facts{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}
.cc-facts li{background:#fff;border:1px solid var(--cc-line);border-left:4px solid var(--cc-green);border-radius:8px;padding:16px 18px}
.cc-facts strong{display:block;color:var(--cc-navy)}
.cc-project{display:block;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);transition:transform .25s ease,box-shadow .25s ease}
.cc-project:hover,.cc-project:focus-visible{transform:translateY(-4px);box-shadow:0 10px 20px rgba(0,0,0,.12)}
.cc-project img{display:block;width:100%;height:auto;aspect-ratio:24/25;object-fit:cover}
.cc-chips{list-style:none;display:flex;flex-wrap:wrap;justify-content:center;gap:16px;padding:0;margin:28px 0 0}
.cc-chip{display:flex;align-items:center;justify-content:center;text-align:center;width:200px;min-height:52px;padding:6px 18px;background:#fff;border:2px solid var(--cc-green-bright);border-radius:12px;color:#000;font-size:.9rem;font-weight:500;line-height:1.2;text-decoration:none;box-shadow:0 2px 6px rgba(0,0,0,.05);transition:transform .25s ease,background-color .25s ease,color .25s ease,box-shadow .25s ease}
.cc-chip:hover,.cc-chip:focus-visible{background:var(--cc-green-bright);color:#fff;transform:translateY(-6px);box-shadow:0 10px 20px rgba(0,0,0,.12)}
.cc-quote{margin:0;background:#fff;border:1px solid var(--cc-line);border-radius:17px;padding:28px;height:100%;display:flex;flex-direction:column}
.cc-quote:before{content:"\\201C";font-family:Georgia,serif;font-size:4rem;line-height:.6;color:var(--cc-green);display:block;margin-bottom:8px}
.cc-quote blockquote{margin:0 0 18px;color:var(--cc-ink);flex-grow:1}
.cc-quote figcaption{display:flex;align-items:center;gap:14px}
.cc-quote .cc-face{width:56px;height:56px;border-radius:50%;object-fit:cover;flex-shrink:0}
.cc-quote figcaption strong{display:block;color:var(--cc-navy)}
.cc-quote figcaption span span{font-size:.9rem;color:#4b5563}
.cc-faq .nav-tabs{border-bottom:2px solid var(--cc-green);gap:6px}
.cc-faq .nav-link{color:var(--cc-ink);font-weight:600;border:0;border-radius:8px 8px 0 0;padding:12px 28px}
.cc-faq .nav-link.active,.cc-faq .nav-link:hover{background:var(--cc-green);color:#fff}
.cc-faq .accordion{--bs-accordion-active-color:var(--cc-navy);--bs-accordion-active-bg:var(--cc-light);--bs-accordion-btn-focus-box-shadow:0 0 0 .25rem rgba(0,153,52,.25);--bs-accordion-btn-icon:url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23009934' stroke-linecap='round' stroke-linejoin='round'%3e%3cpath d='M2 5L8 11L14 5'/%3e%3c/svg%3e");--bs-accordion-btn-active-icon:url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23292929' stroke-linecap='round' stroke-linejoin='round'%3e%3cpath d='M2 5L8 11L14 5'/%3e%3c/svg%3e")}
.cc-faq .accordion-item{border:0;border-bottom:1px solid var(--cc-line)}
.cc-faq .accordion-button{font-weight:600;color:var(--cc-ink)}
.cc-explore{background:var(--cc-forest);border-radius:14px;padding:36px 24px;text-align:center;color:#fff}
.cc-explore .cc-label{color:#fff;font-size:1.1rem;font-weight:500;margin:0 0 6px}
.cc-explore .cc-label-small{color:#fff;text-transform:uppercase;letter-spacing:.1em;font-size:.9rem;margin-bottom:14px}
.cc-explore-link{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:200px;min-height:44px;padding:10px 16px;border:1px solid rgba(255,255,255,.35);border-radius:6px;color:#fff;text-decoration:none;font-size:.9rem;transition:background-color .2s ease,border-color .2s ease}
.cc-explore-link:hover,.cc-explore-link:focus-visible{color:#fff;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.7)}
.cc-social a{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:var(--cc-green);color:#fff!important;font-size:1.2rem;text-decoration:none!important}
.cc-social a:hover,.cc-social a:focus-visible{background:var(--cc-navy)}
.cc-topics{columns:2;column-gap:32px}
.cc-topics li{break-inside:avoid}
@media (max-width:991px){.cc-timeline>li{grid-template-columns:1fr;gap:4px}}
@media (max-width:767px){.cc-section{padding:40px 0}.cc-banner h1{font-size:1.7rem}.cc-banner .cc-caption{position:static;padding:0 16px 8px}.cc-btn{padding:12px 28px}.cc-chip{width:150px}.cc-stat .cc-num{font-size:2.1rem}.cc-topics{columns:1}.cc-timeline>li{padding-left:60px}.cc-benefits .cc-art{width:72px!important;height:72px!important}}
@media (prefers-reduced-motion:reduce){.cc *{transition:none!important}.cc-chip:hover,.cc-project:hover{transform:none}}
</style>`;

// ---------- page parts ----------

export const styles = () => block('cc00styles', 'Styles', CSS, 'style');

/** The ACPET banner with the page's own photo. */
// focus: which part of the photo stays in view when the banner crops it (CSS background-position), e.g. faces near the top.
export function banner({ title, image, caption, tagline = '', buttons = [], focus = '', label = 'Climate Corps' }) {
  return block('cc01banner', 'Banner', `<section class="programTemplateBannerContainer cc cc-banner" style="background-image: url('${asset(image)}');${focus ? ` background-position: ${focus} !important;` : ''}">
  <div class="overlay"></div>
  <div class="container"><div class="row"><div class="col-12 col-lg-9"><div class="programTemplateBannerContent">
    <span class="pageTitle">${esc(label)}</span>
    <h1>${esc(title)}</h1>
    ${tagline ? `<p class="cc-tagline">${esc(tagline)}</p>` : ''}
    ${buttons.length ? `<div class="d-flex flex-wrap gap-3 mt-4">${buttons.map(([url, text, kind]) => button(url, text, kind)).join('')}</div>` : ''}
  </div></div></div></div>
  ${caption ? `<p class="cc-caption">${esc(caption)}</p>` : ''}
</section>`);
}

/** The four pages in the order the section links show them, with the name each link uses. */
export const SECTION = [['fellowship', 'Overview'], ['host', 'Host a Fellow'], ['fellow', 'Become a Fellow'], ['training', 'Training']];

/**
 * ACPET breadcrumbs (Home › ACPET Home › Climate Corps › this page), then the theme's section links bar
 * (programLinksContainer): the four Climate Corps pages side by side with this one marked, so moving between
 * them reads as moving through one programme. Below 1200px the theme shows the bar as a dropdown button.
 */
export function crumbs(key) {
  const trail = key === 'fellowship'
    ? '<li>Climate Corps</li>'
    : `<li><a href="${href('fellowship')}">Climate Corps</a></li><li>${esc(PAGES[key].name)}</li>`;
  const current = SECTION.find(([k]) => k === key)[1];
  const links = SECTION.map(([k, name]) => (k === key
    ? `<li class="active"><a href="${href(k)}" aria-current="page">${esc(name)}</a></li>`
    : `<li><a href="${href(k)}">${esc(name)}</a></li>`)).join('');
  return block('cc02crumbs', 'Breadcrumbs and section links', `<section class="programLinksBreadCrumbsContainer cc cc-tabs">
  <div class="bannerBreadCrumbs"><div class="container"><div class="row"><div class="col-12"><div class="breadCrumbsList">
    <ul>
      <li><a href="/" aria-label="Home"><img src="/wp-content/themes/ACPET/images/icons/iconHome.svg" alt="Home"></a></li>
      <li><a href="/">ACPET Home</a></li>
      ${trail}
    </ul>
  </div></div></div></div></div>
  <nav class="programLinksContainer" aria-label="Climate Corps pages"><div class="container"><div class="programLinkList">
    <div class="dropdown">
      <button class="btn dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">${esc(current)}</button>
      <ul class="dropdown-menu">${links}</ul>
    </div>
  </div></div></nav>
</section>`);
}

/** A section in the ACPET "about" style. */
export const section = (id, label, inner, { tint = false, extra = '' } = {}) => block(id, label,
  `<section class="aboutThisContainer cc cc-section${tint ? ' cc-tint' : ''}${extra ? ` ${extra}` : ''}">\n  <div class="container">\n${inner}\n  </div>\n</section>`);

/** Icon, heading and text, centred, in a row of up to four. */
export const itemGrid = (items, { card = false, center = true } = {}) => `<div class="row g-4 mt-1${center ? ' text-center cc-center' : ''}">
${items.map(([file, title, text]) => `<div class="col-12 col-md-6 col-lg-3"><div class="cc-item${card ? ' cc-card' : ''}">${art(file)}<h3>${esc(title)}</h3><p>${esc(text)}</p></div></div>`).join('\n')}
</div>`;

export const SECTORS = [
  ['sector-agriculture.png', 'Agriculture/Food Systems', 'Incorporating climate smart practices, measuring and reducing emissions across the agricultural and food value chains'],
  ['sector-finance.png', 'Sustainable Finance', 'Climate risk assessment, sustainable financing, climate-related policy and disclosures, investing in net-zero transition'],
  ['sector-freight.png', 'Freight & Logistics', 'Reducing Scope 3 emissions, engaging suppliers on sustainability initiatives, zero-emission medium and heavy-duty vehicle fleets'],
  ['sector-manufacturing.png', 'Manufacturing', 'Reducing emissions, incorporating material circularity to manufacturing processes, enabling efficient industrial operations'],
];

export const AREAS = [
  ['area-climate-risk.png', 'Climate Risk Assessment', 'Identifying physical and transition risks, estimating financial implications, integrating climate risk into business strategy, understanding risk mitigation strategies for identified climate risks, learning relevant regulations and reporting requirements'],
  ['area-finance.png', 'Climate Finance & Carbon Markets', 'Exploring innovative green finance instruments (green bonds, sustainability-linked loans, etc.), climate funds, global and Indian carbon markets (compliance and voluntary markets), carbon trading methodologies, carbon project development, etc.'],
  ['area-supply-chain.png', 'Supply Chain Sustainability', 'Measuring and reducing Scope 3 emissions, implementing sustainable procurement strategies and supplier engagement, integrating renewable energy and resource efficiency, developing criteria for sustainable supply chain and their assessment'],
  ['area-reporting.png', 'Reporting and Disclosures', 'International & national ESG frameworks, standards, and ratings, India’s BRSR framework & alignment with ESG metrics & national guidelines, impact on investment decisions & stakeholder trust, double materiality, reporting challenges & tech-led solutions'],
];

/** The four global numbers, each with its original icon. */
export const stats = (numbers) => `<div class="row g-4 mt-2">
${[['stat-organisations.png', 'organisations have worked with Climate Corps'], ['stat-network.png', 'members of our growing global network of host partners'], ['stat-fortune-100.png', 'of Fortune 100 companies have worked with Climate Corps'], ['stat-savings.png', 'in energy savings identified by fellows']]
    .map(([file, text], i) => `<div class="col-6 col-lg-3"><div class="cc-stat">${art(file, 72)}<span class="cc-num">${numbers[i]}</span><p>${esc(text)}</p></div></div>`).join('\n')}
</div>`;

/** A vertical timeline: [when, icon, title, [[bold, text]...] or html]. */
export const timeline = (steps) => `<ol class="cc-timeline mt-4">
${steps.map(([when, file, title, body]) => `<li><i class="fa-solid fa-location-dot cc-pin" aria-hidden="true"></i><span class="cc-when">${esc(when)}</span><div>${art(file, 60)}<h3>${esc(title)}</h3>${typeof body === 'string' ? body : body.map(([b, t]) => `<p><strong>${esc(b)}:</strong> ${esc(t)}</p>`).join('')}</div></li>`).join('\n')}
</ol>`;

export const PROJECTS = [
  ['project-agriculture.jpg', 'Climate Smart Agriculture & Food Systems'],
  ['project-freight.jpg', 'Freight, Logistics and Supply Chain Sustainability'],
  ['project-finance.png', 'Sustainable Finance'],
  ['project-manufacturing.jpg', 'Sustainable Manufacturing'],
];
export const projects = () => `<div class="row g-4 mt-1">
${PROJECTS.map(([file, label]) => `<div class="col-6 col-lg-3"><a class="cc-project" href="${esc(LINKS.edfProjects)}" target="_blank" rel="noopener"><img src="${asset(file)}" alt="${esc(label)} projects" width="240" height="250" loading="lazy"></a></div>`).join('\n')}
</div>
<div class="mt-4">${button(LINKS.edfProjects, 'View All Past Projects')}</div>`;

/** Testimonials: [quote, name, role, photo]. */
export const quotes = (items) => `<div class="row g-4 mt-1">
${items.map(([q, name, role, photo]) => `<div class="col-12 col-md-6 col-lg-4"><figure class="cc-quote"><blockquote><p class="mb-0">${esc(q)}</p></blockquote><figcaption><img class="cc-face" src="${asset(photo)}" alt="" width="56" height="56" loading="lazy"><span><strong>${esc(name)}</strong><span>${esc(role)}</span></span></figcaption></figure></div>`).join('\n')}
</div>`;

export function accordion(id, items) {
  return `<div class="accordion" id="${id}" data-cms-widget="accordion">${items.map(([q, a], i) => {
    const n = i + 1;
    return `<div class="accordion-item"><h3 class="accordion-header" id="${id}-h${n}"><button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#${id}-c${n}" aria-expanded="false" aria-controls="${id}-c${n}">${esc(q)}</button></h3>`
      + `<div id="${id}-c${n}" class="accordion-collapse collapse" aria-labelledby="${id}-h${n}" data-bs-parent="#${id}"><div class="accordion-body">${a}</div></div></div>`;
  }).join('')}</div>`;
}

export function tabs(id, panes) {
  const nav = panes.map(([label], i) => `<li class="nav-item" role="presentation"><button class="nav-link${i ? '' : ' active'}" id="${id}-${i + 1}-tab" data-bs-toggle="tab" data-bs-target="#${id}-${i + 1}" type="button" role="tab" aria-controls="${id}-${i + 1}" aria-selected="${!i}">${esc(label)}</button></li>`).join('');
  const body = panes.map(([, html], i) => `<div class="tab-pane fade${i ? '' : ' show active'}" id="${id}-${i + 1}" role="tabpanel" aria-labelledby="${id}-${i + 1}-tab" tabindex="0">${html}</div>`).join('');
  return `<div data-cms-widget="tabs"><ul class="nav nav-tabs" role="tablist">${nav}</ul><div class="tab-content pt-3">${body}</div></div>`;
}

/** The dark green call-to-action panel, then contact, social links and the EDF trademark line. */
export function closing({ lines = [], label = '', links }) {
  return block('cc99closing', 'Explore more', `<section class="cc cc-section">
  <div class="container">
    <div class="cc-explore">
      ${lines.map((l) => `<p class="cc-label">${esc(l)}</p>`).join('\n      ')}
      ${label ? `<p class="cc-label-small">${esc(label)}</p>` : ''}
      <div class="d-flex flex-wrap justify-content-center gap-3${lines.length ? ' mt-3' : ''}">
        ${links.map(([fa, text, url]) => `<a class="cc-explore-link" href="${esc(url)}"${/^https?:/.test(url) ? ' target="_blank" rel="noopener"' : ''}><i class="fa-solid ${fa}" aria-hidden="true"></i>${esc(text)}</a>`).join('\n        ')}
      </div>
    </div>
    <div class="text-center mt-4">
      <p>Contact <a href="mailto:climatecorpsindia@ashoka.edu.in">climatecorpsindia@ashoka.edu.in</a> for any queries.</p>
      <p class="mb-2">Follow Ashoka-Environmental Defense Fund Climate Corps Fellowship on</p>
      <div class="cc-social d-flex justify-content-center gap-3">
        <a href="${LINKS.linkedin}" target="_blank" rel="noopener" aria-label="Climate Corps on LinkedIn"><i class="fa-brands fa-linkedin-in" aria-hidden="true"></i></a>
        <a href="${LINKS.instagram}" target="_blank" rel="noopener" aria-label="Climate Corps on Instagram"><i class="fa-brands fa-instagram" aria-hidden="true"></i></a>
      </div>
      <p class="small text-muted mt-4 mb-0">Environmental Defense Fund and Climate Corps is the registered trademark of the Environmental Defense Fund, Inc. Used with permission.</p>
    </div>
  </div>
</section>`);
}

// ---------- FAQ answers shared by several pages ----------

export const TOUCHPOINTS = `<p>Climate Corps periodically engages with the fellows and hosts through structured touchpoints to ensure the smooth running of projects. Schedule of touchpoints:</p>
<p><em>Kick off between fellow, host, Climate Corps team within a week of the start of the fellowship:</em><br>To get aligned on the project and timelines and to provide any resource-related or expert connection support to fellows and hosts</p>
<p><em>Monthly meetings between fellow and Climate Corps team:</em><br>To ensure desired progress is being made on the project and provide any support that the fellow or host may require from Climate Corps. It’s optional for hosts to attend these meetings.</p>
<p><em>End point meeting between fellow, host, and Climate Corps team towards the end of the project:</em><br>Here, the fellow gives a presentation on project goals, results, outcomes, and impact to both the host and Climate Corps and shares their learnings.</p>
<p>Post the presentation, the fellow also submits final deliverables to Climate Corps, including a report and public summary, after getting them approved by the host. This marks the formal conclusion of the engagement between the fellow and the host.</p>`;

export const FAQ_HOSTS = [
  ['What types of organisations can participate?', '<p>The programme works with a diverse range of organisations, including:</p><ul><li>Corporates across sectors</li><li>Startups and climate tech companies</li><li>Nonprofits and social enterprises</li><li>Public sector organisations</li></ul><p>Any organisation looking to advance its sustainability journey can benefit from hosting a fellow.</p>'],
  ['Who are Climate Corps fellows?', '<p>Fellows are carefully selected, Master’s level students or early-career professionals with at least 2 years of work experience and a demonstrated interest in climate and sustainability. They come from diverse disciplines and bring fresh perspectives, structured thinking, and a willingness to engage deeply with complex business challenges.</p><p>All fellows are trained in emerging sustainability areas and practical problem-solving before starting their projects, enabling them to contribute meaningfully from day one.</p>'],
  ['How are fellows matched with organisations?', '<p>Matching is based on:</p><ul><li>Project requirements and technical needs of the hosts</li><li>Fellows’ skills, backgrounds, and interests</li><li>Sectoral alignment</li></ul><p>The goal is to ensure a strong fit that maximises both impact and learning.</p>'],
  ['What is the duration of the fellowship?', '<p>Each fellowship project typically runs for either 3 months or 6 months after mutual alignment between the fellow and host.</p>'],
  ['Is there a cost involved in hosting a fellow?', '<p>Yes, each fellow receives a monthly stipend of INR 50,000, which is borne by the host.</p>'],
  ['Will the fellow work full-time on the project?', '<p>Yes. Fellows are expected to work full-time on their assigned projects during the placement phase, ensuring focused and consistent progress.</p>'],
  ['What is expected from host organisations?', '<p>Host organisations are expected to:</p><ul><li>Define project scope with deliverables</li><li>Nominate a point of contact/mentor for the fellow</li><li>Provide relevant data, context, and access required for the project</li><li>Offer periodic feedback and guidance to the fellows</li><li>Participate in check-ins with the Climate Corps team to ensure alignment</li><li>Review and approve the fellows’ project deliverables as part of the fellowship.</li></ul><p>The Climate Corps team supports both fellows and hosts to ensure smooth execution.</p>'],
  ['What is the role of Climate Corps once the fellow starts working with the host?', TOUCHPOINTS],
  ['How is the confidentiality of our data ensured?', '<p>Climate Corps recognises that fellows may work with sensitive organisational data. Fellows are expected to adhere to strict standards of professionalism, integrity, and confidentiality throughout their engagement.</p><p>We encourage hosts to clearly communicate any specific confidentiality requirements at the outset to ensure alignment.</p><p>Fellows and hosts are not expected to submit or share any confidential information with the Climate Corps.</p>'],
  ['Can we hire the fellow after the programme?', '<p>Yes. Many host organisations choose to continue working with fellows beyond the programme, either through full-time roles or extended engagements. Please note that any such arrangements are made directly between the fellow and the host organisation. Climate Corps does not play a role in or influence these decisions.</p>'],
  ['How do we get started?', `<p>To host a fellow, contact <a href="mailto:paridhi.mishra@ashoka.edu.in">paridhi.mishra@ashoka.edu.in</a>, and let’s have a scoping discussion about your organisation’s priorities and project requirements.</p><p>You can also apply to become a host ${ext(LINKS.hostApply, 'here')}.</p>`],
];

export const FAQ_FELLOWS = [
  ['Who is the fellowship for?', '<p>The fellowship is open to applicants currently enrolled in Master’s or post-graduate programs, or who have graduated within the last 5 years (not earlier than 1 July 2022), from a degree program in engineering, finance, business, sustainability, environmental management, public policy, or other relevant fields.</p>'],
  ['I am graduating in 2027. Am I eligible for the fellowship?', '<p>Yes. As long as you are able to commit full-time to the fellowship project (3 or 6 months) between April and September 2027, you are eligible to apply.</p>'],
  ['I completed my master’s in 2022. Am I still eligible?', '<p>Applicants who have graduated on 1 July 2022 or later (within the past 5 years) are eligible to apply.</p>'],
  ['I have a full-time offer after my master’s. Can I still apply?', '<p>Yes. If you can commit full-time to the fellowship project for at least 3 months between April to September, you are eligible.</p>'],
  ['Is the fellowship full-time or part-time?', '<p>The fellowship is a <strong>full-time commitment.</strong></p>'],
  ['Which fellowship duration is right for me — 3 months or 6 months?', '<ul><li>If you are looking for a summer internship or have a limited period to commit, the 3-month option is suitable.</li><li>If you are seeking a more immersive experience, exploring a career pivot, or wish to contribute over a longer period, the 6-month option would be ideal.</li></ul>'],
  ['What is the stipend?', '<p>Each fellow receives a fixed stipend of <strong>Rs 50,000 per month</strong> of their fellowship.</p><p>Additionally, the fellow is eligible to receive a one-time relocation allowance of up to Rs. 30,000 for expenses incurred towards accommodation and travel, subject to submission of invoices and payment receipts, only after completing the fellowship and submitting all final deliverables.</p>'],
  ['Is there a training period? Why is it compulsory?', `<p>Yes. Training ensures all fellows begin with a strong foundational understanding of climate and sustainability. Sessions are conducted virtually by experts and industry leaders. Climate Corps Training is conducted in three phases, which for the 2027 cycle will be as follows:</p><ul><li>Asynchronous in January 2027</li><li>Live Level UP (Understand + Practice) in February–March 2027</li><li>Continued Learning in April–September 2027</li></ul><p>Learn more about the training <a href="${href('training')}">here</a>.</p><p>Attendance is <strong>mandatory</strong>, as the <strong>certificate of completion</strong> is awarded only after meeting participation requirements.</p>`],
  ['What is a host organisation? Who will I report to?', '<p>The host organisation is where you will work during your fellowship. Fellows are matched with host organisations based on skills, experience, and interests. Each host assigns a supervisor/reporting manager who acts as your primary point of contact and guide throughout the fellowship.</p>'],
  ['What is the matching process, and how long does it take?', '<p>The matching process considers your skills, experience, and interests alongside the project requirements of host organisations. Matching takes place in February and March.</p>'],
  ['What is the role of Climate Corps once the fellow starts working with the host?', TOUCHPOINTS],
  ['What happens after the fellowship?', `<p>You will join the Global Climate Corps alumni network, gaining access to a global community of climate leaders and professionals. Learn more about the network ${ext(LINKS.network, 'here')}.</p>`],
  ['How can I apply to become a fellow?', `<p>The Climate Corps applications for the 2027 cycle are now open. ${ext(LINKS.fellowApply, 'Apply here')}, and see the <a href="${href('fellow')}">Become a Fellow</a> page for the application timeline.</p>`],
];
