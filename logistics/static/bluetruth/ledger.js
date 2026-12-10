const encoder = new TextEncoder();
export const textBytes = text => encoder.encode(text);
export const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
export const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));
export const nonce = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export const now = () => Math.floor(Date.now() / 1000);

export function openLedger(name = "bluetruth-desk") {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("desk");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function read(db, key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction("desk").objectStore("desk").get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Read and update in the same transaction, including when two tabs race.
export function update(db, key, change) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("desk", "readwrite", { durability: "strict" });
    const store = transaction.objectStore("desk");
    const request = store.get(key);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not save ledger"));
    request.onsuccess = () => {
      result = change(request.result);
      if (result !== undefined && result !== request.result) store.put(result, key);
    };
  });
}

export async function verifyPermit(permit, device) {
  const issuer = await crypto.subtle.importKey("raw", unhex(permit.issuer_key), "Ed25519", false, ["verify"]);
  if (!await crypto.subtle.verify("Ed25519", issuer, unhex(permit.signature), textBytes(permit.manifest))) {
    throw new Error("Invalid permit");
  }
  const rule = JSON.parse(permit.manifest);
  if (rule.device !== device || rule.desk !== "karakuwa-01" || rule.grant !== "kesennuma-supply-v1"
      || rule.did !== "did:example:kesennuma-household-a" || rule.item !== "water" || rule.quantity !== 1) {
    throw new Error("Invalid desk assignment");
  }
  const key = await crypto.subtle.importKey("spki", unhex(rule.public_key), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return { ...rule, key, token: permit.token };
}
