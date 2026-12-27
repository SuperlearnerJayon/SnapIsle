const { getSharp } = require('next/dist/server/image-optimizer');
const { join } = require('node:path');
const ids = { E17: 'gate', E18: 'library', E19: 'autumn', E20: 'cafe', E21: 'puppy' };
module.exports = async id => ({ name: id + '.webp', mimeType: 'image/webp',
  buffer: await getSharp(1)(join(__dirname, '../fixtures/illustrations', ids[id] + '.svg')).webp().toBuffer() });
