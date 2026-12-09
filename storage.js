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

  function transact(names, mode, work) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(names, mode);
      let result;
      let problem;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = (event) => {
        problem ??= event.target.error;
      };
      transaction.onabort = () => {
        reject(problem ?? transaction.error ?? new Error('The storage transaction was interrupted.'));
      };

      function complete(value) {
        result = value;
      }

      function abort(error) {
        problem = error;
        transaction.abort();
      }

      try {
        work(transaction, complete, abort);
      } catch (error) {
        abort(error);
      }
    });
  }

  function snapshot() {
    return transact(['meta', 'cards', 'binders'], 'readonly', (transaction, complete) => {
      const wallet = transaction.objectStore('meta').get('wallet');
      const cards = transaction.objectStore('cards').getAll();
      const binders = transaction.objectStore('binders').getAll();

      binders.onsuccess = () => complete({
        wallet: wallet.result ?? { ...initialWallet },
        cards: cards.result,
        binders: binders.result,
      });
    });
  }

  async function addFunds(amount) {
    if (![2000, 5000, 10000].includes(amount)) {
      throw new RangeError('Choose $20, $50, or $100 in play funds.');
    }

    return transact(['meta'], 'readwrite', (transaction, complete, abort) => {
      const meta = transaction.objectStore('meta');
      const request = meta.get('wallet');

      request.onsuccess = () => {
        const wallet = request.result ?? initialWallet;
        const next = { ...wallet, balance: wallet.balance + amount };
        try {
          meta.put(next);
          complete(next);
        } catch (error) {
          abort(error);
        }
      };
    });
  }

  return { snapshot, addFunds };
}
