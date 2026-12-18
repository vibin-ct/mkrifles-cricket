import assert from "node:assert/strict";
import test from "node:test";
import { alreadyAsked, markAsked } from "../../lib/pushask.ts";

test("a phone is asked about notifications once, and that is remembered even if one of the two stores is wiped", () => {
  const store = new Map<string, string>();
  let jar = "";
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    location: { protocol: "https:" },
    document: {
      get cookie() {
        return jar;
      },
      set cookie(v: string) {
        jar = v.split(";")[0];
      },
    },
  });
  assert.equal(alreadyAsked(), false, "a new phone is asked");
  markAsked();
  assert.equal(alreadyAsked(), true);
  store.clear();
  assert.equal(alreadyAsked(), true, "the cookie still remembers");
  markAsked();
  jar = "";
  assert.equal(alreadyAsked(), true, "storage still remembers");
  store.clear();
  store.set("mkr-push-later", String(Date.now() - 1));
  assert.equal(alreadyAsked(), true, "someone who said Not now under the old rule isn't asked again");
});
