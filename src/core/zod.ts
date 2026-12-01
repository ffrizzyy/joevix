import { z } from 'zod';

// The extension CSP requires Trusted Types, which blocks Zod's `new Function`
// JIT probe and logs a console error; jitless skips the probe entirely.
z.config({ jitless: true });

export { z };
