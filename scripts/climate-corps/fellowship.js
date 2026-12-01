// /climate-corps/ — from https://x.ashoka.edu.in/climate-corps-fellowship/
import {
  AREAS, FAQ_FELLOWS, FAQ_HOSTS, LINKS, SECTORS, accordion, art, banner, button, closing, crumbs, esc, ext, heading, href,
  itemGrid, quotes, section, stats, styles, tabs, timeline,
} from './shared.js';

export const key = 'fellowship';
export const title = 'Climate Corps | ACPET | People-centric Energy Transition';

const HOST_ORGS = [
  ['AB InBev', 'ab+inbev'], ['Amazon', 'amazon'], ['Assam State Government', 'assam'], ['BAIF', 'baif'],
  ['Bintix Waste Research', 'bintix'], ['Blue Dart', 'blue+dart'], ['CivicDataLab', 'civicdatalab'], ['Dalmia Polypro', 'dalmia'],
  ['EcoSattva', 'ecosattva'], ['EDF and EDIF', 'environmental+defense'], ['Gramhal', 'gramhal'], ['Green Artha', 'artha'],
  ['ICICI Prudential', 'icici'], ['ITC Limited', 'itc'], ['Janaagraha', 'janaagraha'], ['JSW Cement', 'jsw'],
  ['Larsen & Toubro', 'larsen'], ['Lohum Cleantech', 'lohum'], ['Mahindra and its Group Companies', 'mahindra'], ['MakeMyTrip', 'makemytrip'],
  ['McDonald’s', 'mcdonald'], ['Nestle', 'nestle'], ['NSEFI', 'nsefi'], ['Pula Advisors', 'pula'],
  ['ReNew', 'renew'], ['Tamil Nadu Green Climate Company', 'tngcc'], ['Tata Steel', 'tata+steel'], ['Union Bank of India', 'union'],
  ['WELL Labs', 'well+labs'], ['Zomato', 'zomato'],
];

const STRUCTURE = [
  ['September – January', 'structure-recruitment.png', 'Fellow Recruitment & Partnerships', [
    ['Fellow Recruitment', 'We recruit passionate Masters-level students and early-career professionals from premier institutions and industry professionals. We look for people with the drive and skills to make measurable, real-world sustainability impact.'],
    ['Host Partnerships', 'We receive project information from our host partners spanning leading private companies, public sector organisations, and think tanks, keen on moving the needle in sustainability.'],
  ]],
  ['February – March', 'structure-matching.png', 'Custom Matching', [
    ['Matching', 'We custom-match our fellows with companies, public institutions, and nonprofits (referred to as the hosts) — making sure their talents, interests, and availability align with the requirements of hosts.'],
  ]],
  ['February – March', 'structure-training.png', 'Fellow Training', [
    ['Training', 'We prepare every fellow with 60+ hours of intensive training from the latest sustainability insights and sector knowledge to leadership and problem-solving skills, so they’re ready to create impact from day one.'],
  ]],
  ['April – September', 'structure-fellowship.png', '3/6 Months Fellowship', [
    ['Fellowship', 'Our fellows work with hosts for 3 or 6 months to create actionable sustainability strategies, with support from the hosts, expert advisors, and the Climate Corps network. Each fellow receives a stipend of Rs. 50,000/month.'],
  ]],
  ['November', 'structure-summit.png', 'Climate Corps Summit', [
    ['Summit and Network', 'The fellowship programme concludes with an annual celebratory summit where fellows reflect on their journeys and celebrate their achievements. Even after the fellowship ends, the journey doesn’t stop. Fellows become part of our 4,000+ strong global community, a powerful network of alumni, hosts, and partners shaping the future of sustainability.'],
  ]],
];
export { STRUCTURE };

const FOR_FELLOWS = [
  ['fellows-training.png', 'Intensive training by industry experts in emerging areas of climate risk, supply chain, ESG disclosure, and sustainable finance'],
  ['fellows-experience.png', 'Real-world experience on cutting-edge net-zero and sustainability projects for 3 months/6 months'],
  ['fellows-launchpad.png', 'Launchpad for sustainability careers and opportunity to build a strong professional network'],
];
const FOR_HOSTS = [
  ['hosts-edge.png', 'A competitive edge by boosting their organizations’ bandwidth to expedite sustainability and climate action goals'],
  ['hosts-trained-fellows.png', 'Trained fellows from leading universities, who bring niche skills in climate risk, supply chain, ESG disclosure, and sustainable finance'],
  ['hosts-talent.png', 'Opportunity to attract and retain top talent, making their organization more attractive by showing strong environmental commitment'],
];

const VOICES = [
  ['A Climate Corps fellow brings a fresh perspective to the host company. The willingness and the curiosity of the fellow to solve a complex challenge for the company in a short span of time makes the fellowship a win-win situation for both the fellow and the company.', 'Krutika Dalvi', 'Climate Corps Fellow 2021, Mahindra Holidays', 'krutika-dalvi.jpg'],
  ['It was a pleasure to learn about Climate Corps’ positive outlook on introducing young professionals as leaders to the climate space. Climate Corps has definitely given me a global vantage point in having to aspire for more and for better.', 'Amruth Chinappa CT', 'Climate Corps Fellow 2024, L&T', 'amruth-chinappa-ct.jpg'],
  ['Some of the biggest sustainability-related gaps for an organization are knowledge, capability, and capacity. Climate Corps bridges these gaps by developing and nurturing talent and supporting organizations in driving their key sustainability initiatives through this talent.', 'Nitin Varkey', 'Chief of Staff, Blue Dart Express Ltd.', 'nitin-varkey.jpg'],
  ['The Climate Corps program brings young passionate people into the space of sustainability to get the real-life flavor of the field. I have been fortunate to have worked with five fellows over the last 3 years, and I vividly remember each of their distinct, impactful projects.', 'Ankit Todi', 'Chief Sustainability Officer, Mahindra Group', 'ankit-todi.jpg'],
  ['Tackling today’s climate and sustainability challenges requires a robust pipeline of skilled talent. Climate Corps equips professionals with the training needed to effectively communicate and advocate for the business case behind sustainability projects.', 'Dr Sunita Purushottam', 'Managing Director, India, Global Buildings Performance Network (GBPN)', 'sunita-purushottam.jpg'],
  ['Climate Corps gave wings to my sustainability career. It provided me with immense learning both technical and soft skills to advance myself as a sustainability professional. Climate Corps’ network is the best part of the program, allowing me stay connected with passionate sustainability professionals globally.', 'Charvie Mishra', 'Mahindra Automotive and Farm Equipment', 'charvie-mishra.jpg'],
];

const benefits = (items) => `<ul class="cc-benefits">${items.map(([file, t]) => `<li>${art(file, 100)}<span>${esc(t)}</span></li>`).join('')}</ul>`;

export const blocks = () => [
  styles(),
  banner({
    title: 'Ashoka-Environmental Defense Fund Climate Corps Fellowship',
    image: 'hero-fellowship.jpg',
    caption: 'Krutika Dalvi, Climate Corps Fellow 2021, Mahindra Holidays',
    buttons: [[href('host'), 'For Hosts', 'solid'], [href('fellow'), 'For Fellows', 'light']],
  }),
  crumbs(key),

  section('cc10overview', 'Programme Overview', `<div class="row g-5 align-items-center">
  <div class="col-12">${heading('Programme', 'Overview')}
    <p class="cc-lead mb-0">Ashoka-Environmental Defense Fund Climate Corps Fellowship is an innovative fellowship programme that trains talented and passionate post graduate students and pairs them with companies and public institutions committed to meeting climate goals and helping to strengthen the Indian economy.</p>
  </div>
  <div class="col-lg-7"><div class="aboutDescription">
    <p>The programme addresses a crucial human capital gap in the wide-ranging efforts to fight climate change, delivering bold, practical solutions that benefit the planet and people’s health. ${ext('https://www.edf.org/', 'Environmental Defense Fund (EDF)')} established the Climate Corps fellowship programme in 2008 to foster climate leadership by equipping professionals with the connections and skills necessary to drive progress. Climate Corps Fellowship operates in three countries: the US, China, and India. Fellows design tools and recommendations that help organisations reduce emissions by mapping climate commitments, augmenting sustainability capacity, increasing both renewable energy and energy efficiency and/or engaging suppliers. To date, Climate Corps fellows have identified opportunities to avoid more than 2 million metric tons of greenhouse gas emissions — equivalent to taking nearly half a million cars off the road for a year.</p>
    <p>AshokaX is partnering with the Environmental Defense Fund (EDF) to execute this fellowship in India, to build a skilled green workforce and accelerate net-zero and sustainability goals. We are committed to empowering skilled leaders who will advance solutions to put the economy on a path to reach net-zero emissions and grow the economy while mitigating the worst effects of climate change.</p>
    <p class="mb-0">Read the press release on the partnership between AshokaX and EDF ${ext('https://www.ashoka.edu.in/ashoka-university-and-environmental-defense-fund-partner-to-develop-sustainability-leaders-across-organisations/', 'here')}.</p>
  </div></div>
  <div class="col-lg-5">
    <div class="ratio ratio-16x9 rounded-3 overflow-hidden shadow-sm"><iframe src="https://www.youtube-nocookie.com/embed/g3-N0UJzQio" title="Ashoka-EDF Climate Corps Fellowship video" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe></div>
  </div>
</div>`),

  section('cc11impact', 'Global Impact', `${heading('Global Impact of', 'Climate Corps')}\n${stats(['850+', '4000+', '40%', '$1.6 <small>billion</small>'])}`, { tint: true }),

  section('cc12sectors', 'Focus Sectors and Areas', `${heading('Focus Sectors', 'and Areas')}
<p class="cc-lead">The fellowship focuses on emission-intensive, hard-to-abate sectors such as:</p>
${itemGrid(SECTORS)}
<p class="cc-lead fw-bold mt-5">Across these sectors, fellows work in the high-demand areas as follows:</p>
${itemGrid(AREAS, { card: true })}`),

  section('cc13structure', 'Programme Structure', `${heading('Programme', 'Structure')}\n<div class="row"><div class="col-xl-11">${timeline(STRUCTURE)}</div></div>`, { tint: true }),

  section('cc14audience', 'Who the Programme Is for', `${heading('Who the Programme Is', 'for and Why')}
<div class="row g-4 mt-1">
  <div class="col-lg-6"><div class="cc-panel">
    <h3>Experienced Postgraduate Students and Early-career Professionals gain:</h3>
    ${benefits(FOR_FELLOWS)}
    ${button(href('fellow'), 'Become a Fellow')}
  </div></div>
  <div class="col-lg-6"><div class="cc-panel">
    <h3>Companies, Public Sector Organisations, and Think Tanks gain:</h3>
    ${benefits(FOR_HOSTS)}
    ${button(href('host'), 'Host a Fellow')}
  </div></div>
</div>`),

  section('cc15projects', 'Featured Projects', `${heading('Featured', 'Projects')}
<p class="cc-lead">The Climate Corps fellowship drives lasting change across multiple sectors within a wide range of top companies and organizations. More than 35 organisations have hosted Climate Corps fellows across 100+ projects in India. See the full list ${ext(LINKS.edfProjects, 'here')}.</p>
<ul class="cc-chips" aria-label="Organisations that have hosted Climate Corps fellows">
${HOST_ORGS.map(([name, s]) => `<li><a class="cc-chip" href="${esc(`${LINKS.edfProjects}&s=${s}`)}" target="_blank" rel="noopener">${esc(name)}</a></li>`).join('\n')}
</ul>`, { tint: true }),

  section('cc16training', 'Training', `<div class="row"><div class="col-lg-9">
  ${heading('Learn Sustainability Skills and', 'Empower Your Career!')}
  <p>Our fellows undergo training that includes virtual sessions from industry leaders and experts, covering essential topics such as GHG accounting, sustainability strategy, carbon accounting, financial analysis, and more. Navigate to the Climate Corps Training page through the button below, and register to get access to our training sessions.</p>
  ${button(href('training'), 'Climate Corps Training')}
</div></div>`),

  section('cc17voices', 'Fellow and Host Experiences', `${heading('Transforming Ideas Into Action:', 'Fellow and Host Experiences')}\n${quotes(VOICES)}`, { tint: true }),

  section('cc18faq', 'FAQ', `${heading('Frequently Asked', 'Questions (FAQ)')}
${tabs('cc-faq', [['For Hosts', accordion('cc-faq-hosts', FAQ_HOSTS)], ['For Fellows', accordion('cc-faq-fellows', FAQ_FELLOWS)]])}`, { extra: 'cc-faq' }),

  closing({
    label: 'Explore more',
    links: [
      ['fa-graduation-cap', 'Training', href('training')],
      ['fa-award', 'Climate Workforce Summit', LINKS.summit],
      ['fa-newspaper', 'Blogs', LINKS.blogs],
      ['fa-file-lines', 'Workforce Readiness Report 2026', LINKS.blogs],
    ],
  }),
];
