'use strict';

// Manual re-seed helper: `npm run seed` (also runs automatically on boot).
const { seed } = require('./db');
console.log(seed() ? 'Database seeded.' : 'Database already has data — nothing to do.');
