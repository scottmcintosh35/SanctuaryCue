"use strict";
/* ------------------------------------------------------------------ */
if (VIEW === 'output') runOutput('main');
else if (VIEW === 'alt') runOutput('alt');
else if (VIEW === 'stream') runOutput('stream');
else if (VIEW === 'obs') runOutput('obs');
else if (VIEW === 'stage') runStageDisplay();
else if (VIEW === 'out') runOutputById(new URLSearchParams(location.search).get('id') || '');
else if (VIEW === 'prod') { runProduction(); a11yStart(); }
else { buildControl(); a11yStart(); if (REHEARSAL) { rhStart(); if (TRAINING) trainStart(); } else rhListen(); }
