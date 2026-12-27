import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "ARSHIL20";
const TOKEN = process.env.GITHUB_TOKEN;

if (!TOKEN) {
  console.error("GITHUB_TOKEN is required");
  process.exit(1);
}

const ASSETS_DIR = path.resolve("assets");
fs.mkdirSync(ASSETS_DIR, { recursive: true });

async function graphql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "ARSHIL20-profile-stats",
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) {
    throw new Error(JSON.stringify(json.errors));
  }
  return json.data;
}

const QUERY = `
query($login: String!) {
  user(login: $login) {
    createdAt
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
    repositoriesContributedTo(contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, REPOSITORY]) {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

function computeStreaks(days) {
  // days is sorted ascending by date
  let total = 0;
  let longest = 0;
  let longestStart = "";
  let longestEnd = "";
  let cur = 0;
  let curStart = "";

  for (const d of days) {
    total += d.contributionCount;
    if (d.contributionCount > 0) {
      if (cur === 0) curStart = d.date;
      cur++;
      if (cur >= longest) {
        longest = cur;
        longestStart = curStart;
        longestEnd = d.date;
      }
    } else {
      cur = 0;
    }
  }

  // Current streak: check from today backwards (allow today to be 0 if yesterday > 0)
  let currentStreak = 0;
  let currentStart = "";
  let currentEnd = "";
  const todayIdx = days.length - 1;
  let idx = todayIdx;

  if (idx >= 0 && days[idx].contributionCount === 0) {
    idx--;
  }
  while (idx >= 0 && days[idx].contributionCount > 0) {
    if (currentStreak === 0) currentEnd = days[idx].date;
    currentStart = days[idx].date;
    currentStreak++;
    idx--;
  }

  return {
    total,
    currentStreak,
    currentStart,
    currentEnd,
    longest,
    longestStart,
    longestEnd,
    firstDate: days[0]?.date || "",
  };
}

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function generateActivityGraph(days) {
  const last30 = days.slice(-30);
  const W = 860;
  const H = 260;
  const padL = 52;
  const padR = 28;
  const padT = 46;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxVal = Math.max(5, ...last30.map((d) => d.contributionCount));
  const yMax = Math.ceil(maxVal / 5) * 5;

  const pts = last30.map((d, i) => {
    const x = padL + (i / (last30.length - 1)) * plotW;
    const y = padT + plotH - (d.contributionCount / yMax) * plotH;
    return { x, y, count: d.contributionCount, date: d.date };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(
    padT + plotH
  ).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const y = padT + plotH - t * plotH;
      const val = Math.round(t * yMax);
      return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#064E3B" stroke-width="1" stroke-dasharray="4 4" opacity="0.55"/>
      <text x="${padL - 10}" y="${(y + 4).toFixed(1)}" fill="#A7F3D0" font-size="11" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${val}</text>`;
    })
    .join("");

  const xLabels = last30
    .filter((_, i) => i % 5 === 0 || i === last30.length - 1)
    .map((d) => {
      const i = last30.indexOf(d);
      const x = padL + (i / (last30.length - 1)) * plotW;
      return `<text x="${x.toFixed(1)}" y="${H - 14}" fill="#A7F3D0" font-size="11" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${fmtDate(d.date)}</text>`;
    })
    .join("");

  const dots = pts
    .map((p, i) => {
      const isLast = i === pts.length - 1;
      if (isLast) {
        return `
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="8" fill="#39FF88" opacity="0.25">
          <animate attributeName="r" values="5;11;5" dur="2.2s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.45;0.05;0.45" dur="2.2s" repeatCount="indefinite"/>
        </circle>
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#ECFDF5" stroke="#39FF88" stroke-width="2"/>`;
      }
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.8" fill="#ECFDF5" stroke="#39FF88" stroke-width="1.5" opacity="0.9"/>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <defs>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#39FF88" stop-opacity="0.38"/>
      <stop offset="65%" stop-color="#065F46" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#020A06" stop-opacity="0.0"/>
    </linearGradient>
    <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" rx="12" fill="#020A06"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="11" stroke="#064E3B" stroke-width="1.5"/>
  <text x="${padL}" y="27" fill="#39FF88" font-size="15" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${USERNAME}'s Contribution Graph (Last 30 Days)</text>
  <circle cx="${W - 32}" cy="22" r="4" fill="#39FF88">
    <animate attributeName="opacity" values="1;0.25;1" dur="1.8s" repeatCount="indefinite"/>
  </circle>
  ${gridLines}
  ${xLabels}
  <path d="${areaPath}" fill="url(#areaGrad)"/>
  <path d="${linePath}" stroke="#39FF88" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#neonGlow)" stroke-dasharray="1600" stroke-dashoffset="1600">
    <animate attributeName="stroke-dashoffset" from="1600" to="0" dur="1.6s" fill="freeze"/>
  </path>
  ${dots}
</svg>`;
}

function generateStreakStats(streak) {
  const W = 680;
  const H = 195;
  const currentRange =
    streak.currentStreak > 0
      ? `${fmtDate(streak.currentStart)} - ${fmtDate(streak.currentEnd)}`
      : "No active streak";
  const longestRange =
    streak.longest > 0
      ? `${fmtDate(streak.longestStart)} - ${fmtDate(streak.longestEnd)}`
      : "-";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <defs>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="3.5" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" rx="12" fill="#020A06"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="11" stroke="#064E3B" stroke-width="1.5"/>

  <!-- Dividers -->
  <line x1="226" y1="30" x2="226" y2="165" stroke="#064E3B" stroke-width="1.5"/>
  <line x1="454" y1="30" x2="454" y2="165" stroke="#064E3B" stroke-width="1.5"/>

  <!-- Total Contributions -->
  <text x="113" y="78" fill="#FFFFFF" font-size="30" font-weight="800" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${streak.total}</text>
  <text x="113" y="110" fill="#A7F3D0" font-size="14" font-weight="600" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">Total Contributions</text>
  <text x="113" y="135" fill="#A7F3D0" font-size="12" text-anchor="middle" opacity="0.8" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${fmtDate(streak.firstDate)} - Present</text>

  <!-- Current Streak Ring -->
  <circle cx="340" cy="76" r="40" stroke="#064E3B" stroke-width="5"/>
  <circle cx="340" cy="76" r="40" stroke="#39FF88" stroke-width="5" stroke-dasharray="200 52" stroke-linecap="round" filter="url(#glow)">
    <animateTransform attributeName="transform" type="rotate" from="0 340 76" to="360 340 76" dur="8s" repeatCount="indefinite"/>
  </circle>
  <!-- Fire Icon -->
  <path d="M340 24 C343 29 346 32 346 36 C346 39.3 343.3 42 340 42 C336.7 42 334 39.3 334 36 C334 33.5 335.5 31.2 337 29.5 C337 31.5 338.5 32.5 339.5 32.5 C338.5 29.5 339 26.5 340 24 Z" fill="#34D399" filter="url(#glow)">
    <animate attributeName="opacity" values="1;0.65;1" dur="1.5s" repeatCount="indefinite"/>
  </path>
  <text x="340" y="86" fill="#FFFFFF" font-size="28" font-weight="800" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${streak.currentStreak}</text>
  <text x="340" y="138" fill="#34D399" font-size="14" font-weight="700" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">Current Streak</text>
  <text x="340" y="160" fill="#A7F3D0" font-size="12" text-anchor="middle" opacity="0.85" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${currentRange}</text>

  <!-- Longest Streak -->
  <text x="567" y="78" fill="#FFFFFF" font-size="30" font-weight="800" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${streak.longest}</text>
  <text x="567" y="110" fill="#A7F3D0" font-size="14" font-weight="600" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">Longest Streak</text>
  <text x="567" y="135" fill="#A7F3D0" font-size="12" text-anchor="middle" opacity="0.8" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${longestRange}</text>
</svg>`;
}

function generateGithubStats(user) {
  const W = 450;
  const H = 195;
  const stars = user.repositories.nodes.reduce(
    (acc, r) => acc + r.stargazerCount,
    0
  );
  const commits =
    user.contributionsCollection.totalCommitContributions +
    user.contributionsCollection.restrictedContributionsCount;
  const prs = user.contributionsCollection.totalPullRequestContributions;
  const issues = user.contributionsCollection.totalIssueContributions;
  const contributedTo = user.repositoriesContributedTo.totalCount;

  const rows = [
    { label: "Total Stars Earned", value: stars },
    { label: "Total Commits (1Y)", value: commits },
    { label: "Total PRs", value: prs },
    { label: "Total Issues", value: issues },
    { label: "Contributed to", value: contributedTo },
  ];

  const rowsSvg = rows
    .map((r, i) => {
      const y = 66 + i * 26;
      return `
      <circle cx="28" cy="${y - 4}" r="3.5" fill="#10B981"/>
      <text x="42" y="${y}" fill="#D1FAE5" font-size="13.5" font-weight="600" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${r.label}:</text>
      <text x="275" y="${y}" fill="#39FF88" font-size="13.5" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${r.value}</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <rect width="${W}" height="${H}" rx="12" fill="#020A06"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="11" stroke="#064E3B" stroke-width="1.5"/>
  <text x="24" y="34" fill="#39FF88" font-size="17" font-weight="700" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${USERNAME}'s GitHub Stats</text>
  ${rowsSvg}
  <circle cx="385" cy="105" r="36" stroke="#064E3B" stroke-width="5"/>
  <circle cx="385" cy="105" r="36" stroke="#39FF88" stroke-width="5" stroke-dasharray="170 60" stroke-linecap="round">
    <animateTransform attributeName="transform" type="rotate" from="0 385 105" to="360 385 105" dur="10s" repeatCount="indefinite"/>
  </circle>
  <text x="385" y="111" fill="#ECFDF5" font-size="16" font-weight="800" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">LIVE</text>
</svg>`;
}

function generateTopLangs(user) {
  const W = 450;
  const H = 195;
  const langMap = new Map();

  for (const repo of user.repositories.nodes) {
    for (const edge of repo.languages.edges) {
      const prev = langMap.get(edge.node.name) || {
        size: 0,
        color: edge.node.color || "#39FF88",
      };
      prev.size += edge.size;
      langMap.set(edge.node.name, prev);
    }
  }

  const sorted = [...langMap.entries()]
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 6);
  const totalSize = sorted.reduce((acc, [, v]) => acc + v.size, 0) || 1;

  let offsetX = 24;
  const barW = W - 48;
  const segments = sorted
    .map(([name, info]) => {
      const w = (info.size / totalSize) * barW;
      const rect = `<rect x="${offsetX.toFixed(1)}" y="54" width="${Math.max(2, w).toFixed(1)}" height="10" fill="${info.color}"/>`;
      offsetX += w;
      return rect;
    })
    .join("");

  const legend = sorted
    .map(([name, info], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 24 + col * 205;
      const y = 94 + row * 32;
      const pct = ((info.size / totalSize) * 100).toFixed(1);
      return `
      <circle cx="${x + 6}" cy="${y - 4}" r="5" fill="${info.color}"/>
      <text x="${x + 18}" y="${y}" fill="#D1FAE5" font-size="13" font-weight="600" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${name} <tspan fill="#A7F3D0" font-weight="400">${pct}%</tspan></text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <rect width="${W}" height="${H}" rx="12" fill="#020A06"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="11" stroke="#064E3B" stroke-width="1.5"/>
  <text x="24" y="34" fill="#39FF88" font-size="17" font-weight="700" font-family="system-ui, -apple-system, Segoe UI, sans-serif">Most Used Languages</text>
  <clipPath id="barClip"><rect x="24" y="54" width="${barW}" height="10" rx="5"/></clipPath>
  <g clip-path="url(#barClip)">${segments}</g>
  ${legend}
</svg>`;
}

async function main() {
  const data = await graphql(QUERY, { login: USERNAME });
  const user = data.user;
  const days = user.contributionsCollection.contributionCalendar.weeks.flatMap(
    (w) => w.contributionDays
  );
  const streak = computeStreaks(days);

  fs.writeFileSync(
    path.join(ASSETS_DIR, "activity-graph.svg"),
    generateActivityGraph(days),
    "utf8"
  );
  fs.writeFileSync(
    path.join(ASSETS_DIR, "streak-stats.svg"),
    generateStreakStats(streak),
    "utf8"
  );
  fs.writeFileSync(
    path.join(ASSETS_DIR, "github-stats.svg"),
    generateGithubStats(user),
    "utf8"
  );
  fs.writeFileSync(
    path.join(ASSETS_DIR, "top-langs.svg"),
    generateTopLangs(user),
    "utf8"
  );
  console.log("Generated all 4 SVGs in assets/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
