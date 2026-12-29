// Chats are kept in this browser (IndexedDB), one database per person, so two people on one computer never see each other's. Nothing about a chat is
// saved on our server. ponytail: chats do not follow the person to another computer; move them to a Supabase table when that is asked for.
import { dropScratch } from "./folder.js";

const KEEP = 60;
const wait = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

export function openStore(userId) {
  let opening;
  const db = () => (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(`hushwork-chat-${userId}`, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("chats", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = undefined; reject(request.error); };
  }));
  const chats = async (mode = "readonly") => (await db()).transaction("chats", mode).objectStore("chats");
  const list = async () => (await wait((await chats()).getAll())).sort((a, b) => b.at - a.at);
  const remove = async (id) => { await wait((await chats("readwrite")).delete(id)); await dropScratch(id); };
  return {
    list, remove,
    async save(chat) {
      await wait((await chats("readwrite")).put(chat)); // a folder handle can be stored as it is
      for (const old of (await list()).slice(KEEP)) await remove(old.id);
    },
  };
}
