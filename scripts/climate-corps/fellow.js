// /climate-corps/become-a-fellow/ — from https://x.ashoka.edu.in/become-a-climate-corps-fellow/
import {
  AREAS, FAQ_FELLOWS, LINKS, accordion, asset, banner, button, closing, crumbs, heading, href, itemGrid, list,
  projects, section, styles, timeline,
} from './shared.js';

export const key = 'fellow';
export const title = 'Become a Climate Corps Fellow | ACPET | People-centric Energy Transition';

const STEPS = [
  ['September – December', 'step-apply.png', 'Step 1 – Apply', '<p>Submit your application for the 2027 fellowships. <strong>Phase I</strong> of applications runs from <strong>1 September to 1 November 2026</strong> for <strong>postgraduate students</strong> to apply. <strong>Early-career professionals</strong> (not enrolled in any academic program) should apply in <strong>Phase II: 4 December 2026 to 3 January 2027</strong>.</p>'],
  ['September – January', 'step-interview.png', 'Step 2 – Interview', '<p>If your application is shortlisted, you will be invited to a virtual interview (45–50 minutes), which will include a case study problem.</p>'],
  ['February – March', 'step-matched.png', 'Step 3 – Get Custom Matched', '<p>If selected, you will be matched with a host organisation based on your skills, interests, and experience and how they align with the host’s preferences.</p>'],
  ['February – March', 'step-training.png', 'Step 4 – Training', '<p>You will undergo rigorous three-phase training to prepare you not only for your fellowship projects but for your larger careers in sustainability.</p>'],
  ['April – September', 'step-project.png', 'Step 5 – Three or Six Month Fellowship Project', '<p>You will work with your host organisation for 3 or 6 months on a climate or sustainability project. You will be paid a stipend of INR 50,000 per month for the duration of your fellowship project.</p>'],
  ['October / November', 'step-network.png', 'Step 6 – Join the Network', '<p>The fellowships culminate in a finale event called Climate Corps Summit where fellows come back together to celebrate and reflect on their fellowship journeys. After this, you become part of the Climate Corps network and gain access to ongoing professional development opportunities.</p>'],
];

export const blocks = () => [
  styles(),
  banner({
    title: 'Become a Climate Corps Fellow',
    label: 'Climate Corps · For Fellows',
    image: 'hero-training.jpg',
    focus: 'center 12%',
    caption: 'Pavan Jaini and Niksa Khemka, Climate Corps Fellows 2025, Mahindra Group',
    tagline: 'Work on real-world climate and sustainability projects. Build a career in climate.',
    buttons: [[LINKS.fellowApply, 'Applications are Open. Apply Now.', 'solid']],
  }),
  crumbs(key),

  section('cc30intro', 'Introduction', `<div class="row"><div class="col-lg-10">
  ${heading('About the', 'Fellowship')}
  <p class="cc-lead"><strong>Ashoka-Environmental Defense Fund Climate Corps Fellowship</strong> recruits, trains, and places talented postgraduates and early-career professionals with leading companies, public institutions, and nonprofits to work on high-impact sustainability and climate action initiatives at these organisations.</p>
  <p class="mb-0">As a Climate Corps Fellow, you don’t just learn about sustainability; you work on implementing it.</p>
</div></div>`),

  section('cc31why', 'Why Become a Fellow', `${heading('Why Become a', 'Climate Corps Fellow?')}
<p class="cc-lead">The climate transition needs professionals who can work at the intersection of business, policy, finance, and sustainability. Climate Corps prepares you for exactly that.</p>
<p>Through the fellowship, you will:</p>
${list(['Work on real sustainability and net-zero projects with leading organisations', 'Gain practical experience in the climate space', 'Build in-demand skills in ESG, climate risk, carbon markets, and supply chain sustainability', 'Join a global network of climate professionals'])}`, { tint: true }),

  section('cc32how', 'How the Fellowship Works', `${heading('How the Fellowship', 'Works')}\n<div class="row"><div class="col-xl-11">${timeline(STEPS)}</div></div>`),

  section('cc33projects', 'What Fellows Work On', `${heading('What Fellows', 'Work On')}
<p class="cc-lead">Climate Corps fellows work on implementation-focused projects that help organisations measure, manage, and reduce their environmental impact while strengthening sustainability strategy and reporting.</p>
<p>Below are examples of the types of projects fellows have supported in the past.</p>
${projects()}`, { tint: true }),

  section('cc34training', 'Training You Receive', `${heading('Training You', 'Receive')}
<p class="cc-lead">Before starting the fellowship, fellows are trained in key areas as below. This training ensures fellows are prepared to contribute meaningfully from the start of the fellowship.</p>
${itemGrid(AREAS, { card: true })}
<div class="mt-4">${button(href('training'), 'Learn More About Training')}</div>`),

  section('cc35apply', 'Who Should Apply', `${heading('Who Should', 'Apply?')}
<p class="cc-lead">Climate Corps looks for people with <u>demonstrated motivation and passion</u> to work in climate and sustainability. Eligibility criteria include:</p>
${list(['Master’s students or recent postgraduates with at least 2 years of relevant experience', 'Early-career professionals (graduated in the last five years at the time of application) from diverse backgrounds (engineering, economics, finance, policy, management, environment, data, etc.)'])}`, { tint: true }),

  section('cc36network', 'The Climate Corps Network', `<div class="row g-5 align-items-center">
  <div class="col-lg-7">
    ${heading('The Climate Corps', 'Network')}
    <p class="cc-lead">When you become a Climate Corps Fellow, you join a global network of sustainability professionals, alumni, host organisations, and partners.</p>
    <p>As part of the network, you get access to:</p>
    ${list(['Job opportunities', 'Networking events', 'Professional development sessions', 'Skill-building workshops'])}
    ${button(LINKS.network, 'Learn More About Climate Corps Network')}
  </div>
  <div class="col-lg-5 text-center"><img src="${asset('network.png')}" alt="Fellows, hosts and partners connected in the Climate Corps network" width="300" height="271" class="img-fluid" loading="lazy"></div>
</div>`),

  section('cc37faq', 'FAQ', `${heading('Frequently Asked', 'Questions (FAQ)')}\n${accordion('cc-fellow-faq', FAQ_FELLOWS)}`, { tint: true, extra: 'cc-faq' }),

  closing({
    lines: ['Applications for the 2027 Climate Corps Fellowship are now open.'],
    links: [
      ['fa-right-to-bracket', 'Apply Now', LINKS.fellowApply],
      ['fa-download', 'Download Fellow Brochure', LINKS.fellowBrochure],
      ['fa-file-lines', 'Download Role Description', LINKS.roleDescription],
    ],
  }),
];
