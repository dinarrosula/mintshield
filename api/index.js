'use strict';
// Vercel serverless entry: reuse the zero-dependency Node server.
// COINGECKO_API_KEY must be set in Vercel project env vars (server-side only).
const { server } = require('../server');
module.exports = server;
