import { classifyFollowUp } from './businessRules';
import {
  CLOSED_STATUSES,
  FUNNEL_STAGES,
  LAST_STAGE_INDEX,
  LEADDESK_CONFIG,
  QUALIFIED_STATUSES,
  STAGE_INDEX,
  STATUS_NAMES,
} from './config';
import type { Lead, ReportDoc } from './types';
import {
  addDays,
  autoFU,
  dayDiff,
  downloadBlob,
  esc,
  firstContactDays,
  fmtD,
  isOpen,
  leadVal,
  median,
  money,
  outcome,
  pct,
  reached,
  today,
  ymd,
} from './utils';

const RC = {
  blue: '#1240e0',
  green: '#0f7a3a',
  amber: '#c26a00',
  grey: '#8a94a6',
  red: '#c8231b',
  ink: '#0f172a',
  mut: '#5a6578',
  line: '#e2e8f0',
};

function svgCols(
  cats: string[],
  series: Array<{ name: string; color: string; vals: number[] }>,
  opts: { h?: number; label?: string } = {},
) {
  const h = opts.h || 220;
  const pl = 34;
  const pb = 32;
  const pt = 18;
  const n = Math.max(1, cats.length);
  const band = Math.max(28, Math.min(60, 620 / n));
  const W = pl + n * band + 8;
  const tot = cats.map((_, i) => series.reduce((a, s) => a + (s.vals[i] || 0), 0));
  if (tot.every((v) => v === 0)) {
    return '<p class="m">No records available.</p>';
  }
  const mx = Math.max(1, ...tot);
  const step = Math.max(1, Math.ceil(mx / 4));
  const top = step * 4;
  const ph = h - pt - pb;
  const bw = Math.min(30, band * 0.62);

  let grid = '';
  for (let k = 0; k <= 4; k++) {
    const y = pt + ph - (ph * k) / 4;
    grid += `<line x1="${pl}" x2="${W}" y1="${y}" y2="${y}" stroke="${RC.line}"/><text x="${pl - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="${RC.mut}">${step * k}</text>`;
  }

  let bars = '';
  cats.forEach((c, i) => {
    const x = pl + i * band + (band - bw) / 2;
    let y = pt + ph;
    const segs = series.map((s) => ({ s, v: s.vals[i] || 0 })).filter((z) => z.v > 0);
    segs.forEach((z, j) => {
      const hh = (ph * z.v) / top;
      const gap = j < segs.length - 1 ? 2 : 0;
      y -= hh;
      bars += `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(0, hh - gap)}" rx="${j === segs.length - 1 ? 3 : 0}" fill="${z.s.color}"><title>${esc(c)}: ${esc(z.s.name)} ${z.v}</title></rect>`;
    });
    if (tot[i] && n <= 20) {
      bars += `<text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="600" fill="${RC.ink}">${tot[i]}</text>`;
    }
    bars += `<text x="${x + bw / 2}" y="${pt + ph + 16}" text-anchor="middle" font-size="10" fill="${RC.mut}">${esc(c)}</text>`;
  });

  const leg =
    series.length > 1
      ? `<div class="lg">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`
      : '';
  return `${leg}<svg viewBox="0 0 ${W} ${h}" width="100%" style="max-width:${Math.max(W, 320)}px" role="img" aria-label="${esc(opts.label || 'chart')}">${grid}<line x1="${pl}" x2="${W}" y1="${pt + ph}" y2="${pt + ph}" stroke="${RC.mut}"/>${bars}</svg>`;
}

function hBars(rows: Array<{ k: string; v: number; txt?: string; color?: string }>) {
  if (!rows.length) return '<p class="m">No data in this period.</p>';
  const mx = Math.max(1, ...rows.map((r) => r.v));
  return `<div class="hb">${rows
    .map(
      (r) =>
        `<div class="hr"><span class="hk">${esc(r.k)}</span><span class="ht"><i style="width:${(r.v / mx) * 100}%;background:${r.color || RC.blue}"></i></span><span class="hv">${esc(r.txt ?? r.v)}</span></div>`,
    )
    .join('')}</div>`;
}

function stackBar(parts: Array<{ k: string; v: number; color: string }>) {
  const total = parts.reduce((a, p) => a + p.v, 0);
  if (!total) {
    return '<p class="m">No records available.</p>';
  }
  return `<div class="sb">${parts
    .filter((p) => p.v > 0)
    .map((p) => `<i style="width:${(p.v / total) * 100}%;background:${p.color}"></i>`)
    .join('')}</div><div class="lg">${parts
    .map((p) => `<span><i style="background:${p.color}"></i>${esc(p.k)} <b>${p.v}</b> (${Math.round((p.v / total) * 100)}%)</span>`)
    .join('')}</div>`;
}

function deltaHtml(a: number, b: number | null, good = 1) {
  if (b == null) return '';
  if (!b) return a ? '<span class="d up">new</span>' : '';
  const d = Math.round(((a - b) / b) * 100);
  if (!d) return '<span class="d">no change</span>';
  const up = d > 0;
  return `<span class="d ${up === good > 0 ? 'up' : 'dn'}">${up ? '▲' : '▼'} ${Math.abs(d)}% vs previous</span>`;
}

export function buildLeadReportDoc(l: Lead): ReportDoc {
  const notes = (l.notes || [])
    .slice()
    .sort((a, b) => ((a.at || '') < (b.at || '') ? -1 : (a.at || '') > (b.at || '') ? 1 : 0));
  const start = (l.enquiryDate || notes[0]?.at || l.createdAt || '').slice(0, 10);
  const closeNote = !isOpen(l) ? [...notes].reverse().find((n) => n.st === l.status) : null;
  const end = !isOpen(l) ? (closeNote?.at || l.updatedAt || '').slice(0, 10) : '';
  const days = start ? dayDiff(start, end || today()) : null;
  const contacts = notes.filter((n) => n.ch && n.ch !== 'Enquiry');
  const byCh: Record<string, number> = {};
  for (const n of contacts) byCh[n.ch] = (byCh[n.ch] || 0) + 1;
  const people = [...new Set(notes.map((n) => n.by).filter(Boolean))];
  const stJourney: Array<[string, string]> = [];
  let cur = 'New';
  for (const n of notes) {
    if (n.st && n.st !== cur) {
      stJourney.push([n.at, n.st]);
      cur = n.st;
    }
  }
  const fcd = firstContactDays(l);
  const rows = LEADDESK_CONFIG.fields
    .filter((f) => (l as unknown as Record<string, unknown>)[f.key])
    .map((f) => {
      const val = String((l as unknown as Record<string, unknown>)[f.key] ?? '');
      return `<tr><th style="width:34%">${esc(f.label)}</th><td>${esc(/Date|FollowUp/.test(f.key) ? fmtD(val) : val)}</td></tr>`;
    })
    .join('');
  const tl = notes.length
    ? notes
        .map(
          (n) =>
            `<tr><td style="white-space:nowrap">${esc(fmtD(n.at))}</td><td>${start && n.at ? `Day ${dayDiff(start, n.at)}` : ''}</td><td>${esc(n.by)}</td><td>${esc(n.ch)}</td><td>${esc(n.st || '')}</td><td>${esc(n.text)}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="6">No activity recorded.</td></tr>';

  const oc = outcome(l);
  const html = `<div class="rpt">
  <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
    <div><div class="m">${esc(LEADDESK_CONFIG.appName)} · Lead report</div><h1>${esc(l.name || '(no name)')}</h1><div class="m">${esc([l.designation, l.institute, l.city].filter(Boolean).join(', '))}</div></div>
    <div style="text-align:right"><div style="font:600 18px JetBrains Mono,ui-monospace,monospace">${esc(l.token || 'No token')}</div><span class="oc ${oc}">${oc}</span><div class="m">Generated ${esc(fmtD(today()))}</div></div>
  </div>
  <h2>Summary</h2>
  <div class="g">
    <div class="c"><b>${esc(fmtD(start) || '–')}</b><span>Enquiry received</span></div>
    <div class="c"><b>${end ? esc(fmtD(end)) : 'Still open'}</b><span>${l.status === 'Won' ? 'Converted on' : end ? 'Closed on' : 'Close date'}</span></div>
    <div class="c"><b>${days == null ? '–' : `${days}${days === 1 ? ' day' : ' days'}`}</b><span>${end ? 'From enquiry to close' : 'Open so far'}</span></div>
    <div class="c"><b>${esc(l.status)}</b><span>Current status</span></div>
    <div class="c"><b>${contacts.length}</b><span>Contacts logged${Object.keys(byCh).length ? ` (${esc(Object.entries(byCh).map(([k, v]) => `${k} ${v}`).join(', '))})` : ''}</span></div>
    <div class="c"><b>${esc(l.owner || 'Unassigned')}</b><span>Owner${people.length ? ` · handled by ${esc(people.join(', '))}` : ''}</span></div>
    <div class="c"><b>${l.value ? money(leadVal(l)) : '–'}</b><span>Expected / won value</span></div>
    <div class="c"><b>${fcd == null ? '–' : `${fcd}${fcd === 1 ? ' day' : ' days'}`}</b><span>Enquiry to first contact</span></div>
  </div>
  ${stJourney.length ? `<h2>Status journey</h2><p>${['New', ...stJourney.map((s) => s[1])].map(esc).join(' → ')}</p><p class="m">${stJourney.map((s) => esc(`${fmtD(s[0])}: ${s[1]}`)).join(' · ')}</p>` : ''}
  <h2>Lead details</h2><table>${rows}</table>
  <h2>Full timeline</h2><table><thead><tr><th>Date</th><th>Day</th><th>By</th><th>Channel</th><th>Status</th><th>Note</th></tr></thead><tbody>${tl}</tbody></table>
  </div>`;

  return {
    title: `${l.token || ''} ${l.name || ''} – lead report`.trim(),
    filename: `Lead-report-${(l.token || l.id).replace(/[^\w-]/g, '')}-${(l.name || '').replace(/[^\w]+/g, '-').slice(0, 40)}.html`,
    html,
  };
}

export function buildAnalyticsHTML(
  allLeads: Lead[],
  who: string,
  range: string,
  actor: string,
  gapDays: number,
  teamNames: string[],
): string {
  const t = today();
  const N = range === 'all' ? null : Number(range);
  const from = N ? addDays(t, -N + 1) : '';
  const pfrom = N ? addDays(t, -2 * N + 1) : '';

  const mine = allLeads.filter((l) =>
    who === '__all' ? true : who === '__none' ? !l.owner : l.owner === who,
  );
  const list = mine.filter((l) => {
    const d = (l.enquiryDate || '').slice(0, 10);
    return !N || (d && d >= from);
  });
  const prev = N
    ? mine.filter((l) => {
        const d = (l.enquiryDate || '').slice(0, 10);
        return d && d >= pfrom && d < from;
      })
    : null;
  const undated = N ? 0 : list.filter((l) => !l.enquiryDate).length;

  const summarize = (ls: Lead[]) => {
    const won = ls.filter((l) => l.status === 'Won');
    const rt = ls.map(firstContactDays).filter((x): x is number => x != null);
    return {
      n: ls.length,
      qual: ls.filter((l) => QUALIFIED_STATUSES.includes(l.status)).length,
      won: won.length,
      lost: ls.filter((l) => outcome(l) === 'Closed').length,
      run: ls.filter((l) => outcome(l) === 'Running').length,
      pipe: ls.filter(isOpen).reduce((a, l) => a + leadVal(l), 0),
      wonV: won.reduce((a, l) => a + leadVal(l), 0),
      med: median(rt),
      over: ls.filter((l) => isOpen(l) && l.nextFollowUp && l.nextFollowUp < t).length,
    };
  };

  const A = summarize(list);
  const B = prev ? summarize(prev) : null;
  let actN = 0;
  let wonN = 0;
  for (const l of mine) {
    for (const n of l.notes || []) {
      const d = (n.at || '').slice(0, 10);
      if (!d || (N && d < from)) continue;
      if (n.ch !== 'Enquiry') actN++;
      if (n.st === 'Won') wonN++;
    }
  }

  const whoName = who === '__all' ? 'Whole team' : who === '__none' ? 'Unassigned leads' : who;
  const PNAME: Record<number, string> = {
    1: 'Daily report',
    7: 'Weekly report',
    15: 'Fortnightly report',
    30: 'Monthly report',
    90: 'Quarterly report',
    365: 'Yearly report',
  };
  const per = N
    ? `${PNAME[N] ? `${PNAME[N]} · ` : ''}${N === 1 ? fmtD(t) : `${fmtD(from)} – ${fmtD(t)}`}`
    : 'All time';

  const kps = [
    ['Enquiries', String(A.n), deltaHtml(A.n, B?.n ?? null)],
    ['Qualified', String(A.qual), deltaHtml(A.qual, B?.qual ?? null)],
    ['Converted', String(A.won), deltaHtml(A.won, B?.won ?? null)],
    ['Conversion rate', pct(A.won, A.n), ''],
    ['Running', String(A.run), ''],
    ['Closed / lost', String(A.lost), ''],
    ['Open pipeline value', A.pipe ? money(A.pipe) : '–', ''],
    ['Won value', A.wonV ? money(A.wonV) : '–', deltaHtml(A.wonV, B?.wonV ?? null)],
    ['Median days to first contact', A.med == null ? '–' : String(A.med), ''],
    ['Overdue follow-ups', String(A.over), ''],
    ['Calls / updates logged in period', String(actN), ''],
    ['Converted in period', String(wonN), ''],
  ];

  const byMonth = !N || N > 90;
  const byDay = Boolean(N && N <= 15);
  const buckets: Array<{ k: string; from: string; to: string }> = [];
  if (byMonth) {
    const [y, m] = t.split('-').map(Number);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1);
      buckets.push({
        k: `${months[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
        from: ymd(d),
        to: ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
      });
    }
    if (N) {
      while (buckets.length && buckets[0].to < from) buckets.shift();
    }
  } else if (byDay) {
    const nDays = Math.max(N || 7, 7);
    for (let i = nDays - 1; i >= 0; i--) {
      const d = addDays(t, -i);
      buckets.push({ k: fmtD(d).slice(0, 6), from: d, to: d });
    }
  } else {
    const [yy, mm, dd] = t.split('-').map(Number);
    const dow = (new Date(yy, mm - 1, dd).getDay() + 6) % 7;
    const w0 = addDays(t, -dow - 7 * (Math.ceil((N || 30) / 7) - 1));
    for (let d = w0; d <= t; d = addDays(d, 7)) {
      buckets.push({ k: fmtD(d).slice(0, 6), from: d, to: addDays(d, 6) });
    }
  }

  const inB = (l: Lead, bk: { from: string; to: string }) => {
    const d = (l.enquiryDate || '').slice(0, 10);
    return d && d >= bk.from && d <= bk.to;
  };
  const trendSvg = svgCols(
    buckets.map((b) => b.k),
    [
      { name: 'Running', color: RC.amber, vals: buckets.map((bk) => list.filter((l) => inB(l, bk) && outcome(l) === 'Running').length) },
      { name: 'Converted', color: RC.green, vals: buckets.map((bk) => list.filter((l) => inB(l, bk) && outcome(l) === 'Converted').length) },
      { name: 'Closed', color: RC.grey, vals: buckets.map((bk) => list.filter((l) => inB(l, bk) && outcome(l) === 'Closed').length) },
    ],
    { label: 'Enquiries over time by outcome' },
  );

  const fc = FUNNEL_STAGES.map((_, i) => list.filter((l) => reached(l) >= i).length);
  const funnelHtml = hBars(
    FUNNEL_STAGES.map((s, i) => ({
      k: i ? s : 'All enquiries',
      v: fc[i],
      txt: `${fc[i]} (${pct(fc[i], fc[0])})`,
      color: i === LAST_STAGE_INDEX ? RC.green : RC.blue,
    })),
  );

  const stRows = STATUS_NAMES.map((s) => ({ k: s, v: list.filter((l) => l.status === s).length })).filter((r) => r.v > 0);
  const grp = (key: keyof Lead) => {
    const m = new Map<string, { k: string; n: number; q: number; w: number; v: number }>();
    for (const l of list) {
      const k = String(l[key] || '').trim() || '(not set)';
      const g = m.get(k) ?? { k, n: 0, q: 0, w: 0, v: 0 };
      g.n++;
      if (QUALIFIED_STATUSES.includes(l.status)) g.q++;
      if (l.status === 'Won') {
        g.w++;
        g.v += leadVal(l);
      }
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  };
  const src = grp('source');
  const prod = grp('product');
  const camp = grp('campaign').filter((g) => g.k !== '(not set)').slice(0, 8);
  const gtable = (rows: ReturnType<typeof grp>, label: string) =>
    rows.length
      ? `<table><thead><tr><th>${label}</th><th>Enquiries</th><th>Share</th><th>Qualified</th><th>Converted</th><th>Conversion</th><th>Won value</th></tr></thead><tbody>${rows
          .map(
            (r) =>
              `<tr><td>${esc(r.k)}</td><td>${r.n}</td><td>${pct(r.n, A.n)}</td><td>${r.q}</td><td>${r.w}</td><td>${pct(r.w, r.n)}</td><td>${r.v ? money(r.v) : '–'}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : '<p class="m">No data in this period.</p>';

  const open = list.filter(isOpen);
  const ageBuckets: Array<[string, number, number]> = [
    ['0–7 days', 0, 7],
    ['8–30 days', 8, 30],
    ['31–60 days', 31, 60],
    ['61–90 days', 61, 90],
    ['Over 90 days', 91, 1e9],
  ];
  const ageSvg = svgCols(
    [...ageBuckets.map((a) => a[0]), 'No date'],
    [
      {
        name: 'Open leads',
        color: RC.blue,
        vals: [
          ...ageBuckets.map(([, a, b]) =>
            open.filter((l) => {
              if (!l.enquiryDate) return false;
              const d = dayDiff(l.enquiryDate, t);
              return d >= a && d <= b;
            }).length,
          ),
          open.filter((l) => !l.enquiryDate).length,
        ],
      },
    ],
    { label: 'Age of open leads', h: 200 },
  );

  const fuHealth = stackBar([
    { k: 'Overdue', v: open.filter((l) => classifyFollowUp(l.nextFollowUp, true, t) === 'overdue').length, color: RC.red },
    { k: 'Due today', v: open.filter((l) => classifyFollowUp(l.nextFollowUp, true, t) === 'due_today').length, color: RC.amber },
    { k: 'Upcoming', v: open.filter((l) => classifyFollowUp(l.nextFollowUp, true, t) === 'upcoming').length, color: RC.green },
    { k: 'No date set', v: open.filter((l) => classifyFollowUp(l.nextFollowUp, true, t) === 'none').length, color: RC.grey },
  ]);

  const geo = new Map<string, number>();
  for (const l of list) {
    const k = l.state || l.city || '(not set)';
    geo.set(k, (geo.get(k) || 0) + 1);
  }
  const geoRows = [...geo.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k, v]) => ({ k, v }));

  const peopleList = [...new Set([...teamNames, ...list.map((l) => l.owner).filter(Boolean)])].sort();
  const teamStats =
    who === '__all'
      ? peopleList.map((n) => {
          const ls = list.filter((l) => l.owner === n);
          const w = ls.filter((l) => l.status === 'Won').length;
          return {
            k: n,
            n: ls.length,
            w,
            r: ls.filter((l) => outcome(l) === 'Running').length,
            c: ls.filter((l) => outcome(l) === 'Closed').length,
            o: ls.filter((l) => classifyFollowUp(l.nextFollowUp, isOpen(l), t) === 'overdue').length,
          };
        })
      : [];
  const un = list.filter((l) => !l.owner).length;

  const hot = open
    .slice()
    .sort(
      (a, b) =>
        (STAGE_INDEX[b.status] || 0) - (STAGE_INDEX[a.status] || 0) ||
        leadVal(b) - leadVal(a) ||
        ((a.enquiryDate || '') < (b.enquiryDate || '') ? -1 : 1),
    )
    .slice(0, 20);

  const ins: string[] = [];
  if (B && B.n) {
    ins.push(
      `Enquiries ${A.n >= B.n ? 'rose' : 'fell'} ${Math.abs(Math.round(((A.n - B.n) / B.n) * 100))}% compared with the previous ${N} days (${B.n} → ${A.n}).`,
    );
  }
  const s2 = src.filter((r) => r.n >= 3 && r.k !== '(not set)');
  if (s2.length) {
    const best = s2.slice().sort((a, b) => b.w / b.n - a.w / a.n)[0];
    if (best.w) ins.push(`Best converting source: ${best.k} (${pct(best.w, best.n)} of ${best.n} enquiries).`);
    ins.push(`Largest source: ${s2[0].k} with ${pct(s2[0].n, A.n)} of enquiries.`);
  }
  if (prod.length && prod[0].k !== '(not set)') {
    ins.push(`Most requested product: ${prod[0].k} (${prod[0].n} enquiries).`);
  }
  if (A.n) {
    ins.push(`${pct(fc[1] || 0, fc[0])} of enquiries were contacted; ${pct(A.qual, A.n)} became qualified and ${pct(A.won, A.n)} converted.`);
  }
  const stale = open.filter((l) => l.enquiryDate && dayDiff(l.enquiryDate, t) > 30 && (STAGE_INDEX[l.status] || 0) <= 1).length;
  if (stale) ins.push(`${stale} open leads are over 30 days old and still at an early stage: review or close them.`);
  if (A.over) ins.push(`${A.over} follow-ups are overdue.`);
  const noF = open.filter((l) => !l.nextFollowUp && l.status !== 'New').length;
  if (noF) ins.push(`${noF} open leads have no next follow-up date.`);
  if (un && who === '__all') ins.push(`${un} leads are not assigned to anyone.`);
  if (undated) ins.push(`${undated} leads have no enquiry date, so they are counted in totals but not in the monthly trend.`);

  return `<div class="arp">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
      <div><div class="m">${esc(LEADDESK_CONFIG.appName)} · Enquiry analytics report</div><h1>${esc(whoName)}</h1><div class="m">${esc(per)} · ${A.n} enquiries</div></div>
      <div class="m" style="text-align:right">Generated ${esc(fmtD(t))}${actor ? `<br>by ${esc(actor)}` : ''}</div>
    </div>
    ${N && !A.n && mine.length ? `<div style="background:#fff7e6;border:1px solid #c26a00;border-radius:10px;padding:12px 14px;margin:12px 0"><b>No new enquiries were raised in this period.</b> There are ${mine.length} leads in total. Switch the period to <b>All time</b> to see them.</div>` : ''}
    <h2>1. Key numbers</h2><div class="kg">${kps.map((k) => `<div class="kc"><b>${esc(k[1])}</b><span>${esc(k[0])}</span>${k[2]}</div>`).join('')}</div>
    <h2>2. Key insights</h2>${ins.length ? `<ul>${ins.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="m">Not enough data in this period.</p>'}
    <h2>3. Client status</h2><div class="two"><div class="box"><h3>Outcome of all enquiries</h3>${stackBar([
      { k: 'Running', v: A.run, color: RC.amber },
      { k: 'Converted', v: A.won, color: RC.green },
      { k: 'Closed', v: A.lost, color: RC.grey },
    ])}<h3 style="margin-top:16px">By status</h3>${hBars(
      stRows.map((r) => ({
        ...r,
        txt: `${r.v} (${pct(r.v, A.n)})`,
        color: r.k === 'Won' ? RC.green : CLOSED_STATUSES.includes(r.k) ? RC.grey : RC.blue,
      })),
    )}</div><div class="box"><h3>Sales funnel: enquiries that reached each stage</h3>${funnelHtml}</div></div>
    <h2>4. Enquiry trend</h2><div class="box"><h3>Enquiries per ${byMonth ? 'month' : byDay ? 'day' : 'week'}, by outcome</h3>${trendSvg}</div>
    <h2>5. Where enquiries come from</h2><div class="two"><div class="box"><h3>Enquiries by source</h3>${hBars(
      src.map((r) => ({ k: r.k, v: r.n, txt: `${r.n} · ${pct(r.w, r.n)} conv.` })),
    )}</div><div class="box"><h3>Enquiries by product / application</h3>${hBars(
      prod.map((r) => ({ k: r.k, v: r.n, txt: `${r.n} · ${pct(r.w, r.n)} conv.` })),
    )}</div></div>
    <div class="box" style="margin-top:14px"><h3>Source performance</h3>${gtable(src, 'Source')}</div>
    <div class="box" style="margin-top:14px"><h3>Product performance</h3>${gtable(prod, 'Product / application')}</div>
    ${camp.length ? `<div class="box" style="margin-top:14px"><h3>Top campaigns</h3>${gtable(camp, 'Campaign')}</div>` : ''}
    <h2>6. Pipeline health</h2><div class="two"><div class="box"><h3>Age of open leads (days since enquiry)</h3>${ageSvg}</div><div class="box"><h3>Follow-up status of open leads</h3>${fuHealth}<h3 style="margin-top:16px">Where enquiries are located (top 10 states / cities)</h3>${hBars(geoRows)}</div></div>
    ${who === '__all' ? `<h2>7. Team</h2><div class="box">${teamStats.length || un ? `<table><thead><tr><th>Employee</th><th>Enquiries</th><th>Running</th><th>Converted</th><th>Closed</th><th>Conversion</th><th>Overdue follow-ups</th></tr></thead><tbody>${teamStats.map((x) => `<tr><td>${esc(x.k)}</td><td>${x.n}</td><td>${x.r}</td><td>${x.w}</td><td>${x.c}</td><td>${pct(x.w, x.n)}</td><td class="${x.o ? 'due' : ''}">${x.o}</td></tr>`).join('')}${un ? `<tr><td><i>Unassigned</i></td><td>${un}</td><td colspan="5"></td></tr>` : ''}</tbody></table>` : '<p class="m">No leads in this period.</p>'}</div>` : ''}
    <h2>${who === '__all' ? 8 : 7}. Open clients to focus on (most advanced first)</h2><div class="box">${hot.length ? `<table><thead><tr><th>Client</th><th>Token</th><th>Stage</th><th>Product</th><th>Value</th><th>Days open</th><th>Next follow-up</th>${who === '__all' ? '<th>Owner</th>' : ''}</tr></thead><tbody>${hot.map((l) => {
      const fu = l.nextFollowUp || autoFU(l, gapDays);
      const fuClass = classifyFollowUp(fu, true, t);
      const fuStyle = fuClass === 'overdue' ? 'due' : fuClass === 'due_today' ? 'due-today' : '';
      return `<tr><td><b>${esc(l.name)}</b><div class="m">${esc(l.institute)}</div></td><td class="tk">${esc(l.token)}</td><td>${esc(l.status)}</td><td>${esc(l.product)}</td><td>${l.value ? money(leadVal(l)) : '–'}</td><td>${l.enquiryDate ? dayDiff(l.enquiryDate, t) : '–'}</td><td class="${fuStyle}">${esc(fmtD(fu))}${!l.nextFollowUp && fu ? ' (auto)' : ''}</td>${who === '__all' ? `<td>${esc(l.owner || 'Unassigned')}</td>` : ''}</tr>`;
    }).join('')}</tbody></table>${open.length > 20 ? `<p class="m">Showing 20 of ${open.length} open leads.</p>` : ''}` : '<p class="m">No open leads.</p>'}</div>
    <p class="m" style="margin-top:18px">Converted = status Won. Closed = Not interested or Invalid. Running = all other statuses. Qualified = Interested, Demo scheduled, Proposal sent or Won.</p>
  </div>`;
}

export function buildAnalyticsDoc(
  allLeads: Lead[],
  who: string,
  range: string,
  actor: string,
  gapDays: number,
  teamNames: string[],
): ReportDoc {
  const name = who === '__all' ? 'Whole-team' : who === '__none' ? 'Unassigned' : who;
  const pn: Record<string, string> = {
    '1': 'Daily',
    '7': 'Weekly',
    '15': 'Fortnightly',
    '30': 'Monthly',
    '90': 'Quarterly',
    '365': 'Yearly',
    all: 'All-time',
  };
  const label = pn[range] || range;
  return {
    title: `${label} enquiry report – ${name}`,
    filename: `${label}-report-${name.replace(/[^\w]+/g, '-')}-${today()}.html`,
    html: buildAnalyticsHTML(allLeads, who, range, actor, gapDays, teamNames),
  };
}

export function downloadReportDoc(doc: ReportDoc) {
  const standaloneCss = `<style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:980px;margin:24px auto;padding:0 16px;color:#0f172a;background:#fff;line-height:1.5;font-size:14px}
    h1{font-size:22px;margin:0}h2{font-size:15px;margin:24px 0 10px;border-bottom:2px solid #1240e0;padding-bottom:4px}h3{font-size:13px;margin:0 0 8px}
    .m{color:#5a6578;font-size:12px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e2e8f0;padding:7px 9px;font-size:12.5px;vertical-align:top}
    .rpt td,.rpt th{text-align:left}.arp td,.arp th{text-align:right;white-space:nowrap}.arp td:first-child,.arp th:first-child{text-align:left;white-space:normal}
    th{background:#f4f6fa;font-weight:600}.g,.kg{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
    .c,.kc{background:#f4f6fa;border:1px solid #e2e8f0;border-radius:10px;padding:12px}.c b,.kc b{display:block;font-size:18px}.c span,.kc span{font-size:12px;color:#5a6578}
    .d{display:block;font-size:11px;color:#5a6578}.d.up{color:#0f7a3a}.d.dn{color:#c8231b}.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:18px}
    .box{border:1px solid #e2e8f0;border-radius:10px;padding:14px;break-inside:avoid}.lg{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#5a6578;margin:4px 0 8px}
    .lg span{display:inline-flex;align-items:center;gap:6px}.lg i{width:10px;height:10px;border-radius:3px;display:inline-block}
    .hb{display:grid;gap:6px}.hr{display:grid;grid-template-columns:minmax(0,11em) minmax(0,1fr) 7.5em;gap:10px;align-items:center}
    .ht{background:#eef2f8;border-radius:4px;height:16px;overflow:hidden}.ht i{display:block;height:100%}.hv{text-align:right;font-weight:600}
    .sb{display:flex;gap:2px;height:22px;border-radius:5px;overflow:hidden}.sb i{display:block;height:100%}
    .oc{display:inline-block;padding:2px 10px;border-radius:999px;font-weight:600;font-size:12px;border:1px solid}.Running{color:#c26a00}.Converted{color:#0f7a3a}.Closed{color:#5a6578}
    .tk{font-family:ui-monospace,Menlo,monospace;font-weight:600}.due{color:#c8231b;font-weight:600}.due-today{color:#c26a00;font-weight:600}
    @media print{.print-page-break{break-before:page}}
  </style>`;
  const fullHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title)}</title>${standaloneCss}</head><body>${doc.html}</body></html>`;
  downloadBlob(doc.filename, fullHtml, 'text/html;charset=utf-8');
}
