// Compatibility fix for the locked MIT-licensed Movex 0.1.6 dependency.
// A second sync/reconciliation can resolve the same PromiseDelegate twice,
// throwing in the browser even though the state itself was updated.
// Remove/review this small patch when upgrading Movex.
const fs = require('node:fs');
const path = require('node:path');
const pkg = require('movex/package.json');
if (pkg.version !== '0.1.6') throw Error('Review the Movex sync compatibility patch for version ' + pkg.version);
const target = path.join(path.dirname(require.resolve('movex/package.json')), 'src/lib/MovexResourceObservable.js');
const before = '        const res = this.updateCheckedState(nextStateGetter);\n        this.isSynchedPromiseDelegate.resolve();\n        return res;';
const after = '        const res = this.updateCheckedState(nextStateGetter);\n        if (!this.isSynchedPromiseDelegate.settled) {\n            this.isSynchedPromiseDelegate.resolve();\n        }\n        return res;';
const source = fs.readFileSync(target, 'utf8');
if (source.includes(after)) {
  console.log('Movex sync guard already applied.');
} else {
  if (source.split(before).length !== 2) throw Error('Movex 0.1.6 sync implementation changed; review compatibility patch.');
  const temporary = target + '.orbit-tmp';
  fs.writeFileSync(temporary, source.replace(before, after));
  fs.renameSync(temporary, target);
  console.log('Applied Movex repeated-sync guard.');
}
