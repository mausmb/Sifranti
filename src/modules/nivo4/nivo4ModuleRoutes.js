'use strict';

const { createSharedNivo4Routes } = require('@ros/skupni');

// Enotna skupna implementacija NIVO4 rut iz @ros/skupni (brez podvajanja kode)
function createNivo4ModuleRoutes() {
  return createSharedNivo4Routes({
    basePath: '/moduli/nivo4',
    listUrl: '/sifranti/nivo4',
    nivo4aUrl: '/sifranti/nivo4a',
    nivo5Url: '/sifranti/nivo5',
    recepturaBaseUrl: '/moduli/recepture'
  });
}

module.exports = { createNivo4ModuleRoutes };
