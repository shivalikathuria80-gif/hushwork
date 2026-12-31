// Chats, tasks and bots are kept in this browser (IndexedDB), one database per person, so two people on one computer never see each other's. Nothing about
// them is saved on our server. ponytail: they do not follow the person to another computer; move them to Supabase tables when that is asked for.
import { dropScratch } from "./folder.js";

const KEEP = 60; // chats
const TASKS_KEEP = 200;
const wait = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

export function openStore(userId) {
  let opening;
  const db = () => (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(`hushwork-chat-${userId}`, 2);
    request.onupgradeneeded = () => { // version 1 had chats only; version 2 adds the task list and the person's bots
      for (const name of ["chats", "tasks", "bots"]) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = undefined; reject(request.error); };
  }));
  const shelf = async (name, mode = "readonly") => (await db()).transaction(name, mode).objectStore(name);
  const all = async (name) => (await wait((await shelf(name)).getAll())).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const put = async (name, item) => wait((await shelf(name, "readwrite")).put(item));
  const drop = async (name, id) => wait((await shelf(name, "readwrite")).delete(id));
  const list = () => all("chats");
  const remove = async (id) => { await drop("chats", id); await dropScratch(id); };
  return {
    list, remove,
    async save(chat) {
      await put("chats", chat); // a folder handle can be stored as it is
      for (const old of (await list()).filter((one) => !one.main).slice(KEEP)) await remove(old.id);
    },
    tasks: () => all("tasks"),
    async saveTask(task) {
      await put("tasks", task);
      for (const old of (await all("tasks")).slice(TASKS_KEEP)) await drop("tasks", old.id);
    },
    removeTask: (id) => drop("tasks", id),
    bots: () => all("bots"),
    saveBot: (bot) => put("bots", bot),
    removeBot: (id) => drop("bots", id),
  };
}
