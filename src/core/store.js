// 本机存档：按实验 id 存取。localStorage 不可用时退回内存（同一页面内有效）。
const KEY = (id) => `mech-lab:v1:${id}`;
const memory = new Map();
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function loadSave(id) {
  try {
    const raw = globalThis.localStorage?.getItem(KEY(id));
    if (raw) {
      const d = JSON.parse(raw);
      if (isObj(d)) return d;
    }
  } catch {
    // 存档损坏或浏览器不允许访问：当作没有存档
  }
  const m = memory.get(id);
  return isObj(m) ? m : null;
}

/** 写入存档。返回是否真的写进了 localStorage（false = 只在内存里） */
export function writeSave(id, data) {
  if (isObj(data)) memory.set(id, data);
  try {
    globalThis.localStorage?.setItem(KEY(id), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(id) {
  memory.delete(id);
  try {
    globalThis.localStorage?.removeItem(KEY(id));
  } catch {
    // 忽略
  }
}
