'use strict';
// Tests may inspect a staged candidate before an in-place update.
const path = require('node:path');
module.exports = process.env.COBR_TEST_EXTENSION || path.resolve(__dirname, '../Distrib/extension');
