import AsyncStorage from "@react-native-async-storage/async-storage";

let account = { userId: null as string | null, revision: 0 };

export function getAccountSession() {
  return account;
}

export function setAccountUser(userId: string | null) {
  if (userId !== account.userId) account = { userId, revision: account.revision + 1 };
}

export function accountKey(key: string, userId = account.userId) {
  return userId ? `account:${encodeURIComponent(userId)}:${key}` : null;
}

export function getAccountStorage() {
  const session = account;
  return {
    async getItem(key: string) {
      const scoped = accountKey(key, session.userId);
      if (!scoped || session !== account) return null;
      const value = await AsyncStorage.getItem(scoped);
      return session === account ? value : null;
    },
    setItem(key: string, value: string) {
      const scoped = accountKey(key, session.userId);
      return scoped ? AsyncStorage.setItem(scoped, value) : Promise.resolve();
    },
    removeItem(key: string) {
      const scoped = accountKey(key, session.userId);
      return scoped ? AsyncStorage.removeItem(scoped) : Promise.resolve();
    },
  };
}
