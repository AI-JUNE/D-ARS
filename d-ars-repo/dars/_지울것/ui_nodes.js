const fs = require('fs');
const p = 'lib/ui.js';
let s = fs.readFileSync(p, 'utf8');
s = s.replace(/\{ic:'[^']*',c:/g, '{c:');
fs.writeFileSync(p, s);
