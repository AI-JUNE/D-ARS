import fs from 'fs';
const files = [
  'app/(portal)/dashboard/page.jsx',
  'app/(portal)/stats/page.jsx',
  'app/(portal)/history/page.jsx',
  'app/(portal)/report/page.jsx',
  'app/(portal)/help/page.jsx',
  'app/(portal)/sessions/page.jsx',
  'app/(portal)/scenarios/page.jsx',
  'lib/SavedViews.jsx',
];
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8');
  const before = s;
  s = s.split('linear-gradient(90deg,#2563eb,#2563ebcc)').join('linear-gradient(90deg,var(--brand),color-mix(in srgb,var(--brand) 80%,transparent))');
  s = s.split("'#2563eb'").join("'var(--brand)'");
  s = s.split('"#2563eb"').join('"var(--brand)"');
  if (s !== before) fs.writeFileSync(f, s, 'utf8');
  console.log(f, s !== before ? 'changed' : 'same');
}
