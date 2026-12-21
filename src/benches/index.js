// 实验注册表：ready 为 true 的实验可以进入
export const BENCHES = [];
export const getBench = (id) => BENCHES.find((b) => b.id === id && b.ready)?.module || null;
