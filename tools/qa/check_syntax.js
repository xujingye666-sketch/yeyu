'use strict';

// Compiles every shipped script, vendor included, without running it; one process instead of one per file.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../../app/src/main/assets/js');
const files = fs.readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.js'));
const failures = [];
for (const file of files) {
  try {
    new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
  } catch (error) {
    failures.push(error.stack.split('\n').slice(0, 5).join('\n'));
  }
}
if (failures.length) {
  console.error(`JavaScript syntax failed:\n${failures.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`JavaScript syntax passed (${files.length} files)`);
}
