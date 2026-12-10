import { advanceQuests } from './quests.js';

const databaseName = 'rip-and-tuck';
const databaseVersion = 1;
const initialWallet = { key: 'wallet', balance: 0, opened: 0 };

export const starterBonus = 50000;
export const dailyAllowance = 10000;

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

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

  function updateWallet(update) {
    return transact(['meta'], 'readwrite', (transaction, complete, abort) => {
      const meta = transaction.objectStore('meta');
      const request = meta.get('wallet');

      request.onsuccess = () => {
        try {
          const wallet = request.result ?? initialWallet;
          const next = update(wallet);
          if (next) meta.put(next);
          complete({ wallet: next ?? wallet, awarded: Boolean(next) });
        } catch (error) {
          abort(error);
        }
      };
    });
  }

  function grantStarterBonus() {
    return updateWallet(wallet => wallet.starterBonusGranted ? undefined : {
      ...wallet, balance: wallet.balance + starterBonus, starterBonusGranted: true,
    });
  }

  function claimDailyAllowance() {
    return updateWallet(wallet => {
      const day = localDay();
      const claims = wallet.dailyClaims ?? [];
      if (claims.includes(day)) return;
      return { ...wallet, balance: wallet.balance + dailyAllowance, dailyClaims: [...claims, day] };
    });
  }

  async function buyPack(cost, pulls) {
    if (!Number.isSafeInteger(cost) || cost <= 0 || !pulls.length) {
      throw new RangeError('A purchase requires a positive price and at least one pull.');
    }

    const counts = new Map();
    for (const card of pulls) {
      const count = (counts.get(card.key)?.count ?? 0) + 1;
      counts.set(card.key, { ...card, count });
    }

    return transact(['meta', 'cards'], 'readwrite', (transaction, complete, abort) => {
      const meta = transaction.objectStore('meta');
      const collection = transaction.objectStore('cards');
      const request = meta.get('wallet');

      request.onsuccess = () => {
        const wallet = request.result ?? initialWallet;
        if (wallet.balance < cost) {
          const error = new Error('Add more play funds to open this pack.');
          error.code = 'insufficient-funds';
          error.balance = wallet.balance;
          abort(error);
          return;
        }

        const day = localDay();
        const { progress, reward } = advanceQuests(day, wallet.questProgress?.[day], pulls);
        const next = {
          ...wallet,
          balance: wallet.balance - cost + reward,
          opened: wallet.opened + 1,
          questProgress: { ...wallet.questProgress, [day]: progress },
        };
        const savedCards = new Map();
        try {
          meta.put(next);
          for (const card of counts.values()) {
            const existing = collection.get(card.key);
            existing.onsuccess = () => {
              const saved = { ...card, count: (existing.result?.count ?? 0) + card.count };
              try {
                collection.put(saved);
                savedCards.set(card.key, saved);
              } catch (error) {
                abort(error);
              }
            };
          }
          complete({ wallet: next, cards: savedCards, questReward: reward });
        } catch (error) {
          abort(error);
        }
      };
    });
  }

  function writeBinder(id, update) {
    return transact(['binders'], 'readwrite', (transaction, complete, abort) => {
      const binders = transaction.objectStore('binders');
      const request = binders.get(id);
      request.onsuccess = () => {
        try {
          const next = update(request.result);
          if (next) binders.put(next);
          else binders.delete(id);
          complete(next);
        } catch (error) {
          abort(error);
        }
      };
    });
  }

  return { snapshot, grantStarterBonus, claimDailyAllowance, buyPack, writeBinder };
}
