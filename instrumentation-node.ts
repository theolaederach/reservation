import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

// Node.js gives up a connection after 250 ms, too short for the farm's main site
setDefaultAutoSelectFamilyAttemptTimeout(3000);
