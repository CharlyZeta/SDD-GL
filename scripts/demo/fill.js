const f = require('fs'); const p = 'contracts/FEAT-0001.md'; const s = f.readFileSync(p, 'utf8');
f.writeFileSync(p, s.slice(0, s.indexOf('## User Story')) + f.readFileSync('/assets/FEAT-0001.spec.md', 'utf8'));
