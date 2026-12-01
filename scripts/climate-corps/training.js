// /climate-corps/training/ — from https://x.ashoka.edu.in/climate-corps-training/
import {
  AREAS, SECTORS, art, banner, button, closing, crumbs, esc, heading, href, itemGrid, list, quotes, section, styles,
} from './shared.js';

export const key = 'training';
export const title = 'Climate Corps Training | ACPET | People-centric Energy Transition';

const REGISTER_2026 = 'https://edfbusinessaction.thinkific.com/courses/climate-change-sustainability-course';
const REGISTER_2025 = 'https://edfbusinessaction.thinkific.com/products/courses/mastering-sustainability-course';

const SKILLS = [
  ['skill-vision.png', 'Vision Building & Goal Setting'],
  ['skill-first-principles.png', 'First Principles Thinking'],
  ['skill-communication.png', 'Communication & Storytelling'],
  ['skill-careers.png', 'Careers in Sustainability'],
  ['skill-networking.png', 'Professional Networking'],
];

const PHASES = [
  ['phase-asynchronous.png', 'Asynchronous Training', 'Self-paced learning to build fellows’ foundational understanding before diving deeper into topics'],
  ['phase-level-up.png', 'Level Up Training', 'Live training, with a focus on both Understanding and Practising concepts, to equip fellows with technical knowledge and hands-on experience for your fellowship projects & beyond'],
  ['phase-continued.png', 'Continued Learning', 'Live training to expand on the experiential learnings and emerging questions as fellows work on their fellowship projects'],
];

const TOPICS_2026 = ['National and Sub-national Level Climate Action Plans', 'India’s Growth Ambition: Industrialising without Carbonising', 'Climate Risk Assessment', 'Operational Decarbonisation', 'Supply Chain Sustainability', 'ESG Reporting, Disclosures, and Ratings', 'Climate Finance',
  'Carbon Markets', 'Nature-based Solutions, Climate Adaptation and Resilience', 'Sustainable Food Agriculture Systems', 'Freight and Logistics', 'Green Manufacturing', 'Waste Management', 'Systems Thinking in Sustainability'];
const TOPICS_2025 = ['Clean Transition of Freight and Logistics Sector', 'Climate Finance & Carbon Markets', 'Climate Risk Assessment', 'Embedding Sustainability in Supply Chains', 'Government-Led Climate Action – Insights, Policies, and Sectoral Contributions', 'Green Manufacturing',
  'Nature-based Solutions', 'Operational decarbonization and RE integration', 'Reporting and Disclosures', 'Sustainable Agriculture and Food', 'First principles thinking for climate solutions', 'An Indian pathway to shared sustainable prosperity'];

const VOICES = [
  ['The Climate Corps training sessions were strongly grounded in industry context and helped me better understand what working in climate looks like in practice and where the sectors are headed. Learning directly from experts in the field, along with the open and interactive format of the sessions, made me feel much more confident about my climate knowledge and its real-world applications.', 'Pallavi Salecha', 'Climate Corps Fellow 2026, Pragati Earth', 'pallavi-salecha.jpg'],
  ['What stood out to me about the Climate Corps training sessions was how thoughtfully the topics were structured and distributed across eight weeks. The guest lectures, breakout room activities and peer discussions made the sessions highly engaging and helped us think more deeply about the topics.', 'Shrutesh Pande', 'Climate Corps Fellow 2026, Dalmia PolyPro', 'shrutesh-pande.jpg'],
  ['I really enjoyed the Climate Corps training sessions, especially hearing guest speakers share their journeys and experiences from the field. The interactive quizzes during the sessions also made the learning experience much more engaging and enjoyable.', 'Jiffina James Patrick', 'Climate Corps Fellow 2026, Rainmatter Foundation', 'jiffina-james-patrick.jpg'],
  ['I appreciated the depth and relevance of the concepts covered during the Climate Corps Level UP training. The sessions were highly insightful and extensive, making the learning experience very valuable.', 'Dipjyoti Doley', 'Climate Corps Fellow 2026, GBPN', 'dipjyoti-doley.jpg'],
  ['Right at the beginning of the fellowship, there is a good learning and development journey which equips fellows with strong fundamentals in sustainability and climate change. The learning journey was something I found really valuable because it helped me approach problems in a more structured and holistic manner.', 'Divyesh Tyagi', 'Climate Corps Fellow 2024, Mahindra Group', 'divyesh-tyagi.jpg'],
  ['One of the most important things that a regular internship doesn’t provide is the training, unlike what the Climate Corps Fellowship has. The intensive lectures gave me a detailed perspective on various aspects of climate change and made me feel much stronger when moving into the actual fellowship project.', 'Younus Sheikh', 'Climate Corps Fellow 2023, JSW Cement', 'younus-sheikh.jpg'],
];

const topics = (year, items, url) => `<div class="cc-panel">
  <h3>${year}: List of Topics</h3>
  <ul class="cc-list cc-topics">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
  ${button(url, `Know More & Register For ${year} training`)}
</div>`;

export const blocks = () => [
  styles(),
  banner({
    title: 'Climate Corps Training',
    label: 'Climate Corps · Training',
    image: 'hero-training.jpg',
    focus: 'center 12%',
    caption: 'Pavan Jaini and Niksa Khemka, Climate Corps Fellows 2025, Mahindra Group',
    tagline: 'Building your path to climate impact.',
    buttons: [[REGISTER_2026, 'Register For 2026 Training', 'solid']],
  }),
  crumbs(key),

  section('cc40intro', 'Introduction', `<div class="row"><div class="col-lg-10">
  ${heading('Why Climate Corps', 'Training Matters')}
  <p class="cc-lead">Prepare for careers in sustainability through expert-led, hands-on training designed to equip you with the skills, tools, and confidence to drive real-world climate action.</p>
  <p>Addressing the climate crisis requires more than intent; it requires professionals who can translate ambition into action.</p>
  <p>Climate Corps Training equips you with:</p>
  ${list(['Foundational knowledge in climate and sustainability', 'Practical tools used by industry professionals', 'Strategic frameworks to solve real-world problems', 'Exposure to real business and policy challenges'])}
  <p class="mb-0">Whether you aim to work in corporate sustainability, climate finance, policy, or consulting, this training sets the foundations to enable you to contribute meaningfully from day one.</p>
</div></div>`),

  section('cc41learn', 'What You Will Learn', `${heading('What You Will', 'Learn')}
<h3 class="h4 mt-3" style="color:var(--cc-navy)">Core Focus Areas</h3>
<p class="cc-lead">Our training covers the most in-demand areas in climate and sustainability:</p>
${itemGrid(AREAS.map(([f, t, d]) => [f, t === 'Reporting and Disclosures' ? 'ESG Reporting & Disclosures' : t, d]), { card: true })}
<h3 class="h4 mt-5" style="color:var(--cc-navy)">Sectoral Context</h3>
<p class="cc-lead">You will learn how sustainability plays out across key sectors:</p>
${itemGrid(SECTORS)}`, { tint: true }),

  section('cc42beyond', 'Beyond Technical Skills', `${heading('Beyond Technical', 'Skills')}
<p class="cc-lead">Climate leadership requires more than technical expertise. We also focus on:</p>
<div class="row g-4 mt-1 justify-content-center text-center cc-center">
${SKILLS.map(([file, t]) => `<div class="col-6 col-md-4 col-lg"><div class="cc-item">${art(file, 140)}<h3>${esc(t)}</h3></div></div>`).join('\n')}
</div>`),

  section('cc43phases', 'How the Training Works', `${heading('How the Training Works', 'For Climate Corps Fellows')}
<p class="cc-lead">The Climate Corps Training is a blended learning experience, designed as a structured three-phase journey:</p>
<div class="row g-4 mt-1 text-center cc-center">
${PHASES.map(([file, t, d], i) => `<div class="col-12 col-md-4"><div class="cc-item cc-card">${art(file, 120)}<h3><span class="text-success">${i + 1}.</span> ${esc(t)}</h3><p>${esc(d)}</p></div></div>`).join('\n')}
</div>`, { tint: true }),

  section('cc44unique', 'What Makes This Training Unique', `<div class="row g-5">
  <div class="col-lg-6">
    ${heading('What Makes This', 'Training Unique')}
    ${list(['<strong>Designed with industry relevance</strong> – aligned to real organisational needs', '<strong>Integrated with real projects</strong> – especially for fellows', '<strong>Strong peer learning environment</strong> – for fellows', '<strong>Taught by practitioners</strong> – learn from experts working in the field', '<strong>Application-oriented</strong> – not just theory, but implementation'])}
  </div>
  <div class="col-lg-6">
    ${heading('Who Is This', 'Training For?')}
    <p>While the live Climate Corps Training is attended by the fellows, <strong>the learning material and session recordings have now been made available to all</strong>. The training material hosted on this page is open to:</p>
    ${list(['Students exploring careers in climate and sustainability', 'Professionals looking to upskill in ESG, climate risk, or sustainability', 'Early-career professionals transitioning into climate roles', 'Climate Corps Fellows (as inherent part of their fellowship journey)'])}
  </div>
</div>`),

  section('cc45access', 'Access Training Resources', `${heading('Access Training', 'Resources')}
<p class="cc-lead">Register below to access Climate Corps training.</p>
<div class="row g-4 mt-1">
  <div class="col-lg-6">${topics(2026, TOPICS_2026, REGISTER_2026)}</div>
  <div class="col-lg-6">${topics(2025, TOPICS_2025, REGISTER_2025)}</div>
</div>`, { tint: true }),

  section('cc46outcomes', 'Learning Outcomes', `${heading('Learning', 'Outcomes')}
<p class="cc-lead">By the end of the training, you will be able to:</p>
<div class="row"><div class="col-md-6">${list(['Understand and apply key climate and sustainability concepts', 'Analyze emissions, risks, and decarbonization opportunities', 'Navigate ESG frameworks and reporting requirements'])}</div>
<div class="col-md-6">${list(['Contribute to real-world sustainability projects', 'Communicate climate strategies effectively'])}</div></div>`),

  section('cc47voices', 'What Fellows Say', `${heading('What Our Fellows Say', 'About Training')}\n${quotes(VOICES)}`, { tint: true }),

  closing({
    label: 'Explore more',
    links: [
      ['fa-seedling', 'Climate Corps Fellowship', href('fellowship')],
      ['fa-building', 'Host a Climate Corps Fellow', href('host')],
      ['fa-user-graduate', 'Become a Climate Corps Fellow', href('fellow')],
    ],
  }),
];
