'use strict';

// The library a test server keeps (the `library` given to createAssetServer), seen and handled from outside the page.
const {STORES, unpack} = require('../tavern_server');

// Every store's records as [key, value] in key order: JSON values parsed, blobs as {mime, base64}.
function storedRows(library) {
  return Object.fromEntries(STORES.map(name => [name, library.keys(name).map(key => {
    const {kind, mime, bytes} = library.store(name).get(key);
    return [key, kind === 'json' ? JSON.parse(bytes.toString('utf8')) : {mime, base64: bytes.toString('base64')}];
  })]));
}

// Leaves the library as it is before the first start.
function clearLibrary(library) {
  library.stores.forEach(store => store.clear());
}

// The device has no room for records of `store`: the service refuses every commit that would write one.
// Returns the function that makes room again.
function fillStore(library, store) {
  const {commit} = library;
  library.commit = body => {
    if (unpack(body).heads.some(change => change.op === 'put' && change.store === store))
      throw Object.assign(new Error('手机存储空间不足'), {status: 507, kind: 'full'});
    commit.call(library, body);
  };
  return () => { library.commit = commit; };
}

module.exports = {storedRows, clearLibrary, fillStore};
