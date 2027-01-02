process.env.DEMO_MODE_ENABLED = 'true';
if (process.env.NODE_ENV === 'production') {
  console.error('Demo mode cannot start when NODE_ENV=production.');
  process.exit(1);
}
require('nodemon/bin/nodemon.js');
