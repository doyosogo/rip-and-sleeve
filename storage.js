const databaseName = 'rip-and-tuck';
const databaseVersion = 1;
const initialWallet = { key: 'wallet', balance: 0, opened: 0 };

export async function createStore() {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    let blocked = false;

    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('meta', { keyPath: 'key' });
      db.createObjectStore('cards', { keyPath: 'key' });
      db.createObjectStore('binders', { keyPath: 'id' });
    };

    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('The collection is open in a tab using an older version.'));
    };
  });

  database.onversionchange = () => database.close();

  function snapshot() {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(['meta', 'cards', 'binders'], 'readonly');
      let problem;
      transaction.onerror = (event) => {
        problem ??= event.target.error;
      };
      transaction.onabort = () => {
        reject(problem ?? transaction.error ?? new Error('The saved state could not be read.'));
      };

      const wallet = transaction.objectStore('meta').get('wallet');
      const cards = transaction.objectStore('cards').getAll();
      const binders = transaction.objectStore('binders').getAll();

      transaction.oncomplete = () => resolve({
        wallet: wallet.result ?? { ...initialWallet },
        cards: cards.result,
        binders: binders.result,
      });
    });
  }

  return { snapshot };
}
