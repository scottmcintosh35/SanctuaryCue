"use strict";
/* ------------------------------------------------------------------ */
if (VIEW === 'output') runOutput('main');
else if (VIEW === 'alt') runOutput('alt');
else if (VIEW === 'stream') runOutput('stream');
else if (VIEW === 'obs') runOutput('obs');
else if (VIEW === 'stage') runStageDisplay();
else if (VIEW === 'prod') runProduction();
else buildControl();
