import { PrismaClient } from '@prisma/client';

export const DEFAULT_CONFIG = {
  tokenPrefix: 'IAE-',
  followUpGapDays: 3,
  owners: [] as string[],
  sources: [
    'Website contact form',
    'Facebook / Instagram ads',
    'LinkedIn',
    'Google ads',
    'Email',
    'Demo request',
    'Phone / WhatsApp',
    'Referral',
    'Event / webinar',
    'Other',
  ],
  products: ['NBA Navigator Tool', 'NBA Workshop', 'NAAC', 'IDP', 'Other'],
  campaigns: [] as string[],
};

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
};

interface SeedLead {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string;
  workEmail: string;
  institute: string;
  designation: string;
  city: string;
  state: string;
  source: string;
  campaign: string;
  product: string;
  owner: string;
  status: string;
  enquiryDate: string;
  nextFollowUp: string;
  value: string;
  lastContact: string;
  createdAt: Date;
  updatedAt: Date;
  notes: Array<{ at: string; by: string; ch: string; text: string; st?: string }>;
}

function buildSeedData() {
  let r = 7;
  const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];

  const first = [
    'Anil', 'Priya', 'Suresh', 'Kavitha', 'Rahul', 'Deepa', 'Manoj', 'Lakshmi',
    'Vikram', 'Sneha', 'Arun', 'Meera', 'Karthik', 'Divya', 'Rajesh', 'Pooja',
    'Sanjay', 'Anitha', 'Naveen', 'Swathi', 'Gopal', 'Revathi', 'Harish', 'Nandini',
  ];
  const last = [
    'Sharma', 'Reddy', 'Iyer', 'Patil', 'Nair', 'Kulkarni', 'Rao', 'Menon',
    'Gupta', 'Das', 'Joshi', 'Pillai', 'Verma', 'Shetty', 'Naidu', 'Bose',
  ];
  const pre = ['Dr. ', 'Prof. ', '', '', ''];
  const inst = [
    'Sunrise Institute of Technology',
    'Greenfield College of Engineering',
    'Lakeview Polytechnic',
    'Riverside University',
    'Hilltop Engineering College',
    'Northstar Institute of Management',
    'Silver Oak College of Pharmacy',
    'Bluewater Technical Campus',
    'Maple Leaf Institute of Science',
    'Crescent Valley College',
  ];
  const city = [
    'Hyderabad', 'Pune', 'Chennai', 'Bengaluru', 'Nagpur',
    'Coimbatore', 'Indore', 'Kochi', 'Vizag', 'Nashik',
  ];
  const desig = [
    'HOD – CSE', 'Principal', 'IQAC Coordinator', 'Professor', 'NBA Coordinator', 'Dean Academics',
  ];
  const src: Array<[string, number]> = [
    ['Facebook / Instagram ads', 34],
    ['Website contact form', 18],
    ['Demo request', 12],
    ['Email', 10],
    ['LinkedIn', 8],
    ['Phone / WhatsApp', 8],
    ['Referral', 5],
    ['Event / webinar', 5],
  ];
  const prod = ['NBA Navigator Tool', 'NBA Workshop', 'NAAC', 'IDP'];
  const camp: Record<string, string[]> = {
    'Facebook / Instagram ads': ['NBA Navigator – Lead form', 'NBA Workshop – Lead form'],
    LinkedIn: ['LinkedIn – Accreditation series'],
    'Event / webinar': ['Accreditation webinar'],
  };
  const owners = ['Asha', 'Ravi', 'Meena', ''];
  const flow: Array<[string, number]> = [
    ['New', 14], ['Contacted', 8], ['Follow-up', 18], ['Interested', 10],
    ['Demo scheduled', 6], ['Proposal sent', 6], ['Won', 8],
    ['Not interested', 12], ['No response', 14], ['Invalid', 4],
  ];
  const wpick = (arr: Array<[string, number]>) => {
    const t = arr.reduce((a, x) => a + x[1], 0);
    let v = rnd() * t;
    for (const x of arr) {
      if ((v -= x[1]) < 0) return x[0];
    }
    return arr[0][0];
  };
  const lines: Record<string, string[]> = {
    Contacted: ['Spoke briefly, shared brochure on WhatsApp'],
    'Follow-up': [
      'Asked to call back after exams',
      'Will discuss with principal and revert',
      'Shared details by email, call on Monday',
    ],
    Interested: [
      'Keen on the tool for 3 departments',
      'Wants pricing for full institution',
    ],
    'Demo scheduled': ['Online demo booked with IQAC team'],
    'Proposal sent': ['Quotation sent for 2-year licence'],
    Won: ['Registered and paid', 'Signed order for institution licence'],
    'Not interested': ['Budget not approved this year', 'Already using another vendor'],
    'No response': ['Not answering', 'Call disconnected'],
    Invalid: ['Wrong number', 'Student, not a decision maker'],
  };

  const leadsMap: Record<string, SeedLead> = {};
  for (let i = 0; i < 90; i++) {
    const fn = pick(first);
    const ln = pick(last);
    const name = `${pick(pre)}${fn} ${ln}`;
    const source = wpick(src);
    const product = pick(prod);
    const status = wpick(flow);
    const age = Math.floor(rnd() * 75);
    const enq = daysAgo(age);
    const owner = status === 'New' && rnd() < 0.5 ? '' : pick(owners.slice(0, 3));
    const id = `D${1000 + i}`;
    const notes: SeedLead['notes'] = [];

    if (source === 'Demo request' || source === 'Website contact form') {
      notes.push({
        at: enq,
        by: owner || 'Website',
        ch: 'Enquiry',
        text: `Requested information about ${product}`,
      });
    }
    if (status !== 'New') {
      const n = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const d = daysAgo(Math.max(0, age - 1 - k * 3 - Math.floor(rnd() * 3)));
        notes.push({
          at: d,
          by: owner || 'Asha',
          ch: pick(['Call', 'WhatsApp', 'Email']),
          text: pick(lines[status] || lines['Follow-up']),
          ...(k === n - 1 ? { st: status } : {}),
        });
      }
    }
    notes.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const open = !['Won', 'Not interested', 'Invalid'].includes(status);
    const fu = open && status !== 'New' ? daysAgo(Math.floor(rnd() * 14) - 7) : '';
    const value = ['Interested', 'Demo scheduled', 'Proposal sent', 'Won'].includes(status)
      ? String(25000 * (1 + Math.floor(rnd() * 8)))
      : '';
    const dt = new Date(`${enq}T09:00:00Z`);

    leadsMap[id] = {
      id,
      token: '',
      name,
      phone: `+91 9${String(100000000 + Math.floor(rnd() * 899999999)).slice(0, 9)}`,
      email: `${fn}.${ln}${i}@example.edu`.toLowerCase(),
      workEmail: '',
      institute: pick(inst),
      designation: pick(desig),
      city: pick(city),
      state: '',
      source,
      campaign: camp[source] ? pick(camp[source]) : '',
      product,
      owner,
      status,
      enquiryDate: enq,
      nextFollowUp: fu,
      value,
      lastContact: notes.length ? notes[notes.length - 1].at : '',
      createdAt: dt,
      updatedAt: dt,
      notes,
    };
  }

  // Two planted duplicates so the data-quality panel highlights them immediately
  if (leadsMap['D1003'] && leadsMap['D1040']) {
    leadsMap['D1040'].phone = leadsMap['D1003'].phone;
  }

  const ordered = Object.values(leadsMap)
    .filter((d) => d.enquiryDate)
    .sort((x, y) =>
      x.enquiryDate < y.enquiryDate
        ? -1
        : x.enquiryDate > y.enquiryDate
          ? 1
          : x.id < y.id
            ? -1
            : 1,
    );

  ordered.forEach((d, i) => {
    d.token = `${DEFAULT_CONFIG.tokenPrefix}${String(i + 1).padStart(5, '0')}`;
  });

  const teamMembers = [
    {
      id: 'Tasha',
      name: 'Asha',
      role: 'Executive',
      products: 'NBA Navigator Tool',
      active: true,
      phone: '+91 90000 00001',
      email: 'asha@example.com',
      joined: daysAgo(400),
    },
    {
      id: 'Travi',
      name: 'Ravi',
      role: 'Team lead',
      products: 'NBA Workshop',
      active: true,
      phone: '+91 90000 00002',
      email: 'ravi@example.com',
      joined: daysAgo(600),
    },
    {
      id: 'Tmeena',
      name: 'Meena',
      role: 'Executive',
      products: 'NAAC, IDP',
      active: true,
      phone: '+91 90000 00003',
      email: 'meena@example.com',
      joined: daysAgo(120),
    },
  ];

  return { leads: Object.values(leadsMap), teamMembers };
}

export async function resetAndSeedDatabase(prisma: PrismaClient) {
  const { leads, teamMembers } = buildSeedData();

  await prisma.$transaction(async (tx) => {
    await tx.activity.deleteMany();
    await tx.lead.deleteMany();
    await tx.campaign.deleteMany();
    await tx.teamMember.deleteMany();
    await tx.appSettings.deleteMany();

    await tx.appSettings.create({
      data: {
        id: 'default',
        followUpGapDays: DEFAULT_CONFIG.followUpGapDays,
        ownersJson: JSON.stringify(DEFAULT_CONFIG.owners),
        sourcesJson: JSON.stringify(DEFAULT_CONFIG.sources),
        productsJson: JSON.stringify(DEFAULT_CONFIG.products),
        campaignsJson: JSON.stringify(DEFAULT_CONFIG.campaigns),
      },
    });

    const memberIdByName = new Map<string, string>();
    for (const m of teamMembers) {
      await tx.teamMember.create({ data: m });
      memberIdByName.set(m.name, m.id);
    }

    const allCampaignNames = new Set<string>(DEFAULT_CONFIG.campaigns);
    for (const l of leads) {
      if (l.campaign) allCampaignNames.add(l.campaign);
    }
    const campaignIdByName = new Map<string, string>();
    for (const name of allCampaignNames) {
      const c = await tx.campaign.create({ data: { name, active: true } });
      campaignIdByName.set(name, c.id);
    }

    for (const l of leads) {
      await tx.lead.create({
        data: {
          id: l.id,
          token: l.token,
          name: l.name,
          phone: l.phone,
          email: l.email,
          workEmail: l.workEmail,
          institute: l.institute,
          designation: l.designation,
          city: l.city,
          state: l.state,
          source: l.source,
          campaign: l.campaign,
          product: l.product,
          owner: l.owner,
          status: l.status,
          enquiryDate: l.enquiryDate,
          nextFollowUp: l.nextFollowUp,
          value: l.value,
          lastContact: l.lastContact,
          createdAt: l.createdAt,
          updatedAt: l.updatedAt,
          ownerId: l.owner ? memberIdByName.get(l.owner) ?? null : null,
          campaignId: l.campaign ? campaignIdByName.get(l.campaign) ?? null : null,
          activities: {
            create: l.notes.map((n) => ({
              at: n.at,
              by: n.by,
              ch: n.ch,
              st: n.st ?? null,
              text: n.text,
            })),
          },
        },
      });
    }
  });
}

export async function ensureAppSettings(prisma: PrismaClient) {
  const existing = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  if (!existing) {
    await prisma.appSettings.create({
      data: {
        id: 'default',
        followUpGapDays: DEFAULT_CONFIG.followUpGapDays,
        ownersJson: JSON.stringify([]),
        sourcesJson: JSON.stringify(DEFAULT_CONFIG.sources),
        productsJson: JSON.stringify(DEFAULT_CONFIG.products),
        campaignsJson: JSON.stringify([]),
      },
    });
    return true;
  }
  return false;
}

export async function ensureSeeded(prisma: PrismaClient) {
  return ensureAppSettings(prisma);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const prisma = new PrismaClient();
  resetAndSeedDatabase(prisma)
    .then(() => {
      console.log('Seeded IAE Lead Desk database (90 leads, 3 team members).');
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
