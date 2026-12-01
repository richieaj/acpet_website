// Starting layouts for a new page, made of the theme's own sections (the same markup the imported pages use),
// so a new page looks like the rest of the site from the first moment and every part is editable.
import crypto from 'node:crypto';
import { escapeHtml as esc } from './render.js';

const id = () => crypto.randomBytes(5).toString('hex');
const block = (label, html) => ({ id: id(), label, type: 'section', html });

// The theme's banner: its default picture (child-theme.css) until one is chosen in the editor.
const banner = (name) => block('Banner', `<section class="programTemplateBannerContainer">
  <div class="overlay"></div>
  <div class="container"><div class="row"><div class="col-12 col-lg-9"><div class="programTemplateBannerContent">
    <h1>${esc(name)}</h1>
  </div></div></div></div>
</section>`);

const crumbs = (name) => block('Breadcrumbs', `<section class="programLinksBreadCrumbsContainer">
  <div class="bannerBreadCrumbs"><div class="container"><div class="row"><div class="col-12"><div class="breadCrumbsList">
    <ul>
      <li><a href="/" aria-label="Home"><img src="/wp-content/themes/ACPET/images/icons/iconHome.svg" alt="Home"></a></li>
      <li><a href="/">ACPET Home</a></li>
      <li>${esc(name)}</li>
    </ul>
  </div></div></div></div></div>
</section>`);

// "About Us" → "About <span>Us</span>": the theme shows the last word of a heading in red.
const heading = (name) => {
  const words = String(name).trim().split(/\s+/);
  return words.length > 1 ? `${esc(words.slice(0, -1).join(' '))} <span>${esc(words.at(-1))}</span>` : esc(name);
};

const intro = (name) => block('Introduction', `<section class="aboutThisContainer">
  <div class="container"><div class="row">
    <div class="col-12 mt-4"><h2>${heading(name)}</h2></div>
    <div class="col-lg-8"><div class="aboutDescription">
      <p>Write a short introduction here: what this page is about and why it matters. Click this text to change it.</p>
      <p>Add more sections from the Widgets panel on the left: text, pictures, columns, buttons, videos and more.</p>
    </div></div>
  </div></div>
</section>`);

const textOnly = (name) => block('Text', `<section class="aboutThisContainer">
  <div class="container"><div class="row"><div class="col-lg-9">
    <h1 class="h2 mt-5 mb-4">${esc(name)}</h1>
    <p>Click this text to start writing. Use the Widgets panel on the left to add headings, lists, pictures and links.</p>
  </div></div></div>
</section>`);

/** The layouts offered in "New page". blocks(name) builds fresh blocks with new ids each time. */
export const PAGE_TEMPLATES = [
  { id: 'standard', name: 'Standard page', description: 'Banner with the page title, breadcrumbs and an introduction, like most pages on the site.', blocks: (name) => [banner(name), crumbs(name), intro(name)] },
  { id: 'text', name: 'Text page', description: 'A title and text, for notices and policies such as Privacy Policy.', blocks: (name) => [textOnly(name)] },
  { id: 'blank', name: 'Blank page', description: 'Only the shared header and footer. Build everything yourself.', blocks: () => [] },
];

export const templateFor = (tid) => PAGE_TEMPLATES.find((t) => t.id === tid) || null;
