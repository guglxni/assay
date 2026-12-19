export function readSession(key: string) {
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function writeSession(key: string, value: string) {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export const modelStorage = "assay.llm.model";
export const keyStorage = "assay.llm.key";
