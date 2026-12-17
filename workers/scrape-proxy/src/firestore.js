const SCRAP_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

export const createFirestoreTimestamp = (dateOrMs = Date.now()) => ({
  __firestoreTimestamp: new Date(dateOrMs).toISOString(),
});

export const toFirestoreValue = (val) => {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "object" && typeof val.__firestoreTimestamp === "string") {
    return { timestampValue: val.__firestoreTimestamp };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === "object") {
    return {
      mapValue: {
        fields: encodeFirestoreFields(val),
      },
    };
  }
  return { stringValue: String(val) };
};

export const encodeFirestoreFields = (obj = {}) => {
  const fields = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    fields[key] = toFirestoreValue(val);
  }
  return fields;
};

const extractFirestoreErrorMessage = async (response) => {
  let msg = `Firestore HTTP ${response.status}`;
  try {
    const data = await response.json();
    if (data?.error?.message) {
      msg = `${msg}: ${data.error.message}`;
    }
  } catch {
    // ignore JSON parse failure
  }
  return msg;
};

/**
 * Creates a scrap document in Firestore REST API using the caller's Firebase ID token,
 * preserving Firestore Security Rules enforcement.
 */
export const createFirestoreScrapDoc = async ({ projectId, idToken, fields }) => {
  if (!projectId || !idToken) {
    throw new Error("Missing projectId or idToken for Firestore create");
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/scraps`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: encodeFirestoreFields(fields),
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const errMsg = await extractFirestoreErrorMessage(response);
    const err = new Error(errMsg);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const docName = typeof data?.name === "string" ? data.name : "";
  const scrapId = docName.split("/").pop() || "";
  if (!SCRAP_ID_REGEX.test(scrapId)) {
    throw new Error("Invalid document ID returned from Firestore");
  }

  return { ok: true, scrapId };
};

/**
 * Patches an existing scrap document in Firestore REST API using updateMask + currentDocument.exists=true
 * so deleted scraps are never resurrected by background tasks.
 */
export const patchFirestoreScrapDoc = async ({ projectId, idToken, scrapId, fields }) => {
  if (!projectId || !idToken || !SCRAP_ID_REGEX.test(String(scrapId || ""))) {
    return { ok: false, notFound: false, status: 400, error: "Invalid Firestore patch arguments" };
  }

  const keys = Object.keys(fields).filter((k) => fields[k] !== undefined);
  if (keys.length === 0) {
    return { ok: true };
  }

  const params = new URLSearchParams();
  params.set("currentDocument.exists", "true");
  for (const key of keys) {
    params.append("updateMask.fieldPaths", key);
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/scraps/${encodeURIComponent(scrapId)}?${params.toString()}`;

  const response = await fetch(endpoint, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: encodeFirestoreFields(fields),
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (response.status === 404) {
    return { ok: false, notFound: true, status: 404 };
  }

  if (!response.ok) {
    const error = await extractFirestoreErrorMessage(response);
    return { ok: false, notFound: false, status: response.status, error };
  }

  return { ok: true };
};

/**
 * Reads only the processing state of a scrap document. `gone` covers 403 as well as 404: the owner-only
 * read rule dereferences `resource.data`, so a deleted document may be reported as permission-denied.
 */
export const readFirestoreScrapState = async ({ projectId, idToken, scrapId }) => {
  if (!projectId || !idToken || !SCRAP_ID_REGEX.test(String(scrapId || ""))) {
    return { ok: false, gone: false };
  }
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/(default)/documents/scraps/${encodeURIComponent(
      scrapId
    )}?mask.fieldPaths=status&mask.fieldPaths=updatedAt`;
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      response.body?.cancel?.().catch?.(() => {});
      return { ok: false, gone: response.status === 404 || response.status === 403 };
    }
    const data = await response.json();
    return {
      ok: true,
      gone: false,
      status: data?.fields?.status?.stringValue || "",
      updatedAtMs: Date.parse(data?.fields?.updatedAt?.timestampValue || "") || 0,
    };
  } catch {
    return { ok: false, gone: false };
  }
};
