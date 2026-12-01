// /climate-corps/host-a-fellow/ — from https://x.ashoka.edu.in/host-a-climate-corps-fellow/
import {
  AREAS, FAQ_HOSTS, LINKS, SECTORS, accordion, banner, button, closing, crumbs, heading, href, itemGrid, list,
  projects, section, stats, styles, timeline,
} from './shared.js';
import { STRUCTURE } from './fellowship.js';

export const key = 'host';
export const title = 'Host a Climate Corps Fellow | ACPET | People-centric Energy Transition';

export const blocks = () => [
  styles(),
  banner({
    title: 'Host a Climate Corps Fellow',
    label: 'Climate Corps · For Hosts',
    image: 'hero-host.jpg',
    focus: 'center top',
    caption: 'Paridhi Mishra (Deputy Director – Climate Corps, AshokaX) and Nitin Varkey (Chief of Staff, Blue Dart Express Ltd.)',
    tagline: 'Power your sustainability and net-zero goals with trained climate professionals!',
    buttons: [[LINKS.hostApply, 'Apply to Become a Host', 'solid']],
  }),
  crumbs(key),

  section('cc20intro', 'Introduction', `<div class="row"><div class="col-lg-10">
  ${heading('About the', 'Fellowship')}
  <p class="cc-lead"><strong>Ashoka-Environmental Defense Fund Climate Corps Fellowship</strong> is an innovative fellowship programme that trains talented and passionate post graduate students and pairs them with companies and public institutions committed to meeting climate goals and helping to strengthen the Indian economy.</p>
  <p>Started by Environmental Defense Fund, Climate Corps operates in three countries: US, China, and India. The programme addresses a crucial human capital gap in the wide-ranging efforts to fight climate change, delivering bold, practical solutions that benefit the planet and people’s health.</p>
  <p>By hosting a fellow, your organisation gains dedicated capacity to accelerate climate action, sustainability strategy, and ESG initiatives.</p>
  <p class="fw-bold mb-0">Climate Corps Applications 2027 are currently open.</p>
</div></div>`),

  section('cc21impact', 'Global Impact', `${heading('Global Impact of', 'Climate Corps')}\n${stats(['800+', '5200+', '40%', '$1.6 <small>billion</small>'])}`, { tint: true }),

  section('cc22why', 'Why Host a Fellow', `${heading('Why Host a', 'Climate Corps Fellow?')}
<p class="cc-lead">Hosting a fellow is unlike an ordinary internship; it is a capacity-building opportunity for your organisation.</p>
<p>Climate Corps fellows help organisations:</p>
<div class="row"><div class="col-md-6">${list(['Build sustainability and net-zero strategies and climate transition roadmaps', 'Measure and reduce GHG emissions (Scope 1, 2, and 3)', 'Conduct climate risk assessments and integrate them into business strategy', 'Strengthen ESG reporting and disclosures'])}</div>
<div class="col-md-6">${list(['Identify renewable energy and energy efficiency opportunities', 'Engage suppliers on sustainability', 'And much more'])}</div></div>
<p class="mb-0">Fellows work on practical, implementation-oriented projects tailored to your organisation’s needs.</p>`),

  section('cc23sectors', 'Focus Sectors', `${heading('Focus Sectors of', 'the Fellowship')}
<p class="cc-lead">Fellows support organisations across high emitting, hard-to-abate sectors such as:</p>
${itemGrid(SECTORS)}`, { tint: true }),

  section('cc24trained', 'How Fellows Are Trained', `${heading('How Are Fellows', 'Trained?')}
<p class="cc-lead">Before joining host organisations, fellows undergo training in:</p>
${itemGrid(AREAS, { card: true })}
<div class="mt-4">${button(href('training'), 'Learn More About Training')}</div>`),

  section('cc25projects', 'What Fellows Work On', `${heading('What Fellows', 'Work On')}
<p class="cc-lead">Climate Corps fellows work on implementation-focused projects that help organisations measure, manage, and reduce their environmental impact while strengthening sustainability strategy and reporting.</p>
<p>Below are examples of the types of projects fellows have supported in the past:</p>
${projects()}`, { tint: true }),

  section('cc26structure', 'Programme Structure', `${heading('Programme', 'Structure')}
<ul class="cc-facts mt-3">
  <li><strong>Fellowship Duration</strong>3 or 6 months</li>
  <li><strong>Stipend</strong>INR 50,000 per month (paid by host organisation)</li>
  <li><strong>Fellow Profile</strong>Postgraduate students and early-career professionals with 2+ years of work experience and equipped with 8 week long Climate Corps training</li>
</ul>
<h3 class="h4 mt-5" style="color:var(--cc-navy)">Programme Timeline</h3>
<div class="row"><div class="col-xl-11">${timeline(STRUCTURE)}</div></div>`),

  section('cc27support', 'How Climate Corps Works with Hosts', `${heading('How Climate Corps Works', 'with Hosts')}
<p class="cc-lead">Climate Corps works closely with host organisations throughout the fellowship journey to help translate sustainability ambitions into meaningful projects and outcomes.</p>
${list(['We match trained fellows with hosts depending on the project requirements.', 'We conduct regular check-ins during fellowship to ensure progress.', 'We provide project scoping support.', 'We provide access to Climate Corps network and knowledge resources.'])}`, { tint: true }),

  section('cc28faq', 'FAQ', `${heading('Frequently Asked', 'Questions (FAQ)')}\n${accordion('cc-host-faq', FAQ_HOSTS)}`, { extra: 'cc-faq' }),

  closing({
    lines: ['Work with trained fellows and accelerate your sustainability and net-zero goals.', 'Our Climate Corps applications 2027 are currently open.'],
    links: [
      ['fa-user-plus', 'Apply to Become a Host', LINKS.hostApply],
      ['fa-file-lines', 'Host Brochure', LINKS.hostBrochure],
      ['fa-seedling', 'About the Fellowship', href('fellowship')],
    ],
  }),
];
